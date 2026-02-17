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
    // Test 1: Try to access the components bucket directly
    const { data: bucketFiles, error: bucketError } = await supabase.storage
      .from('components')
      .list('', {
        limit: 1,
      });

    // Test 2: Try to get the public URL (this works even if bucket is empty)
    const { data: urlData } = supabase.storage
      .from('components')
      .getPublicUrl('test.png');

    // Test 3: Check if we can create a folder path
    const testPath = `component-thumbnails/${session.user.id}/test.txt`;
    
    return json({
      success: true,
      authenticated: true,
      userId: session.user.id,
      tests: {
        bucketAccess: {
          success: !bucketError,
          error: bucketError ? bucketError.message : null,
          canListFiles: !!bucketFiles,
          fileCount: bucketFiles?.length || 0,
        },
        publicUrlGeneration: {
          success: !!urlData.publicUrl,
          exampleUrl: urlData.publicUrl,
          urlPattern: `https://.../storage/v1/object/public/components/...`,
        },
        uploadPath: {
          userId: session.user.id,
          expectedPath: testPath,
          folderStructure: `component-thumbnails/${session.user.id}/filename.ext`,
        }
      },
      recommendation: bucketError 
        ? `Error accessing bucket: ${bucketError.message}. Make sure the 'components' bucket exists and has proper policies.`
        : `✅ Bucket access successful! You can now upload thumbnails.`,
    });

  } catch (error) {
    console.error('Error in storage test:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return json({ 
      error: `Internal server error: ${errorMessage}`,
      stack: error instanceof Error ? error.stack : undefined,
    }, { status: 500 });
  }
}
