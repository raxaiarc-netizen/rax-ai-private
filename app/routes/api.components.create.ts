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

    console.log('[ComponentCreate] Request data:', { 
      name: name?.substring(0, 50), 
      hasHtml: !!html_code, 
      htmlLength: html_code?.length,
      userId: session.user.id 
    });

    // Validate required fields
    if (!name || !html_code) {
      console.log('[ComponentCreate] Validation failed: missing required fields', { 
        hasName: !!name, 
        hasHtml: !!html_code 
      });
      return json({ error: 'Name and HTML code are required' }, { status: 400 });
    }

    // Validate name length
    if (name.length < 3 || name.length > 100) {
      console.log('[ComponentCreate] Validation failed: invalid name length', { length: name.length });
      return json({ error: 'Name must be between 3 and 100 characters' }, { status: 400 });
    }

    // Generate unique component code using database function
    const { data: codeResult, error: codeError } = await supabase.rpc('generate_component_code');

    if (codeError || !codeResult) {
      console.error('Error generating component code:', codeError);
      return json({ error: 'Failed to generate component code' }, { status: 500 });
    }

    const component_code = codeResult;

    // Insert component
    const { data: component, error: insertError } = await supabase
      .from('components')
      .insert({
        component_code,
        name,
        description: description || null,
        category_id: category_id || null,
        creator_id: session.user.id,
        html_code,
        css_code: css_code || null,
        js_code: js_code || null,
        is_embedded_css: is_embedded_css || false,
        use_tailwind: use_tailwind || false,
        uses_html5: uses_html5 || false,
        external_css_urls: external_css_urls || null,
        external_js_urls: external_js_urls || null,
        uses_react: uses_react || false,
        uses_framer: uses_framer || false,
        preview_iframe_ready: true,
        usage_count: 0,
        upvotes: 0,
        downvotes: 0,
        thumbnail_url: thumbnail_url || null,
        preferred_theme: preferred_theme || 'light',
      })
      .select()
      .single();

    if (insertError) {
      console.error('Error creating component:', insertError);
      return json({ error: 'Failed to create component' }, { status: 500 });
    }

    return json({ component }, { status: 201 });
  } catch (error) {
    console.error('Error in components.create:', error);
    return json({ error: 'Internal server error' }, { status: 500 });
  }
}

