/**
 * Save compressed chat data
 * Handles LZ4-compressed messages and snapshots from the background sync worker
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ChatService } from '~/lib/db/ChatService';
import { S3StorageClient } from '~/lib/storage/s3-client';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as any;

    // Check if Supabase is configured
    if (!env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) {
      console.warn('Supabase not configured - chat saving disabled');
      return json(
        {
          error: 'Chat persistence is not configured',
          hint: 'Your chat is saved locally in your browser',
        },
        { status: 503 },
      );
    }

    const { supabase, headers } = createSupabaseServerClient(request, env);
    const { user } = await requireAuth(supabase);

    // Parse multipart form data
    const formData = await request.formData();

    const chatId = formData.get('chatId') as string;
    const title = formData.get('title') as string | null;
    const messagesBlob = formData.get('messages') as Blob | null;
    const snapshotBlob = formData.get('snapshot') as Blob | null;

    if (!chatId) {
      return json({ error: 'Chat ID is required' }, { status: 400 });
    }

    let messages: any[] | undefined;
    let snapshot: any | undefined;

    // Decompress messages if provided
    if (messagesBlob) {
      try {
        const compressedArray = new Uint8Array(await messagesBlob.arrayBuffer());
        
        // Dynamic import of lz4 decompression (server-side compatible)
        const lz4 = await import('lz4js');
        
        // Extract uncompressed size from first 4 bytes
        const view = new DataView(compressedArray.buffer, compressedArray.byteOffset);
        const uncompressedSize = view.getUint32(0, true); // little-endian
        
        // Decompress the data (skip first 4 bytes with size header)
        const compressed = compressedArray.slice(4);
        const decompressed = lz4.decompress(compressed, uncompressedSize);
        
        const decoder = new TextDecoder();
        const jsonStr = decoder.decode(decompressed);
        messages = JSON.parse(jsonStr);
      } catch (error: any) {
        console.error('[SaveCompressed] Failed to decompress messages:', error);
        console.error('[SaveCompressed] Error details:', {
          message: error.message,
          stack: error.stack,
          compressedSize: messagesBlob.size,
        });
        return json({ 
          error: 'Failed to decompress messages', 
          details: error.message 
        }, { status: 400 });
      }
    }

    // Handle snapshot upload to S3 if provided
    let snapshotS3Key: string | undefined;
    
    if (snapshotBlob) {
      try {
        // Initialize S3 client
        const s3Client = new S3StorageClient({
          accessKeyId: env.AWS_ACCESS_KEY_ID,
          secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
          region: env.AWS_REGION,
          bucket: env.S3_PROJECT_FILES_BUCKET, // Reuse project files bucket
        });

        // Generate S3 key for snapshot (compressed binary)
        const timestamp = Date.now();
        snapshotS3Key = `snapshots/${user.id}/${chatId}/${timestamp}.lz4`;

        // Upload compressed snapshot directly to S3 (no decompression needed)
        const snapshotBuffer = Buffer.from(await snapshotBlob.arrayBuffer());
        
        await s3Client.put(snapshotS3Key, snapshotBuffer, {
          contentType: 'application/octet-stream',
          metadata: {
            chatId,
            userId: user.id,
            type: 'webcontainer-snapshot',
            compressed: 'lz4',
            uploadedAt: new Date().toISOString(),
          },
        });
      } catch (error: any) {
        console.error('[SaveCompressed] Failed to upload snapshot to S3:', error);
        console.error('[SaveCompressed] Snapshot error details:', error.message);
        // Non-fatal - continue without snapshot
        snapshotS3Key = undefined;
      }
    }

    // Save to database using upsert
    const chatService = new ChatService(supabase);

    // Check if chat exists to get existing metadata
    const existingChat = await chatService.getChatById(chatId, user.id);
    const existingMetadata = existingChat?.metadata || {};
    
    // Prepare data for upsert
    const chatData: any = {
      id: chatId,
      user_id: user.id,
      messages: messages || existingChat?.messages || [],
      title: title || existingChat?.title || null,
      metadata: existingMetadata,
    };
    
    // Update metadata if snapshot key is provided
    if (snapshotS3Key) {
      chatData.metadata = {
        ...existingMetadata,
        snapshotKey: snapshotS3Key,
        snapshotUpdatedAt: Date.now(),
      };
    }
    
    // Upsert: insert if doesn't exist, update if exists
    const { error: upsertError } = await supabase
      .from('chats')
      .upsert(chatData, { onConflict: 'id' });
    
    if (upsertError) {
      console.error('[SaveCompressed] Upsert error:', upsertError);
      throw new Error(upsertError.message);
    }

    // Return minimal response
    const responseHeaders = new Headers();
    for (const [key, value] of headers.entries()) {
      responseHeaders.set(key, value);
    }

    return json(
      {
        success: true,
        chatId,
        saved: {
          messages: !!messages,
          snapshot: !!snapshotS3Key,
        },
        snapshotKey: snapshotS3Key,
      },
      { headers: responseHeaders },
    );
  } catch (error: any) {
    console.error('[SaveCompressed] Error:', error);
    return json({ error: error.message || 'Failed to save chat' }, { status: 500 });
  }
}
