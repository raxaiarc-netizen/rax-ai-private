/**
 * API endpoint to load chat snapshots from S3
 * Returns the compressed snapshot blob for WebContainer restoration
 */
import { type LoaderFunctionArgs, type HeadersInit } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ChatService } from '~/lib/db/ChatService';
import { S3StorageClient } from '~/lib/storage/s3-client';

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { chatId } = params;
    if (!chatId) {
      return new Response('Chat ID is required', { status: 400 });
    }

    // Get snapshot key from chat metadata
    const chatService = new ChatService(supabase);
    const snapshotKey = await chatService.getSnapshotKey(chatId, user.id);

    if (!snapshotKey) {
      return new Response('No snapshot found for this chat', { 
        status: 404,
        headers: Object.fromEntries(headers) as HeadersInit,
      });
    }

    // Initialize S3 client
    const s3Client = new S3StorageClient({
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
      region: env.AWS_REGION,
      bucket: env.S3_PROJECT_FILES_BUCKET,
    });

    // Get compressed snapshot from S3
    const snapshotBuffer = await s3Client.get(snapshotKey, false);

    if (!snapshotBuffer) {
      return new Response('Snapshot file not found in S3', { 
        status: 404,
        headers: Object.fromEntries(headers) as HeadersInit,
      });
    }

    // Return the compressed snapshot as binary
    return new Response(snapshotBuffer as Buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': (snapshotBuffer as Buffer).length.toString(),
        ...Object.fromEntries(headers),
      } as HeadersInit,
    });
  } catch (error: any) {
    console.error('[SnapshotLoader] Error:', error);
    return new Response(error.message || 'Failed to load snapshot', { status: 500 });
  }
}
