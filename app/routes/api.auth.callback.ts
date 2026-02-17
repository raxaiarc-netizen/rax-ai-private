/**
 * Supabase OAuth Callback Handler
 * Handles the OAuth redirect from Supabase
 */
import { type LoaderFunctionArgs, redirect } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function loader({ request, context }: LoaderFunctionArgs) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const next = requestUrl.searchParams.get('next') || '/';

  if (code) {
    try {
      const env = context.cloudflare.env as any;
      const { supabase, headers } = createSupabaseServerClient(request, env);

      const { error } = await supabase.auth.exchangeCodeForSession(code);

      if (!error) {
        return redirect(next, {
          headers,
        });
      }

      // Log error server-side only
      console.error('[Auth:Callback] Error exchanging code:', {
        message: error.message,
        timestamp: new Date().toISOString(),
      });
    } catch (error: any) {
      console.error('[Auth:Callback] Exception:', {
        message: error.message,
        timestamp: new Date().toISOString(),
      });
    }
  }

  // If there's an error or no code, redirect to login
  return redirect('/login?error=Authentication+failed');
}

