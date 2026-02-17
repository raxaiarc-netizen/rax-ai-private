/**
 * API endpoint to fetch payment history for the authenticated user
 */
import { type LoaderFunctionArgs, json } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { requireAuth } from '~/lib/supabase/auth';
import { SubscriptionService } from '~/lib/payments/SubscriptionService';

export async function loader({ request, context }: LoaderFunctionArgs) {
  try {
    const env = context.cloudflare.env as any;
    const { supabase, headers } = createSupabaseServerClient(request, env);

    // Require authentication
    const { user } = await requireAuth(supabase);

    // Get query parameters
    const url = new URL(request.url);
    const limit = parseInt(url.searchParams.get('limit') || '10', 10);

    // Fetch payment history
    const subscriptionService = new SubscriptionService(supabase);
    const payments = await subscriptionService.getPaymentHistory(user.id, limit);

    return json(
      {
        payments,
        count: payments.length,
      },
      {
        headers: Object.fromEntries(headers),
      }
    );
  } catch (error: any) {
    console.error('[PaymentHistory] Error fetching payment history:', error);
    return json(
      {
        error: error.message || 'Failed to fetch payment history',
      },
      { status: 500 }
    );
  }
}
