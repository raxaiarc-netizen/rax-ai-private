/**
 * Log credit usage
 */
import { type ActionFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { CreditService } from '~/lib/db/CreditService';

export async function action({ request, context }: ActionFunctionArgs) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const { credits, actionType, metadata } = await request.json();

    if (!credits || !actionType) {
      return json({ error: 'Credits and actionType are required' }, { status: 400 });
    }

    const creditService = new CreditService(supabase);

    const success = await creditService.deductCredits(user.id, credits, actionType, metadata);

    if (!success) {
      return json(
        { error: 'Insufficient credits or failed to deduct' },
        { status: 402, headers: Object.fromEntries(headers) },
      );
    }

    // Get updated balance
    const balance = await creditService.getCreditBalance(user.id);

    return json(
      {
        success: true,
        balance: balance
          ? {
              daily: balance.daily_credits,
              purchased: balance.purchased_credits,
              total: balance.daily_credits + balance.purchased_credits,
            }
          : null,
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Credit usage error:', error);
    return json({ error: error.message || 'Failed to log credit usage' }, { status: 500 });
  }
}
