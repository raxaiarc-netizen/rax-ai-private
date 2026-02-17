/**
 * Password reset confirmation endpoint
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { updatePassword } from '~/lib/supabase/auth';
import { isValidPassword, sanitizeErrorMessage } from '~/lib/utils/validation';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const { password } = await request.json();

    if (!password) {
      return json({ error: 'Password is required' }, { status: 400 });
    }

    // Validate password
    const passwordValidation = isValidPassword(password);
    if (!passwordValidation.valid) {
      return json({ error: passwordValidation.error || 'Invalid password' }, { status: 400 });
    }

    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    await updatePassword(supabase, password);

    return json(
      {
        success: true,
        message: 'Password updated successfully',
      },
      {
        status: 200,
        headers,
      },
    );
  } catch (error: any) {
    // Log error server-side only (not exposed to client)
    console.error('[Auth:ResetPassword] Error:', {
      message: error.message,
      timestamp: new Date().toISOString(),
    });

    return json(
      {
        error: sanitizeErrorMessage(error),
      },
      { status: 400 },
    );
  }
}

