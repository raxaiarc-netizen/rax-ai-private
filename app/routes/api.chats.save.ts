/**
 * Save chat
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ChatService } from '~/lib/db/ChatService';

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
          error: 'Chat persistence is not configured. Please set SUPABASE_URL and SUPABASE_ANON_KEY environment variables.',
          hint: 'Your chat is saved locally in your browser, but cloud sync is unavailable.'
        },
        { status: 503 }
      );
    }

    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    // Parse request body with size limit check
    let body;
    try {
      const text = await request.text();
      // Check if payload is too large (> 10MB)
      if (text.length > 10 * 1024 * 1024) {
        console.warn('Chat save payload too large:', text.length);
        return json({ 
          error: 'Chat data is too large. Please consider starting a new chat.',
          code: 'PAYLOAD_TOO_LARGE'
        }, { status: 413 });
      }
      body = JSON.parse(text);
    } catch (error: any) {
      console.error('Failed to parse request body:', error);
      return json({ error: 'Invalid request body' }, { status: 400 });
    }

    // Accept both 'id' and 'chatId' for compatibility
    const { id, chatId, messages, title, metadata, projectId } = body;
    const finalChatId = id || chatId;

    if (!messages || !Array.isArray(messages)) {
      return json({ error: 'Messages array is required' }, { status: 400 });
    }

    const chatService = new ChatService(supabase);
    const chat = await chatService.saveChat(user.id, messages, finalChatId, title, metadata, projectId);

    // Return minimal response to avoid payload size issues
    const responseHeaders = new Headers();
    for (const [key, value] of headers.entries()) {
      responseHeaders.set(key, value);
    }

    return json(
      {
        success: true,
        chatId: chat.id,
        // Only return essential metadata, not the full messages array
        title: chat.title,
        updated_at: chat.updated_at,
      },
      { headers: responseHeaders },
    );
  } catch (error: any) {
    console.error('Save chat error:', error);
    return json({ error: error.message || 'Failed to save chat' }, { status: 500 });
  }
}
