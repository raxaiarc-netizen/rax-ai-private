/**
 * User registration endpoint (email/password)
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { signUpWithEmail, convertSupabaseUser } from '~/lib/supabase/auth';
import {
  isValidEmail,
  isValidPassword,
  isValidName,
  sanitizeString,
  sanitizeErrorMessage,
} from '~/lib/utils/validation';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const body = await request.json();
    const email = sanitizeString(body.email);
    const password = body.password;
    const rawName = body.name;

    // Validate email
    if (!email) {
      return json({ error: 'Email is required' }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return json({ error: 'Invalid email format' }, { status: 400 });
    }

    // Validate password
    if (!password) {
      return json({ error: 'Password is required' }, { status: 400 });
    }

    const passwordValidation = isValidPassword(password);
    if (!passwordValidation.valid) {
      return json({ error: passwordValidation.error || 'Invalid password' }, { status: 400 });
    }

    // Validate and sanitize name (optional field)
    let name = undefined;
    if (rawName) {
      const nameValidation = isValidName(rawName);
      if (!nameValidation.valid) {
        return json({ error: nameValidation.error || 'Invalid name' }, { status: 400 });
      }
      name = nameValidation.sanitized;
    }

    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user, session } = await signUpWithEmail(supabase, email, password, {
      name,
      redirectTo: `${new URL(request.url).origin}/api/auth/callback`,
    });

    if (!user) {
      return json(
        {
          error: 'Failed to create account',
        },
        { status: 500, headers },
      );
    }

    return json(
      {
        success: true,
        user: convertSupabaseUser(user),
        session,
        message: session ? 'Account created successfully' : 'Please check your email to verify your account',
      },
      {
        status: 200,
        headers,
      },
    );
  } catch (error: any) {
    // Log error server-side only (not exposed to client)
    console.error('[Auth:Register] Error:', {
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

