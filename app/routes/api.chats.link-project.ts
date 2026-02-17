/**
 * Link a project to a chat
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
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { chatId, projectId } = await request.json();

    if (!chatId || !projectId) {
      return json({ error: 'chatId and projectId are required' }, { status: 400 });
    }

    const chatService = new ChatService(supabase);
    const success = await chatService.linkProjectToChat(chatId, projectId, user.id);

    if (!success) {
      return json(
        { error: 'Failed to link project to chat' },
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
    console.error('Link project to chat error:', error);
    return json({ error: error.message || 'Failed to link project' }, { status: 500 });
  }
}


