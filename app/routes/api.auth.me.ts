/**
 * Get current authenticated user
 * Returns user data with credit balance
 */
import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { getAuthenticatedUser } from '~/lib/supabase/auth';
import { CreditService } from '~/lib/db/CreditService';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    const authData = await getAuthenticatedUser(supabase);

    if (!authData) {
      return json({ error: 'Not authenticated' }, { status: 401, headers: Object.fromEntries(headers) });
    }

    // Get credit balance
    const creditService = new CreditService(supabase);
    await creditService.checkAndResetDailyCredits(authData.user.id);
    const balance = await creditService.getCreditBalance(authData.user.id);

    // Get subscription tier from user_profiles
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('subscription_tier')
      .eq('id', authData.user.id)
      .single();

    return json(
      {
        user: {
          ...authData.user,
          subscription_tier: profile?.subscription_tier || 'free',
          credits_daily: balance?.daily_credits || 0,
          credits_purchased: balance?.purchased_credits || 0,
          credits_total: (balance?.daily_credits || 0) + (balance?.purchased_credits || 0),
          period_start_total: balance?.period_start_total || ((balance?.daily_credits || 0) + (balance?.purchased_credits || 0)),
        },
        session: authData.session,
      },
      {
        headers: Object.fromEntries(headers),
      },
    );
  } catch (error: any) {
    // Log error server-side only (not exposed to client)
    console.error('[Auth:Me] Error:', {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    return json(
      {
        error: 'Failed to get user information',
      },
      { status: 500 },
    );
  }
}

