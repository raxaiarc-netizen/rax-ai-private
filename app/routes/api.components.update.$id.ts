import { json, type ActionFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function action({ request, context, params }: ActionFunctionArgs) {
  if (request.method !== 'PATCH') {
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
    const body = await request.json();
    const { 
      name, 
      description, 
      category_id, 
      html_code, 
      css_code, 
      js_code, 
      is_embedded_css, 
      use_tailwind, 
      uses_html5,
      external_css_urls,
      external_js_urls,
      uses_react,
      uses_framer,
      thumbnail_url,
      preferred_theme
    } = body;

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
      return json({ error: 'Forbidden: You can only update your own components' }, { status: 403 });
    }

    // Build update object with only provided fields
    const updates: any = {};
    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;
    if (category_id !== undefined) updates.category_id = category_id;
    if (html_code !== undefined) updates.html_code = html_code;
    if (css_code !== undefined) updates.css_code = css_code;
    if (js_code !== undefined) updates.js_code = js_code;
    if (is_embedded_css !== undefined) updates.is_embedded_css = is_embedded_css;
    if (use_tailwind !== undefined) updates.use_tailwind = use_tailwind;
    if (uses_html5 !== undefined) updates.uses_html5 = uses_html5;
    if (external_css_urls !== undefined) updates.external_css_urls = external_css_urls;
    if (external_js_urls !== undefined) updates.external_js_urls = external_js_urls;
    if (uses_react !== undefined) updates.uses_react = uses_react;
    if (uses_framer !== undefined) updates.uses_framer = uses_framer;
    if (thumbnail_url !== undefined) updates.thumbnail_url = thumbnail_url;
    if (preferred_theme !== undefined) updates.preferred_theme = preferred_theme;

    // Update component
    const { data: updatedComponent, error: updateError } = await supabase
      .from('components')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      console.error('Error updating component:', updateError);
      return json({ error: 'Failed to update component' }, { status: 500 });
    }

    return json({ component: updatedComponent });
  } catch (error) {
    console.error('Error in components.update:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

