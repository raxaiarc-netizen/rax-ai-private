import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  const { supabase } = createSupabaseServerClient(request, context.cloudflare.env);
  const username = params.username;

  if (!username) {
    return json({ error: 'Username required' }, { status: 400 });
  }

  // Get pagination params from URL
  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get('page') || '1');
  const limit = parseInt(url.searchParams.get('limit') || '20');

  try {
    // Get user profile ID from username
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('id')
      .eq('username', username)
      .single();

    if (!profile) {
      return json({ error: 'Profile not found' }, { status: 404 });
    }

    // Calculate offset
    const offset = (page - 1) * limit;

    // Fetch components for this page
    const { data: components, error, count } = await supabase
      .from('components')
      .select(`
        id, 
        component_code, 
        name, 
        description, 
        html_code, 
        css_code, 
        is_embedded_css, 
        upvotes, 
        downvotes, 
        created_at, 
        usage_count,
        category_id
      `, { count: 'exact' })
      .eq('creator_id', profile.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error('Error fetching components:', error);
      return json({ error: 'Failed to fetch components' }, { status: 500 });
    }

    // Fetch categories for components
    let componentsWithCategories = components || [];
    if (components && components.length > 0) {
      componentsWithCategories = await Promise.all(
        components.map(async (component) => {
          if (component.category_id) {
            const { data: category } = await supabase
              .from('component_categories')
              .select('id, name')
              .eq('id', component.category_id)
              .single();
            return { ...component, category };
          }
          return { ...component, category: null };
        })
      );
    }

    return json({
      components: componentsWithCategories,
      pagination: {
        page,
        limit,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / limit),
        hasMore: offset + limit < (count || 0),
      },
    });
  } catch (error) {
    console.error('Error in profile components API:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}
