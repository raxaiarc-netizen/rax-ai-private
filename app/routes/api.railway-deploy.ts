import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { ProjectService } from '~/lib/db/ProjectService';
import { createRailwayClient } from '~/lib/services/railwayService';
import { createTarballFromFiles, exceedsRailwayLimit } from '~/lib/utils/tarball';

interface RailwayDeploymentRequest {
  projectName: string;
  projectId?: string; // Rax project ID to track deployments
  files: Record<string, string>; // Path -> content mapping
  message?: string; // Optional deployment message
}

interface RailwayDeploymentResponse {
  url: string;
  deploymentId: string;
  deploymentDomain: string;
  logsUrl: string;
  projectId: string;
  environmentId: string;
  serviceId: string;
}

// Helper to sanitize project name for Railway
// Railway requirements: 3-48 characters, alphanumeric + hyphens, no leading/trailing hyphens
function sanitizeProjectName(name: string): string {
  const sanitized = name
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  
  // Ensure it's not empty after sanitization
  return sanitized || 'rax-project';
}

// Create unique project name per user to avoid conflicts
function createUniqueProjectName(baseName: string, userId: string): string {
  // Railway has strict validation - use a simple, short format
  // Format: rax-{timestamp}-{short-user-id}
  const timestamp = Date.now().toString().slice(-6); // Last 6 digits of timestamp
  const userSuffix = userId.substring(0, 6);
  
  // This creates names like: rax-123456-2645d1 (length: 19)
  // Simple, unique, and well within any reasonable character limit
  return `rax-${timestamp}-${userSuffix}`;
}

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    // Initialize Supabase client for authentication
    const { supabase, headers } = createSupabaseServerClient(request, context.cloudflare.env);

    // Check authentication
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return json({ error: 'Unauthorized - Please login to deploy' }, { status: 401 });
    }

    const userId = session.user.id;

    const env = context.cloudflare.env as {
      RAILWAY_API_TOKEN?: string;
    };

    const railwayToken = env.RAILWAY_API_TOKEN;

    if (!railwayToken) {
      return json(
        {
          error: 'Railway API token not configured',
          message: 'Please contact the administrator to configure Railway deployment',
        },
        { status: 500 },
      );
    }

    const body = (await request.json()) as RailwayDeploymentRequest;
    const { projectName, projectId, files, message } = body;

    if (!projectName || !files || Object.keys(files).length === 0) {
      return json({ error: 'Project name and files are required' }, { status: 400 });
    }

    // Log what we received to help debug
    console.log(`Received ${Object.keys(files).length} files for deployment`);
    const lockFileInfo = {
      'package-lock.json': files['package-lock.json'] ? `${(files['package-lock.json'].length / 1024).toFixed(1)}KB` : 'missing',
      'yarn.lock': files['yarn.lock'] ? `${(files['yarn.lock'].length / 1024).toFixed(1)}KB` : 'missing',
    };
    console.log('Lock files:', lockFileInfo);
    
    // Verify package.json exists
    if (!files['package.json']) {
      console.warn('No package.json found - this may cause build issues');
    }

    // Check file size before proceeding
    const sizeCheck = exceedsRailwayLimit(files);
    if (sizeCheck.exceeds) {
      return json(
        {
          error: 'Project files too large',
          message: `Project size (${(sizeCheck.estimatedSize / 1024 / 1024).toFixed(2)}MB) exceeds Railway's ${(sizeCheck.maxSize / 1024 / 1024).toFixed(0)}MB limit`,
        },
        { status: 413 },
      );
    }

    // Create unique project name per user to prevent conflicts
    const sanitizedProjectName = createUniqueProjectName(projectName, userId);

    // Initialize Railway client
    const railway = createRailwayClient(railwayToken);

    // Step 1: Check if project exists or create it
    let railwayProjectId: string | undefined;
    let railwayEnvironmentId: string | undefined;
    let railwayServiceId: string | undefined;
    let existingProject = false;
    let raxProjectRecord = null;

    // If projectId is provided, check if this user already has a deployment for this Rax project
    if (projectId) {
      const projectService = new ProjectService(supabase);
      raxProjectRecord = await projectService.getProjectById(projectId, userId);

      // Check if there's already Railway IDs stored for this Rax project
      if (raxProjectRecord && raxProjectRecord.railway_project_id) {
        railwayProjectId = raxProjectRecord.railway_project_id;
        railwayEnvironmentId = raxProjectRecord.railway_environment_id || undefined;
        railwayServiceId = raxProjectRecord.railway_service_id || undefined;
        existingProject = true;
        console.log(`Redeploying to existing Railway project: ${railwayProjectId} for user: ${userId}`);
      }
    }

    // If no existing Railway project found, create new one
    if (!existingProject) {
      try {
        console.log(`Creating new Railway project: "${sanitizedProjectName}" (length: ${sanitizedProjectName.length}) for user: ${userId}`);

        // Validate project name before sending to Railway
        if (sanitizedProjectName.length < 3 || sanitizedProjectName.length > 32) {
          throw new Error(
            `Invalid project name length: ${sanitizedProjectName.length}. Must be between 3-32 characters.`,
          );
        }
        
        // Additional validation: ensure no consecutive hyphens and valid format
        if (sanitizedProjectName.includes('--') || sanitizedProjectName.startsWith('-') || sanitizedProjectName.endsWith('-')) {
          throw new Error(`Invalid project name format: "${sanitizedProjectName}". Cannot have consecutive hyphens or start/end with hyphen.`);
        }

        // Create Railway project
        const newProject = await railway.createProject(sanitizedProjectName, `Deployed from Rax.ai`);
        railwayProjectId = newProject.id;
        console.log(`Created Railway project: ${railwayProjectId}`);

        // Get or create production environment
        const environments = await railway.getProjectEnvironments(railwayProjectId);
        let productionEnv = environments.find((env) => env.name === 'production');

        if (!productionEnv) {
          productionEnv = await railway.createEnvironment(railwayProjectId, 'production');
        }

        railwayEnvironmentId = productionEnv.id;
        console.log(`Using Railway environment: ${railwayEnvironmentId}`);

        // Create service
        const newService = await railway.createService(
          railwayProjectId,
          railwayEnvironmentId,
          sanitizedProjectName,
        );
        railwayServiceId = newService.id;
        console.log(`Created Railway service: ${railwayServiceId}`);

        // Configure service with Nixpacks hints for faster builds
        console.log('Configuring service for optimal build performance...');
        
        // Detect package manager from lock files
        const hasYarnLock = !!files['yarn.lock'];
        const packageManager = hasYarnLock ? 'yarn' : 'npm';
        
        // Set Nixpacks provider to Node.js explicitly for faster detection
        const initialVariables: Record<string, string> = {
          PORT: '$PORT', // Railway's dynamic port
          NIXPACKS_NO_MUSL: '1', // Use glibc for faster builds
          NIXPACKS_PKGS: 'nodejs_20', // Use Node.js 20 LTS
        };
        
        // Tell Nixpacks to use the detected package manager
        if (packageManager === 'yarn') {
          console.log('Configuring for yarn...');
          initialVariables.NIXPACKS_INSTALL_CMD = 'yarn install --frozen-lockfile';
        } else {
          console.log('Configuring for npm...');
          initialVariables.NIXPACKS_INSTALL_CMD = 'npm ci';
        }
        
        try {
          await railway.updateServiceVariables(railwayServiceId, railwayEnvironmentId, initialVariables);
          console.log('Service optimized for', packageManager, 'builds');
        } catch (error) {
          console.error('Failed to configure service:', error);
        }

        // Store the Railway IDs in the database if we have a Rax project ID
        if (projectId && railwayProjectId && railwayEnvironmentId && railwayServiceId) {
          try {
            await supabase
              .from('projects')
              .update({
                railway_project_id: railwayProjectId,
                railway_environment_id: railwayEnvironmentId,
                railway_service_id: railwayServiceId,
              })
              .eq('id', projectId)
              .eq('user_id', userId);
            console.log(`Stored Railway IDs for Rax project: ${projectId}`);
          } catch (error) {
            console.error('Error storing Railway IDs:', error);
            // Don't fail the deployment if we can't store the mapping
          }
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        console.error('Error creating Railway project:', {
          error: errorMessage,
          projectName: sanitizedProjectName,
          projectNameLength: sanitizedProjectName.length,
          userId,
        });
        return json(
          {
            error: 'Failed to create Railway project',
            message: errorMessage,
            details: {
              projectName: sanitizedProjectName,
              length: sanitizedProjectName.length,
            },
          },
          { status: 500 },
        );
      }
    }

    // Ensure we have all required IDs
    if (!railwayProjectId || !railwayEnvironmentId || !railwayServiceId) {
      throw new Error('Failed to create or find Railway project, environment, or service');
    }

    // Step 2: Detect package manager and optimize build configuration
    const hasYarnLock = !!files['yarn.lock'];
    const packageManager = hasYarnLock ? 'yarn' : 'npm';
    
    console.log(`Detected package manager: ${packageManager}`);
    
    // Add railway.json configuration if not present
    if (!files['railway.json']) {
      const packageJsonContent = files['package.json'];
      let installCommand = '';
      let buildCommand = '';
      let startCommand = 'npm start';
      
      // Set commands based on package manager
      if (packageManager === 'yarn') {
        installCommand = 'yarn install --frozen-lockfile';
        buildCommand = 'yarn build';
      } else {
        installCommand = 'npm ci';
        buildCommand = 'npm run build';
      }
      
      if (packageJsonContent) {
        try {
          const packageJson = JSON.parse(packageJsonContent);
          const scripts = packageJson.scripts || {};
          
          // Check if build script exists
          if (!scripts.build) {
            buildCommand = ''; // No build needed
          }
          
          // Determine start command
          if (scripts.start) {
            startCommand = packageManager === 'yarn' ? 'yarn start' : 'npm start';
          } else if (scripts.dev) {
            startCommand = packageManager === 'yarn' ? 'yarn dev' : 'npm run dev';
          } else if (packageJson.main) {
            startCommand = `node ${packageJson.main}`;
          }
          
          console.log('Build configuration:', { installCommand, buildCommand, startCommand });
        } catch (error) {
          console.error('Error parsing package.json:', error);
        }
      }
      
      // Create optimized railway.json
      const railwayConfig: any = {
        $schema: 'https://railway.app/railway.schema.json',
        build: {
          builder: 'NIXPACKS',
        },
        deploy: {
          startCommand: startCommand,
          restartPolicyType: 'ON_FAILURE',
          restartPolicyMaxRetries: 10,
        },
      };
      
      // Only add buildCommand if there's a build step
      if (buildCommand) {
        railwayConfig.build.buildCommand = `${installCommand} && ${buildCommand}`;
      }
      
      files['railway.json'] = JSON.stringify(railwayConfig, null, 2);
      console.log('Added railway.json configuration:', railwayConfig);
    }

    // Step 3: Create tarball from files
    console.log('Creating tarball from files...');
    const tarball = await createTarballFromFiles(files);
    console.log(`Tarball created: ${(tarball.length / 1024 / 1024).toFixed(2)}MB`);

    // Step 4: Upload to Railway
    console.log('Uploading to Railway...');
    const uploadResponse = await railway.uploadDeployment(
      railwayProjectId,
      railwayEnvironmentId,
      railwayServiceId,
      tarball,
      message || 'Deployed from Rax.ai',
    );

    console.log('Upload successful:', uploadResponse);
    console.log('Deployment ID:', uploadResponse.deployment_id);

    // Step 5: Generate and get the actual public domain for the service
    console.log('Generating public domain for service...');
    let publicUrl = `https://railway.com/project/${railwayProjectId}/service/${railwayServiceId}`;
    
    try {
      // First, try to generate a public domain for the service
      console.log('Creating public Railway domain...');
      const newDomain = await railway.generatePublicDomain(railwayServiceId, railwayEnvironmentId);
      
      if (newDomain && newDomain.domain) {
        publicUrl = `https://${newDomain.domain}`;
        console.log('Generated Railway public domain:', publicUrl);
      } else {
        // If generation failed, try to fetch existing domains
        console.log('Domain generation response empty, fetching existing domains...');
        const domains = await railway.listServiceDomains(railwayServiceId);
        console.log('Service domains:', domains);
        
        if (domains && domains.length > 0) {
          // Find the Railway-generated public domain
          const railwayDomain = domains.find(
            (d) => d.domain.endsWith('.railway.app') || d.domain.endsWith('.up.railway.app'),
          );
          
          if (railwayDomain) {
            publicUrl = `https://${railwayDomain.domain}`;
            console.log('Found existing Railway public domain:', publicUrl);
          }
        }
      }
    } catch (error) {
      console.error('Error generating/fetching service domain:', error);
      console.log('Will return Railway dashboard URL as fallback');
      // Continue with dashboard URL if domain generation/fetch fails
    }

    // Step 6: Return deployment info with the correct public URL
    const response: RailwayDeploymentResponse = {
      url: publicUrl, // The actual public URL to preview the app
      deploymentId: uploadResponse.deployment_id,
      deploymentDomain: uploadResponse.deployment_domain || publicUrl.replace('https://', ''),
      logsUrl: uploadResponse.logs_url || `https://railway.com/project/${railwayProjectId}/service/${railwayServiceId}`,
      projectId: railwayProjectId,
      environmentId: railwayEnvironmentId,
      serviceId: railwayServiceId,
    };

    return json(response, { headers });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    console.error('Railway deployment error:', {
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
    });

    return json(
      {
        error: 'Deployment failed',
        message: errorMessage,
      },
      { status: 500 },
    );
  }
}
