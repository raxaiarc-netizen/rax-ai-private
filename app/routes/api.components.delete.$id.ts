import { json, type ActionFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function action({ request, context, params }: ActionFunctionArgs) {
  if (request.method !== 'DELETE') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  const { supabase } = createSupabaseServerClient(request, context.cloudflare.env);
  const { id } = params;

  if (!id) {
    return json({ error: 'Component ID is required' }, { status: 400 });
  }

  // Check authentication
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    return json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Check if user is the creator
    const { data: component, error: fetchError } = await supabase
      .from('components')
      .select('creator_id')
      .eq('id', id)
      .single();

    if (fetchError || !component) {
      return json({ error: 'Component not found' }, { status: 404 });
    }

    if (component.creator_id !== session.user.id) {
      return json({ error: 'Forbidden: You can only delete your own components' }, { status: 403 });
    }

    // Delete component
    const { error: deleteError } = await supabase.from('components').delete().eq('id', id);

    if (deleteError) {
      console.error('Error deleting component:', deleteError);
      return json({ error: 'Failed to delete component' }, { status: 500 });
    }

    return json({ success: true, message: 'Component deleted successfully' });
  } catch (error) {
    console.error('Error in components.delete:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

