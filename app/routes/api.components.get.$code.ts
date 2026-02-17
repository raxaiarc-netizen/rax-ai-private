import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseAdminClient } from '~/lib/supabase/client.server';

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  // Use admin client to bypass RLS for public component access
  const supabase = createSupabaseAdminClient(context.cloudflare.env);
  const { code } = params;

  if (!code) {
    return json({ error: 'Component code is required' }, { status: 400 });
  }

  try {
    // Fetch component with ALL fields (including html_code, css_code, js_code)
    // We need the full table here, not the optimized view
    const { data: component, error } = await supabase
      .from('components')
      .select('*')
      .eq('component_code', code)
      .single();

    if (error || !component) {
      console.error('Error fetching component:', error);
      return json({ error: 'Component not found' }, { status: 404 });
    }

    // Fetch creator info from user_profiles (optimized - single query)
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('id, username, display_name, avatar_url')
      .eq('id', component.creator_id)
      .single();
    
    // Fetch category
    let category = null;
    if (component.category_id) {
      const { data: cat } = await supabase
        .from('component_categories')
        .select('id, name')
        .eq('id', component.category_id)
        .single();
      category = cat;
    }

    // Format component with creator info
    const formattedComponent = {
      ...component,
      creator: profile
        ? {
            id: profile.id,
            username: profile.display_name || profile.username,
            avatar: profile.avatar_url,
          }
        : null,
      category,
    };

    return json(
      { component: formattedComponent },
      {
        headers: {
          // Cache individual components for 60 seconds
          'Cache-Control': 'public, max-age=60, stale-while-revalidate=120',
        }
      }
    );
  } catch (error) {
    console.error('Error in components.get:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

