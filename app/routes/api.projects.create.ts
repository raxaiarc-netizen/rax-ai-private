/**
 * Create a new project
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

    const { name, description, framework, template, chatId } = await request.json();

    if (!name) {
      return json({ error: 'Project name is required' }, { status: 400 });
    }

    const projectService = new ProjectService(supabase);
    const project = await projectService.createProject(user.id, name, {
      description,
      framework,
      template,
      chatId,
    });

    return json(
      {
      success: true,
      project,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Create project error:', error);
    return json({ error: error.message || 'Failed to create project' }, { status: 500 });
  }
}
