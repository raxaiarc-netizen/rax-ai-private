import { json, type ActionFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  const { supabase } = createSupabaseServerClient(request, context.cloudflare.env);

  // Check authentication
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    return json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { component_id, chat_id } = body;

    if (!component_id) {
      return json({ error: 'Component ID is required' }, { status: 400 });
    }

    // Check if component exists
    const { data: component, error: componentError } = await supabase
      .from('components')
      .select('id')
      .eq('id', component_id)
      .single();

    if (componentError || !component) {
      return json({ error: 'Component not found' }, { status: 404 });
    }

    // Record usage
    const { data: usage, error: usageError } = await supabase
      .from('component_usage')
      .insert({
        component_id,
        user_id: session.user.id,
        chat_id: chat_id || null,
      })
      .select()
      .single();

    if (usageError) {
      console.error('Error recording component usage:', usageError);
      return json({ error: 'Failed to record usage' }, { status: 500 });
    }

    // Fetch updated component usage count
    const { data: updatedComponent, error: fetchError } = await supabase
      .from('components')
      .select('usage_count')
      .eq('id', component_id)
      .single();

    if (fetchError) {
      console.error('Error fetching updated component:', fetchError);
    }

    return json({
      usage,
      component: updatedComponent || { usage_count: 0 },
    });
  } catch (error) {
    console.error('Error in components.use:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

