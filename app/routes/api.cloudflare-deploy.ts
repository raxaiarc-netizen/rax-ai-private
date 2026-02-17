import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { ProjectService } from '~/lib/db/ProjectService';
import { CloudflarePagesService } from '~/lib/cloudflare/pagesService';

interface CloudflareDeploymentRequest {
  projectName: string;
  projectId?: string;
  files: Record<string, string>;
  backendHandler?: string; // Optional backend handler code
  envVars?: Record<string, string>;
  branch?: string; // Git branch name (optional)
}

interface CloudflareDeploymentResponse {
  success: boolean;
  url: string;
  frontendUrl: string;
  subdomain: string;
  appId: string;
  deploymentId: string;
  message?: string;
}

/**
 * Generate unique subdomain for user app
 * Format: projectname-userid-random
 * Ensures uniqueness with cryptographic randomness
 */
function generateSubdomain(projectName: string, userId: string): string {
  // Sanitize project name
  const sanitized = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 20); // Limit length

  // Add short user ID for identification
  const userSuffix = userId.substring(0, 6);

  // Add cryptographic random suffix for uniqueness (collision-resistant)
  const randomBytes = new Uint8Array(4);
  crypto.getRandomValues(randomBytes);
  const randomSuffix = Array.from(randomBytes)
    .map(b => b.toString(36))
    .join('')
    .substring(0, 6);

  return `${sanitized}-${userSuffix}-${randomSuffix}`;
}

/**
 * Deploy user application to Cloudflare Workers + Pages
 * 
 * POST /api/cloudflare-deploy
 * 
 * Request body:
 * - projectName: string - Name of the project
 * - projectId?: string - Existing project ID (for redeployment)
 * - files: Record<string, string> - Project files (path -> content)
 * - backendHandler?: string - Backend handler code (optional)
 * - envVars?: Record<string, string> - Environment variables (optional)
 * - branch?: string - Git branch name (optional)
 * 
 * Response:
 * - success: boolean
 * - url: string - Main app URL (subdomain.rax.diy)
 * - frontendUrl: string - Cloudflare Pages deployment URL
 * - subdomain: string - Assigned subdomain
 * - appId: string - App/project ID
 * - deploymentId: string - Deployment ID
 */
export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    // 1. Authentication
    const { supabase, headers } = createSupabaseServerClient(request, context.cloudflare.env);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return json({ error: 'Unauthorized - Please login to deploy' }, { status: 401, headers });
    }

    const userId = session.user.id;

    // 2. Validate environment configuration
    const env = context.cloudflare.env;

    if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ACCOUNT_ID || !env.CLOUDFLARE_PAGES_PROJECT_NAME || !env.USER_APPS_DOMAIN) {
      return json(
        {
          error: 'Cloudflare deployment not configured',
          message: 'Please contact the administrator to configure Cloudflare deployment settings',
        },
        { status: 500, headers }
      );
    }

    // 3. Parse and validate request body
    const body = (await request.json()) as CloudflareDeploymentRequest;
    const { projectName, projectId, files, backendHandler, envVars, branch } = body;

    // Validation
    if (!projectName || typeof projectName !== 'string') {
      return json({ error: 'Valid project name is required' }, { status: 400, headers });
    }

    if (!files || typeof files !== 'object' || Object.keys(files).length === 0) {
      return json({ error: 'Project files are required' }, { status: 400, headers });
    }

    // Sanitize project name (prevent XSS/injection)
    const sanitizedProjectName = projectName
      .replace(/[<>\"'&]/g, '') // Remove potential XSS characters
      .substring(0, 100); // Limit length

    // Validate file count
    const fileCount = Object.keys(files).length;
    if (fileCount > 1000) {
      return json(
        { error: `Too many files (${fileCount}). Maximum 1000 files allowed.` },
        { status: 400, headers }
      );
    }

    // Validate total payload size
    const totalSize = JSON.stringify(files).length;
    const MAX_PAYLOAD = 50 * 1024 * 1024; // 50MB
    if (totalSize > MAX_PAYLOAD) {
      return json(
        { error: `Payload too large (${(totalSize / 1024 / 1024).toFixed(2)}MB). Maximum ${MAX_PAYLOAD / 1024 / 1024}MB allowed.` },
        { status: 413, headers }
      );
    }

    // Validate backend handler size if present
    if (backendHandler && backendHandler.length > 1024 * 1024) {
      return json(
        { error: 'Backend handler too large. Maximum 1MB allowed.' },
        { status: 400, headers }
      );
    }

    // Validate environment variables
    if (envVars) {
      const envVarCount = Object.keys(envVars).length;
      if (envVarCount > 100) {
        return json(
          { error: `Too many environment variables (${envVarCount}). Maximum 100 allowed.` },
          { status: 400, headers }
        );
      }
    }

    console.log('Cloudflare deployment request:', {
      projectName: sanitizedProjectName,
      projectId,
      fileCount,
      hasBackendHandler: !!backendHandler,
      envVarCount: Object.keys(envVars || {}).length,
      totalSizeMB: (totalSize / 1024 / 1024).toFixed(2),
    });

    // 4. Initialize services
    const pagesService = new CloudflarePagesService(env);
    const projectService = new ProjectService(supabase);

    // 5. Generate or retrieve app ID and subdomain
    console.log('📋 Received projectId from client:', projectId);
    let appId = projectId || crypto.randomUUID();
    let subdomain: string;
    let isRedeployment = false;

    if (projectId) {
      console.log('🔍 Checking if project exists with ID:', projectId);
      // Check if this project has been deployed before
      const existingProject = await projectService.getProjectById(projectId, userId);

      if (existingProject) {
        // @ts-ignore - cloudflare_subdomain exists in DB but not in type
        subdomain = existingProject.cloudflare_subdomain || generateSubdomain(sanitizedProjectName, userId);
        isRedeployment = true;
        console.log('🔄 Re-deploying existing project:', { appId, subdomain });
      } else {
        // First deployment with this chat/project ID
        subdomain = generateSubdomain(sanitizedProjectName, userId);
        console.log('🆕 First deployment for project:', { appId, subdomain });
      }
    } else {
      // New deployment without project ID - generate everything
      subdomain = generateSubdomain(sanitizedProjectName, userId);
      console.log('⚠️ No projectId provided, generated new ID:', { appId, subdomain });
    }

    console.log('📦 Deployment info:', { appId, subdomain, isRedeployment, userId });

    // 6. Deploy frontend to Cloudflare Pages
    console.log('Deploying frontend to Cloudflare Pages...');
    const { deploymentId, url: frontendUrl } = await pagesService.deployFrontend(
      appId,
      files,
      branch || 'main'
    );

    // 7. Register backend handler if provided
    if (backendHandler) {
      console.log('Registering backend handler...');
      await pagesService.registerBackendHandler(appId, backendHandler, env);
    }

    // 8. Set environment variables if provided
    if (envVars && Object.keys(envVars).length > 0) {
      console.log(`Setting ${Object.keys(envVars).length} environment variables for app...`);
      console.log('Environment variable keys:', Object.keys(envVars).join(', '));
      await pagesService.setEnvironmentVariables(appId, envVars, env);
      console.log('✅ Environment variables configured successfully');
    } else {
      console.log('No environment variables provided');
    }

    // 9. Register subdomain mapping
    console.log('Registering subdomain mapping...');
    await pagesService.registerSubdomain(appId, subdomain, env);

    // 10. Update or create project record in database
    console.log('💾 Updating project record in database...');
    
    if (isRedeployment) {
      console.log('🔄 Updating existing project:', { appId, userId, subdomain });
      // Update existing project - use raw SQL update since ProjectService doesn't support cloudflare fields
      const { error: updateError } = await supabase
        .from('projects')
        .update({
          cloudflare_subdomain: subdomain,
          cloudflare_pages_project_id: env.CLOUDFLARE_PAGES_PROJECT_NAME,
          cloudflare_pages_deployment_id: deploymentId,
          backend_handler_key: backendHandler ? `handler:${appId}` : null,
          deployment_status: 'deployed',
          updated_at: new Date().toISOString(),
        })
        .eq('id', appId)
        .eq('user_id', userId);

      if (updateError) {
        console.error('❌ Error updating project:', updateError);
        throw new Error(`Failed to update project: ${updateError.message}`);
      }
      console.log('✅ Project updated successfully');
    } else {
      console.log('🆕 Creating new project:', { appId, userId, projectName, subdomain });
      // Create new project
      const { data: insertData, error: createError } = await supabase
        .from('projects')
        .insert({
          id: appId,
          user_id: userId,
          name: sanitizedProjectName,
          cloudflare_subdomain: subdomain,
          cloudflare_pages_project_id: env.CLOUDFLARE_PAGES_PROJECT_NAME,
          cloudflare_pages_deployment_id: deploymentId,
          backend_handler_key: backendHandler ? `handler:${appId}` : null,
          deployment_status: 'deployed',
        })
        .select();

      if (createError) {
        console.error('❌ Error creating project:', createError);
        throw new Error(`Failed to create project: ${createError.message}`);
      }
      console.log('✅ Project created successfully:', insertData);
    }

    // 11. Construct deployment URLs
    const mainUrl = `https://${subdomain}.${env.USER_APPS_DOMAIN}`;

    console.log('Deployment successful:', {
      appId,
      subdomain,
      mainUrl,
      frontendUrl,
      deploymentId,
    });

    // 12. Return success response
    const response: CloudflareDeploymentResponse = {
      success: true,
      url: mainUrl,
      frontendUrl,
      subdomain,
      appId,
      deploymentId,
      message: isRedeployment ? 'Application redeployed successfully' : 'Application deployed successfully',
    };

    return json(response, { headers });
  } catch (error) {
    console.error('Cloudflare deployment error:', error);

    return json(
      {
        error: 'Deployment failed',
        message: error instanceof Error ? error.message : 'Unknown error occurred',
        details: error instanceof Error ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}
