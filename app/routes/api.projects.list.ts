/**
 * List user projects
 */
import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ProjectService } from '~/lib/db/ProjectService';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const url = new URL(request.url);
    const status = (url.searchParams.get('status') || 'active') as 'active' | 'archived' | 'deleted';
    const limit = parseInt(url.searchParams.get('limit') || '100');
    const offset = parseInt(url.searchParams.get('offset') || '0');

    const projectService = new ProjectService(supabase);
    const { projects, totalCount } = await projectService.listProjects(user.id, status, limit, offset);

    return json(
      {
      projects,
        totalCount,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('List projects error:', error);
    return json(
      {
        projects: [],
        totalCount: 0,
        error: error.message || 'Failed to list projects',
      },
      { status: 500 },
    );
  }
}
