/**
 * OAuth initiation endpoint
 */
import { type LoaderFunctionArgs, redirect } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { signInWithOAuth } from '~/lib/supabase/auth';
import { isValidOAuthProvider, sanitizeErrorMessage } from '~/lib/utils/validation';

export async function loader({ params, request, context }: LoaderFunctionArgs) {
  const provider = params.provider || '';

  // Validate OAuth provider
  if (!isValidOAuthProvider(provider)) {
    return redirect('/login?error=Invalid+OAuth+provider');
  }

  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const result = await signInWithOAuth(
      supabase,
      provider,
      `${new URL(request.url).origin}/api/auth/callback`,
    );

    if (result.url) {
      return redirect(result.url, { headers });
    }

    return redirect('/login?error=Failed+to+initiate+OAuth', { headers });
  } catch (error: any) {
    // Log error server-side only (not exposed to client)
    console.error('[Auth:OAuth] Error:', {
      provider,
      message: error.message,
      timestamp: new Date().toISOString(),
    });

    const errorMessage = encodeURIComponent(sanitizeErrorMessage(error));
    return redirect(`/login?error=${errorMessage}`);
  }
}

