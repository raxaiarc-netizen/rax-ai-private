/**
 * List user chats
 */
import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { ChatService } from '~/lib/db/ChatService';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const url = new URL(request.url);
    const limit = parseInt(url.searchParams.get('limit') || '100');
    const offset = parseInt(url.searchParams.get('offset') || '0');

    const chatService = new ChatService(supabase);
    const { chats, totalCount } = await chatService.listChats(user.id, limit, offset);

    // Batch fetch deployment information (faster than individual fetches)
    const kv = env.DEPLOYMENT_KV;
    let chatsWithDeployment = chats;
    
    if (kv && chats.length > 0) {
      try {
        // Batch fetch all deployment URLs at once
        const deploymentKeys = chats.map(chat => `deployment:${chat.id}`);
        const deploymentPromises = deploymentKeys.map(key => 
          kv.get(key, 'json').catch(() => null)
        );
        const deployments = await Promise.all(deploymentPromises);
        
        // Map deployments to chats
        chatsWithDeployment = chats.map((chat, index) => {
          const deployment: any = deployments[index];
          return {
            ...chat,
            deployment_url: deployment?.url || null,
          };
        });
      } catch (error) {
        console.error('Failed to batch fetch deployments:', error);
        // Fallback: return chats without deployment info
        chatsWithDeployment = chats.map(chat => ({
          ...chat,
          deployment_url: null,
        }));
      }
    } else {
      chatsWithDeployment = chats.map(chat => ({
        ...chat,
        deployment_url: null,
      }));
    }

    return json(
      {
        chats: chatsWithDeployment,
        totalCount,
      },
      { 
        headers: {
          ...Object.fromEntries(headers),
          // Add cache control for better performance
          'Cache-Control': 'private, max-age=10, stale-while-revalidate=30',
        }
      },
    );
  } catch (error: any) {
    console.error('List chats error:', error);
    return json(
      {
        chats: [],
        totalCount: 0,
        error: error.message || 'Failed to list chats',
      },
      { status: 500 },
    );
  }
}
