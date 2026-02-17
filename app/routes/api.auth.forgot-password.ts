/**
 * Password reset request endpoint
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { resetPasswordForEmail } from '~/lib/supabase/auth';
import { isValidEmail, sanitizeString, sanitizeErrorMessage } from '~/lib/utils/validation';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await request.json();
    const email = sanitizeString(body.email);

    if (!email) {
      return json({ error: 'Email is required' }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return json({ error: 'Invalid email format' }, { status: 400 });
    }

    const env = context.cloudflare.env as any;
    const { supabase } = createSupabaseServerClient(request, env);

    await resetPasswordForEmail(supabase, email, `${new URL(request.url).origin}/reset-password`);

    // Always return success to prevent email enumeration attacks
    return json({
      success: true,
      message: 'If an account exists with this email, you will receive a password reset link',
    });
  } catch (error: any) {
    // Log error server-side only (not exposed to client)
    console.error('[Auth:ForgotPassword] Error:', {
      message: error.message,
      timestamp: new Date().toISOString(),
    });

    // Always return success to prevent email enumeration attacks
    return json({
      success: true,
      message: 'If an account exists with this email, you will receive a password reset link',
    });
  }
}

