import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function loader({ request, context }: LoaderFunctionArgs) {
  const { supabase } = createSupabaseServerClient(request, context.cloudflare.env);

  // Check authentication
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    return json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const sortBy = url.searchParams.get('sort_by') || 'recent'; // recent, popular, top_rated

    // Build the query
    let query = supabase
      .from('components')
      .select(`
        *,
        category:category_id (
          id,
          name
        )
      `)
      .eq('creator_id', session.user.id);

    // Apply sorting
    switch (sortBy) {
      case 'popular':
        query = query.order('usage_count', { ascending: false });
        break;
      case 'top_rated':
        query = query.order('upvotes', { ascending: false });
        break;
      case 'recent':
      default:
        query = query.order('created_at', { ascending: false });
        break;
    }

    const { data: components, error } = await query;

    if (error) {
      console.error('Error fetching user components:', error);
      return json({ error: 'Failed to fetch components' }, { status: 500 });
    }

    return json({ components: components || [] });
  } catch (error) {
    console.error('Error in components.my-components:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

