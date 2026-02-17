/**
 * Get, update, or delete a project
 */
import { type ActionFunctionArgs, type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ProjectService } from '~/lib/db/ProjectService';

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { projectId } = params;
    if (!projectId) {
      return json({ error: 'Project ID is required' }, { status: 400 });
    }

    const projectService = new ProjectService(supabase);
    const project = await projectService.getProjectById(projectId, user.id);

    if (!project) {
      return json(
        { error: 'Project not found' },
        { status: 404, headers: Object.fromEntries(headers) },
      );
    }

    return json(
      {
        project,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Get project error:', error);
    return json({ error: error.message || 'Failed to get project' }, { status: 500 });
  }
}

export async function action({ request, context, params }: ActionFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { projectId } = params;
    if (!projectId) {
      return json({ error: 'Project ID is required' }, { status: 400 });
    }

    const projectService = new ProjectService(supabase);

    // Handle DELETE
    if (request.method === 'DELETE') {
      const success = await projectService.deleteProject(projectId, user.id);

      if (!success) {
        return json(
          { error: 'Failed to delete project' },
          { status: 500, headers: Object.fromEntries(headers) },
        );
      }

      return json(
        {
          success: true,
        },
        { headers: Object.fromEntries(headers) },
      );
    }

    // Handle PATCH/PUT (update)
    if (request.method === 'PATCH' || request.method === 'PUT') {
      const updates = await request.json();

      const project = await projectService.updateProject(projectId, user.id, updates);

      return json(
        {
          success: true,
          project,
        },
        { headers: Object.fromEntries(headers) },
      );
    }

    return json({ error: 'Method not allowed' }, { status: 405 });
  } catch (error: any) {
    console.error('Project action error:', error);
    return json({ error: error.message || 'Failed to perform action' }, { status: 500 });
  }
}
