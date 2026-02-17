/**
 * User login endpoint (email/password)
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { signInWithEmail, convertSupabaseUser } from '~/lib/supabase/auth';
import { isValidEmail, sanitizeString, sanitizeErrorMessage } from '~/lib/utils/validation';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await request.json();
    const email = sanitizeString(body.email);
    const password = body.password;

    // Validate inputs
    if (!email || !password) {
      return json({ error: 'Email and password are required' }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return json({ error: 'Invalid email format' }, { status: 400 });
    }

    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user, session } = await signInWithEmail(supabase, email, password);

    return json(
      {
        success: true,
        user: convertSupabaseUser(user),
        session,
      },
      {
        status: 200,
        headers,
      },
    );
  } catch (error: any) {
    // Log error server-side only (not exposed to client)
    console.error('[Auth:Login] Error:', {
      message: error.message,
      timestamp: new Date().toISOString(),
    });

    return json(
      {
        error: sanitizeErrorMessage(error),
      },
      { status: 401 },
    );
  }
}

