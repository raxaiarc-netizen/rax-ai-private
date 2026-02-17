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
    const { imageData, componentId } = body;

    if (!imageData) {
      return json({ error: 'No image data provided' }, { status: 400 });
    }

    // Convert base64 to buffer
    // Remove data:image/png;base64, prefix if present
    const base64Data = imageData.replace(/^data:image\/\w+;base64,/, '');
    
    // Convert base64 to Uint8Array using Buffer (works in Node/Cloudflare Workers)
    const buffer = Buffer.from(base64Data, 'base64');

    // Generate unique filename
    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(7);
    const fileName = `${componentId || `component-${timestamp}-${randomStr}`}.png`;
    const filePath = `component-thumbnails/${session.user.id}/${fileName}`;

    // Upload to Supabase Storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('components')
      .upload(filePath, buffer, {
        contentType: 'image/png',
        upsert: true,
      });

    if (uploadError) {
      console.error('Error uploading screenshot:', uploadError);
      return json({ error: `Failed to upload screenshot: ${uploadError.message}` }, { status: 500 });
    }

    // Get public URL
    const { data: urlData } = supabase.storage
      .from('components')
      .getPublicUrl(filePath);

    const thumbnailUrl = urlData.publicUrl;

    // If componentId is provided, update the component
    if (componentId) {
      const { error: updateError } = await supabase
        .from('components')
        .update({ thumbnail_url: thumbnailUrl })
        .eq('id', componentId)
        .eq('creator_id', session.user.id); // Ensure user owns the component

      if (updateError) {
        console.error('Error updating component thumbnail:', updateError);
        return json({ error: 'Failed to update component thumbnail' }, { status: 500 });
      }
    }

    return json({ 
      thumbnailUrl,
      message: 'Screenshot captured and saved successfully' 
    }, { status: 200 });

  } catch (error) {
    console.error('Error in screenshot capture:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return json({ error: `Internal server error: ${errorMessage}` }, { status: 500 });
  }
}
