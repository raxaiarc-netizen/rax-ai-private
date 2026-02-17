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
    const formData = await request.formData();
    const file = formData.get('file') as Blob;
    const componentId = formData.get('componentId') as string;

    if (!file) {
      return json({ error: 'No file provided' }, { status: 400 });
    }

    // Validate file type
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!validTypes.includes(file.type)) {
      return json({ error: 'Invalid file type. Only JPEG, PNG, WebP, and GIF are allowed.' }, { status: 400 });
    }

    // Validate file size (max 5MB)
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      return json({ error: 'File size too large. Maximum 5MB allowed.' }, { status: 400 });
    }

    // Generate unique filename
    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(7);
    const fileExt = file.type.split('/')[1] || 'png';
    const fileName = `${componentId || `component-${timestamp}-${randomStr}`}.${fileExt}`;
    const filePath = `component-thumbnails/${session.user.id}/${fileName}`;

    // Convert Blob to ArrayBuffer
    const arrayBuffer = await file.arrayBuffer();

    // Upload to Supabase Storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from('components')
      .upload(filePath, arrayBuffer, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      console.error('Error uploading thumbnail:', uploadError);
      return json({ error: `Failed to upload thumbnail: ${uploadError.message}` }, { status: 500 });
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
      message: 'Thumbnail uploaded successfully' 
    }, { status: 200 });

  } catch (error) {
    console.error('Error in thumbnail upload:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return json({ error: `Internal server error: ${errorMessage}` }, { status: 500 });
  }
}
