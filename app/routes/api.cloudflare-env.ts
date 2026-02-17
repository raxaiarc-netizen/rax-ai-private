import { type ActionFunctionArgs, type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { ProjectService } from '~/lib/db/ProjectService';
import { CloudflarePagesService } from '~/lib/cloudflare/pagesService';

/**
 * GET /api/cloudflare-env?appId={appId}
 * Fetch environment variables for an app
 */
export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    // 1. Authentication
    const { supabase, headers } = createSupabaseServerClient(request, context.cloudflare.env);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return json({ error: 'Unauthorized' }, { status: 401, headers });
    }

    const userId = session.user.id;

    // 2. Get app ID from query params
    const url = new URL(request.url);
    const appId = url.searchParams.get('appId');

    if (!appId) {
      return json({ error: 'App ID required' }, { status: 400, headers });
    }

    // 3. Verify ownership
    const projectService = new ProjectService(supabase);
    const project = await projectService.get(appId);

    if (!project) {
      return json({ error: 'Project not found' }, { status: 404, headers });
    }

    if (project.user_id !== userId) {
      return json({ error: 'Unauthorized - You do not own this project' }, { status: 403, headers });
    }

    // 4. Get environment variables from KV
    const env = context.cloudflare.env;
    const pagesService = new CloudflarePagesService(env);
    const envVars = await pagesService.getEnvironmentVariables(appId, env);

    return json({ envVars }, { headers });
  } catch (error) {
    console.error('Get env vars error:', error);

    return json(
      {
        error: 'Failed to get environment variables',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/cloudflare-env
 * Add a new environment variable
 * 
 * Request body:
 * {
 *   appId: string,
 *   key: string,
 *   value: string
 * }
 * 
 * PUT /api/cloudflare-env
 * Update an existing environment variable
 * 
 * Request body:
 * {
 *   appId: string,
 *   key: string,
 *   value: string
 * }
 * 
 * DELETE /api/cloudflare-env
 * Delete an environment variable
 * 
 * Request body:
 * {
 *   appId: string,
 *   key: string
 * }
 */
export async function action({ request, context }: ActionFunctionArgs) {
  try {
    // 1. Authentication
    const { supabase, headers } = createSupabaseServerClient(request, context.cloudflare.env);

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return json({ error: 'Unauthorized' }, { status: 401, headers });
    }

    const userId = session.user.id;

    // 2. Parse request body
    const body = await request.json();
    const { appId, key, value } = body;

    if (!appId || !key) {
      return json({ error: 'App ID and key are required' }, { status: 400, headers });
    }

    // 3. Verify ownership
    const projectService = new ProjectService(supabase);
    const project = await projectService.get(appId);

    if (!project) {
      return json({ error: 'Project not found' }, { status: 404, headers });
    }

    if (project.user_id !== userId) {
      return json({ error: 'Unauthorized - You do not own this project' }, { status: 403, headers });
    }

    // 4. Initialize Pages service
    const env = context.cloudflare.env;
    const pagesService = new CloudflarePagesService(env);

    // 5. Handle different HTTP methods
    if (request.method === 'POST' || request.method === 'PUT') {
      // Add or update environment variable
      if (!value) {
        return json({ error: 'Value is required' }, { status: 400, headers });
      }

      await pagesService.updateEnvironmentVariable(appId, key, value, env);

      return json(
        {
          success: true,
          message: 'Environment variable updated successfully',
          key,
        },
        { headers }
      );
    } else if (request.method === 'DELETE') {
      // Delete environment variable
      await pagesService.deleteEnvironmentVariable(appId, key, env);

      return json(
        {
          success: true,
          message: 'Environment variable deleted successfully',
          key,
        },
        { headers }
      );
    } else {
      return json({ error: 'Method not allowed' }, { status: 405, headers });
    }
  } catch (error) {
    console.error('Env vars action error:', error);

    return json(
      {
        error: 'Failed to update environment variables',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
