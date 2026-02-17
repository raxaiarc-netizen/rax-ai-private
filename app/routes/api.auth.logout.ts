/**
 * User logout endpoint
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { signOut } from '~/lib/supabase/auth';
import { sanitizeErrorMessage } from '~/lib/utils/validation';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    await signOut(supabase);

    return json(
      {
        success: true,
      },
      {
        status: 200,
        headers,
      },
    );
  } catch (error: any) {
    // Log error server-side only (not exposed to client)
    console.error('[Auth:Logout] Error:', {
      message: error.message,
      timestamp: new Date().toISOString(),
    });

    return json(
      {
        error: sanitizeErrorMessage(error),
      },
      { status: 500 },
    );
  }
}

