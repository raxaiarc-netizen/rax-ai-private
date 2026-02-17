/**
 * Get a specific chat
 */
import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ChatService } from '~/lib/db/ChatService';

export async function loader({ request, context, params }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { id } = params;
    if (!id) {
      return json({ error: 'Chat ID is required' }, { status: 400 });
    }

    const chatService = new ChatService(supabase);
    const chat = await chatService.getChatById(id, user.id);

    if (!chat) {
      return json(
        { error: 'Chat not found' },
        { status: 404, headers: Object.fromEntries(headers) },
      );
    }

    return json(
      {
        chat,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Get chat error:', error);
    return json({ error: error.message || 'Failed to get chat' }, { status: 500 });
  }
}
