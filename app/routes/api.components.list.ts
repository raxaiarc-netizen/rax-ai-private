import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';

export async function loader({ request, context }: LoaderFunctionArgs) {
  // Use admin client to bypass RLS for public component listing
  const { createSupabaseAdminClient } = await import('~/lib/supabase/client.server');
  const supabase = createSupabaseAdminClient(context.cloudflare.env);
  const url = new URL(request.url);
  
  // Get query parameters
  const categoryId = url.searchParams.get('category_id');
  const sortBy = url.searchParams.get('sort_by') || 'popular'; // popular, recent, top_rated
  const search = url.searchParams.get('search');
  const creatorId = url.searchParams.get('creator_id');
  const limit = parseInt(url.searchParams.get('limit') || '50');
  const offset = parseInt(url.searchParams.get('offset') || '0');

  try {
    // Use optimized view that pre-joins creator and category info (eliminates N+1 queries)
    // This is 5-20x faster than fetching creator/category for each component
    // Only select fields needed for listing (not full html_code/css_code for performance)
    let query = supabase
      .from('components_with_details')
      .select(
        'id, component_code, name, description, is_embedded_css, upvotes, downvotes, created_at, usage_count, category_id, creator_id, thumbnail_url, creator, category',
        { count: 'exact' }
      )
      .range(offset, offset + limit - 1);

    // Apply filters
    if (categoryId) {
      query = query.eq('category_id', categoryId);
    }

    if (creatorId) {
      query = query.eq('creator_id', creatorId);
    }

    if (search) {
      query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%,component_code.ilike.%${search}%`);
    }

    // Apply sorting
    switch (sortBy) {
      case 'recent':
        query = query.order('created_at', { ascending: false });
        break;
      case 'top_rated':
        query = query.order('upvotes', { ascending: false });
        break;
      case 'popular':
      default:
        query = query.order('usage_count', { ascending: false });
        break;
    }

    const { data: components, error, count } = await query;

    if (error) {
      console.error('Error fetching components:', error);
      console.error('Supabase error details:', JSON.stringify(error));
      return json({ error: 'Failed to fetch components', details: error.message }, { status: 500 });
    }

    console.log('Components fetched:', components?.length || 0);

    // Components already include creator and category from the view - no additional queries needed!
    const formattedComponents = (components || []).map((component) => {
      return {
        ...component,
        // creator and category are already included from the view
      };
    });

    return json({ 
      components: formattedComponents,
      totalCount: count || 0,
      limit,
      offset
    }, {
      headers: {
        // Cache for 30 seconds, allow stale content for 60 seconds while revalidating
        'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
      }
    });
  } catch (error) {
    console.error('Error in components.list:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

