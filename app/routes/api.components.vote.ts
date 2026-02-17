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
    const { component_id, vote_type } = body;

    if (!component_id || !vote_type) {
      return json({ error: 'Component ID and vote type are required' }, { status: 400 });
    }

    if (vote_type !== 'upvote' && vote_type !== 'downvote') {
      return json({ error: 'Vote type must be either "upvote" or "downvote"' }, { status: 400 });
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

    // Upsert vote (update if exists, insert if not)
    const { data: vote, error: voteError } = await supabase
      .from('component_votes')
      .upsert(
        {
          component_id,
          user_id: session.user.id,
          vote_type,
        },
        {
          onConflict: 'component_id,user_id',
        },
      )
      .select()
      .single();

    if (voteError) {
      console.error('Error saving vote:', voteError);
      return json({ error: 'Failed to save vote' }, { status: 500 });
    }

    // Fetch updated component vote counts
    const { data: updatedComponent, error: fetchError } = await supabase
      .from('components')
      .select('upvotes, downvotes')
      .eq('id', component_id)
      .single();

    if (fetchError) {
      console.error('Error fetching updated component:', fetchError);
    }

    return json({
      vote,
      component: updatedComponent || { upvotes: 0, downvotes: 0 },
    });
  } catch (error) {
    console.error('Error in components.vote:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

