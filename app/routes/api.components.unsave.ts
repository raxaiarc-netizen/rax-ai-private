/**
 * API Route: Unsave Component
 * POST /api/components/unsave
 */
import { json, type ActionFunctionArgs } from '@remix-run/cloudflare';
import { ProfileService } from '~/lib/db/ProfileService';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  const env = context.cloudflare?.env as any;
  const { supabase } = createSupabaseServerClient(request, env);

  // Check authentication
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { componentId } = body;

    if (!componentId) {
      return json({ error: 'Component ID is required' }, { status: 400 });
    }

    const profileService = new ProfileService(supabase);
    const result = await profileService.unsaveComponent(componentId);

    if (!result.success) {
      return json({ error: result.error || 'Failed to unsave component' }, { status: 500 });
    }

    return json({ success: true });
  } catch (error: any) {
    console.error('Error unsaving component:', error);
    return json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}

