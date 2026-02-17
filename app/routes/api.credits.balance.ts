/**
 * Get credit balance
 */
import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { CreditService } from '~/lib/db/CreditService';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const { user } = await requireAuth(supabase);

    const creditService = new CreditService(supabase);

    // Check and reset daily credits if needed
    await creditService.checkAndResetDailyCredits(user.id);

    // Get balance
    const balance = await creditService.getCreditBalance(user.id);

    if (!balance) {
      return json(
        {
          balance: { daily: 0, purchased: 0, total: 0 },
          error: 'Credit balance not found',
        },
        { status: 404, headers: Object.fromEntries(headers) },
      );
    }

    return json(
      {
        balance: {
          daily: balance.daily_credits,
          purchased: balance.purchased_credits,
          total: balance.daily_credits + balance.purchased_credits,
          periodStartTotal: balance.period_start_total || (balance.daily_credits + balance.purchased_credits),
          resetAt: balance.daily_reset_at,
        },
      },
      { headers: Object.fromEntries(headers) },
    );
  } catch (error: any) {
    console.error('Get credit balance error:', error);
    return json({ error: error.message || 'Failed to get credit balance' }, { status: 500 });
  }
}
