/**
 * Delete a chat
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ChatService } from '~/lib/db/ChatService';

export async function action({ request, context, params }: ActionFunctionArgs) {
  if (request.method !== 'DELETE') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { id } = params;
    if (!id) {
      return json({ error: 'Chat ID is required' }, { status: 400 });
    }

    const chatService = new ChatService(supabase);
    const success = await chatService.deleteChat(id, user.id);

    if (!success) {
      return json(
        { error: 'Failed to delete chat' },
        { status: 500, headers: Object.fromEntries(headers) },
      );
    }

    return json(
      {
      success: true,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Delete chat error:', error);
    return json({ error: error.message || 'Failed to delete chat' }, { status: 500 });
  }
}
