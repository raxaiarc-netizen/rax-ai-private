import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

/**
 * Get Cloudflare deployment info for a chat/project
 * 
 * GET /api/cloudflare-deployment/:chatId
 */
export async function loader({ request, params, context }: LoaderFunctionArgs) {
  const { chatId } = params;

  console.log('API: Fetching deployment for chatId:', chatId);

  if (!chatId) {
    return json({ error: 'Chat ID is required' }, { status: 400 });
  }

  try {
    const env = context.cloudflare.env as Env;

    // Try to get auth from Bearer token first, then fall back to cookies
    const authHeader = request.headers.get('authorization');
    console.log('API: Has Authorization header?', !!authHeader);

    const { supabase, headers, userId } = await createSupabaseServerClient(request, env);

    console.log('API: User ID:', userId);

    if (!userId) {
      console.log('API: No user ID found, checking if Bearer token provided');
      // If no userId from cookies but we have a Bearer token, try using it directly
      if (authHeader?.startsWith('Bearer ')) {
        const token = authHeader.substring(7);
        console.log('API: Attempting to verify Bearer token');

        // Verify token with Supabase
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);

        if (authError || !user) {
          console.error('API: Bearer token verification failed:', authError);
          return json({ error: 'Unauthorized' }, { status: 401, headers });
        }

        console.log('API: Bearer token verified, user ID:', user.id);

        // Continue with this user ID
        const { data: project, error } = await supabase
          .from('projects')
          .select('id, cloudflare_subdomain, cloudflare_pages_deployment_id, deployment_status, updated_at')
          .eq('id', chatId)
          .eq('user_id', user.id)
          .maybeSingle();

        console.log('API: Query result:', { project, error });

        if (error) {
          console.error('API: Error fetching deployment:', error);
          return json({ error: 'Failed to fetch deployment' }, { status: 500, headers });
        }

        if (!project || !project.cloudflare_subdomain) {
          console.log('API: No deployment found for chatId:', chatId);
          return json({ deployment: null }, { headers });
        }

        console.log('API: Found deployment:', {
          subdomain: project.cloudflare_subdomain,
          deploymentId: project.cloudflare_pages_deployment_id,
          status: project.deployment_status,
        });

        const deployment = {
          url: `https://${project.cloudflare_subdomain}.${env.USER_APPS_DOMAIN || 'rax-ai.com'}`,
          frontendUrl: project.cloudflare_pages_deployment_id
            ? `https://${project.cloudflare_pages_deployment_id}.worker.dev`
            : '',
          subdomain: project.cloudflare_subdomain,
          deployedAt: project.updated_at,
          status: project.deployment_status || 'deployed',
        };

        return json({ deployment }, { headers });
      }

      return json({ error: 'Unauthorized' }, { status: 401, headers });
    }

    // Query projects table by chat_id (project_id column stores chat IDs)
    const { data: project, error } = await supabase
      .from('projects')
      .select('id, cloudflare_subdomain, cloudflare_pages_deployment_id, deployment_status, updated_at')
      .eq('id', chatId)
      .eq('user_id', userId)
      .maybeSingle();

    console.log('API: Query result:', { project, error });

    if (error) {
      console.error('API: Error fetching deployment:', error);
      return json({ error: 'Failed to fetch deployment' }, { status: 500, headers });
    }

    // If no project found or not deployed to Cloudflare
    if (!project || !project.cloudflare_subdomain) {
      console.log('API: No deployment found for chatId:', chatId);
      return json({ deployment: null }, { headers });
    }

    console.log('API: Found deployment:', {
      subdomain: project.cloudflare_subdomain,
      deploymentId: project.cloudflare_pages_deployment_id,
      status: project.deployment_status,
    });

    // Construct deployment info
    const deployment = {
      url: `https://${project.cloudflare_subdomain}.${env.USER_APPS_DOMAIN || 'rax-ai.com'}`,
      frontendUrl: project.cloudflare_pages_deployment_id
        ? `https://${project.cloudflare_pages_deployment_id}.worker.dev`
        : '',
      subdomain: project.cloudflare_subdomain,
      deployedAt: project.updated_at,
      status: project.deployment_status || 'deployed',
    };

    return json({ deployment }, { headers });
  } catch (error) {
    console.error('Error in deployment loader:', error);
    return json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
