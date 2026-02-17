import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseAdminClient } from '~/lib/supabase/client.server';

export async function loader({ request, context }: LoaderFunctionArgs) {
  // Use admin client to bypass RLS for public category listing
  const supabase = createSupabaseAdminClient(context.cloudflare.env);

  try {
    // Fetch categories with component counts
    const { data: categories, error } = await supabase
      .from('component_categories')
      .select(`
        *,
        component_count:components(count)
      `)
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching categories:', error);
      return json({ error: 'Failed to fetch categories' }, { status: 500 });
    }

    // Format the response
    const formattedCategories = categories?.map((category) => ({
      id: category.id,
      name: category.name,
      is_verified: category.is_verified,
      created_at: category.created_at,
      component_count: category.component_count?.[0]?.count || 0,
    }));

    return json({ categories: formattedCategories || [] });
  } catch (error) {
    console.error('Error in component-categories.list:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

