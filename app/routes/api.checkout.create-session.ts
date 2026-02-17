/**
 * Create Checkout Session
 * Creates a session linking the logged-in user to their checkout attempt
 * This ensures credits go to the RIGHT user, even if emails don't match on Whop
 */

import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { getAuthenticatedUser } from '~/lib/supabase/auth';
import { nanoid } from 'nanoid';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as any;
    const { plan_id } = await request.json();

    if (!plan_id) {
      return json({ error: 'Missing plan_id' }, { status: 400 });
    }

    // Get authenticated user
    const { supabase, headers } = createSupabaseServerClient(request, env);
    const authData = await getAuthenticatedUser(supabase);

    if (!authData) {
      return json({ error: 'Unauthorized' }, { status: 401, headers: Object.fromEntries(headers) });
    }

    const user = authData.user;

    // Generate unique session ID
    const sessionId = nanoid(32); // e.g., "ab3d5f7g9h1j3k5m7n9p1q3r5t7v9x1y"

    // Create checkout session in database
    const { error: insertError } = await supabase
      .from('checkout_sessions')
      .insert({
        session_id: sessionId,
        user_id: user.id,
        plan_id: plan_id,
        status: 'pending'
      });

    if (insertError) {
      console.error('[CreateSession] Error creating session:', insertError);
      return json({ error: 'Failed to create checkout session' }, { status: 500, headers: Object.fromEntries(headers) });
    }

    console.log(`[CreateSession] Created session ${sessionId} for user ${user.id} (${user.email})`);

    return json({
      success: true,
      session_id: sessionId,
      user_id: user.id
    }, {
      headers: Object.fromEntries(headers)
    });

  } catch (error: any) {
    console.error('[CreateSession] Error:', error);
    return json({ error: error.message || 'Internal server error' }, { status: 500 });
  }
}
