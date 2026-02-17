/**
 * API route to check if a project has already been imported by local path
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ProjectService } from '~/lib/db/ProjectService';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { localPath } = await request.json();

    if (!localPath) {
      return json({ error: 'localPath is required' }, { status: 400 });
    }

    // Check if project with this local path already exists
    const projectService = new ProjectService(supabase);
    const existingProject = await projectService.getProjectByLocalPath(user.id, localPath);

    if (existingProject) {
      return json(
        {
          exists: true,
          project: existingProject,
        },
        { headers: Object.fromEntries(headers) },
      );
    }

    return json({ exists: false }, { headers: Object.fromEntries(headers) });
  } catch (error) {
    console.error('Error checking duplicate project:', error);
    return json(
      {
        error: error instanceof Error ? error.message : 'Failed to check duplicate',
      },
      { status: 500 },
    );
  }
}
