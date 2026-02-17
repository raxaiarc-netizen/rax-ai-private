/**
 * Subscription Service
 * Manages subscription lifecycle, credit granting, and payment tracking
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { CreditService } from '~/lib/db/CreditService';
import type { SubscriptionTier } from '~/types/whop';

export interface GrantSubscriptionParams {
  whop_payment_id: string;
  whop_membership_id: string;
  plan_id: string;
  amount_cents: number;
  subscription_period_start?: string;
  subscription_period_end?: string;
}

export class SubscriptionService {
  private supabase: SupabaseClient;
  private creditService: CreditService;

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
    this.creditService = new CreditService(supabase);
  }

  /**
   * Grant Pro subscription to a user
   * Updates subscription tier, grants credits, and records payment
   */
  async grantProSubscription(userId: string, paymentDetails: GrantSubscriptionParams): Promise<boolean> {
    try {
      console.log(`[SubscriptionService] Granting Pro subscription to user ${userId}`);

      // 1. Update subscription tier to pro
      // Note: user_profiles row should already exist (created by signup trigger)
      const { error: profileError } = await this.supabase
        .from('user_profiles')
        .update({ 
          subscription_tier: 'pro',
          updated_at: new Date().toISOString()
        })
        .eq('id', userId);

      if (profileError) {
        console.error('[SubscriptionService] Error updating subscription tier:', profileError);
        // If update failed because row doesn't exist, log warning but continue
        // (The signup trigger should have created it, but just in case...)
        console.warn('[SubscriptionService] User profile might not exist - this should not happen');
        throw new Error(`Failed to update subscription tier: ${profileError.message}`);
      }

      console.log(`[SubscriptionService] Updated subscription tier to pro for user ${userId}`);

      // 2. Grant 100 credits
      const creditsGranted = await this.creditService.addPurchasedCredits(userId, 100);

      if (!creditsGranted) {
        console.error('[SubscriptionService] Failed to grant credits');
        throw new Error('Failed to grant subscription credits');
      }

      console.log(`[SubscriptionService] Granted 100 credits to user ${userId}`);

      // 3. Record payment in subscription_payments table
      const { error: paymentError } = await this.supabase.from('subscription_payments').insert({
        user_id: userId,
        whop_payment_id: paymentDetails.whop_payment_id,
        whop_membership_id: paymentDetails.whop_membership_id,
        plan_id: paymentDetails.plan_id,
        amount_cents: paymentDetails.amount_cents,
        currency: 'USD',
        status: 'completed',
        credits_granted: 100,
        subscription_period_start: paymentDetails.subscription_period_start || new Date().toISOString(),
        subscription_period_end: paymentDetails.subscription_period_end || null,
        metadata: {},
      });

      if (paymentError) {
        console.error('[SubscriptionService] Error recording payment:', paymentError);
        // Don't throw - subscription is already granted
        // This is just for record-keeping
      } else {
        console.log(`[SubscriptionService] Recorded payment ${paymentDetails.whop_payment_id}`);
      }

      return true;
    } catch (error: any) {
      console.error('[SubscriptionService] Error granting subscription:', error);
      return false;
    }
  }

  /**
   * Revoke Pro subscription (downgrade to free)
   * Called when subscription is cancelled or payment fails
   */
  async revokeProSubscription(userId: string, reason?: string): Promise<boolean> {
    try {
      console.log(`[SubscriptionService] Revoking Pro subscription from user ${userId}. Reason: ${reason || 'N/A'}`);

      // Update subscription tier back to free
      const { error } = await this.supabase
        .from('user_profiles')
        .update({ subscription_tier: 'free' })
        .eq('id', userId);

      if (error) {
        console.error('[SubscriptionService] Error revoking subscription:', error);
        throw new Error(`Failed to revoke subscription: ${error.message}`);
      }

      console.log(`[SubscriptionService] Revoked subscription for user ${userId}`);

      // Note: We don't remove already-granted credits
      // Users keep the credits they paid for

      return true;
    } catch (error: any) {
      console.error('[SubscriptionService] Error revoking subscription:', error);
      return false;
    }
  }

  /**
   * Record a refunded payment
   * Updates payment record but doesn't revoke credits already used
   */
  async recordRefund(whop_payment_id: string): Promise<boolean> {
    try {
      console.log(`[SubscriptionService] Recording refund for payment ${whop_payment_id}`);

      const { error } = await this.supabase
        .from('subscription_payments')
        .update({
          status: 'refunded',
          updated_at: new Date().toISOString(),
        })
        .eq('whop_payment_id', whop_payment_id);

      if (error) {
        console.error('[SubscriptionService] Error recording refund:', error);
        return false;
      }

      console.log(`[SubscriptionService] Refund recorded for payment ${whop_payment_id}`);
      return true;
    } catch (error: any) {
      console.error('[SubscriptionService] Error recording refund:', error);
      return false;
    }
  }

  /**
   * Get subscription tier for a user
   */
  async getUserSubscriptionTier(userId: string): Promise<SubscriptionTier> {
    try {
      const { data, error } = await this.supabase
        .from('user_profiles')
        .select('subscription_tier')
        .eq('id', userId)
        .single();

      if (error || !data) {
        console.error('[SubscriptionService] Error fetching subscription tier:', error);
        return 'free';
      }

      return (data.subscription_tier || 'free') as SubscriptionTier;
    } catch (error) {
      console.error('[SubscriptionService] Error fetching subscription tier:', error);
      return 'free';
    }
  }

  /**
   * Get payment history for a user
   */
  async getPaymentHistory(userId: string, limit: number = 10): Promise<any[]> {
    try {
      const { data, error } = await this.supabase
        .from('subscription_payments')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) {
        console.error('[SubscriptionService] Error fetching payment history:', error);
        return [];
      }

      return data || [];
    } catch (error) {
      console.error('[SubscriptionService] Error fetching payment history:', error);
      return [];
    }
  }

  /**
   * Check if a payment has already been processed (idempotency check)
   */
  async isPaymentProcessed(whop_payment_id: string): Promise<boolean> {
    try {
      const { data, error } = await this.supabase
        .from('subscription_payments')
        .select('id')
        .eq('whop_payment_id', whop_payment_id)
        .single();

      if (error && error.code !== 'PGRST116') {
        // PGRST116 is "not found" error, which is expected
        console.error('[SubscriptionService] Error checking payment:', error);
        return false;
      }

      return !!data;
    } catch (error) {
      console.error('[SubscriptionService] Error checking payment:', error);
      return false;
    }
  }
}
