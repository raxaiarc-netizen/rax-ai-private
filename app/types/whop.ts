/**
 * TypeScript types for Whop payment integration
 */

export interface WhopConfig {
  apiKey: string;
  webhookSecret: string;
}

export interface WhopCheckoutSession {
  checkout_url: string;
  plan_id: string;
}

export interface WhopWebhookEvent {
  type: string; // e.g., "payment.succeeded"
  api_version: string;
  timestamp: string;
  company_id: string;
  data: {
    id: string; // Payment ID
    user: {
      id: string; // Whop user ID
      email: string;
      username: string;
      name: string | null;
    };
    member: {
      id: string;
      phone: string | null;
    };
    membership: {
      id: string;
      status: string;
    };
    plan: {
      id: string;
    };
    product: {
      id: string;
      title: string;
      route: string;
    };
    company: {
      id: string;
      title: string;
      route: string;
    };
    total: string; // Amount as string, e.g., "19.99"
    subtotal: string;
    usd_total: string;
    currency: string;
    status: string; // e.g., "paid"
    substatus: string; // e.g., "succeeded"
    payment_method_type: string;
    billing_reason: string;
    metadata: Record<string, any>;
    created_at: string;
    paid_at: string | null;
  };
}

export interface WhopMembership {
  id: string;
  user_id: string;
  plan_id: string;
  status: 'active' | 'cancelled' | 'past_due' | 'trialing';
  valid: boolean;
  cancel_at_period_end: boolean;
  created_at: string;
  expires_at: string | null;
  renewal_period_start: string;
  renewal_period_end: string;
}

export interface SubscriptionPayment {
  id: string;
  user_id: string;
  whop_payment_id: string;
  whop_membership_id: string | null;
  plan_id: string;
  amount_cents: number;
  currency: string;
  status: 'completed' | 'refunded' | 'failed' | 'pending';
  credits_granted: number;
  subscription_period_start: string | null;
  subscription_period_end: string | null;
  metadata: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export type SubscriptionTier = 'free' | 'pro' | 'enterprise';
