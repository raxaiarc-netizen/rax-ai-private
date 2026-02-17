/**
 * Credit Service - Supabase
 * Manages user credits (daily and purchased)
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface CreditBalance {
  id: string;
  user_id: string;
  daily_credits: number;
  purchased_credits: number;
  daily_reset_at: string;
  period_start_total: number;
  created_at: string;
  updated_at: string;
}

export interface CreditUsage {
  id: string;
  user_id: string;
  credits_deducted: number;
  credit_type: 'daily' | 'purchased';
  action_type: string;
  metadata: Record<string, any>;
  created_at: string;
}

export class CreditService {
  constructor(private supabase: SupabaseClient) {}

  /**
   * Get credit balance for user
   */
  async getCreditBalance(userId: string): Promise<CreditBalance | null> {
    const { data, error } = await this.supabase
      .from('credits')
      .select('*')
      .eq('user_id', userId)
      .single();

    if (error) {
      console.error('Error fetching credit balance:', error);
      return null;
    }

    return data;
  }

  /**
   * Check if user has sufficient credits
   */
  async hasCredits(userId: string, amount: number = 1): Promise<boolean> {
    const balance = await this.getCreditBalance(userId);
    if (!balance) return false;

    const total = balance.daily_credits + balance.purchased_credits;
    return total >= amount;
  }

  /**
   * Deduct credits from user balance (OPTIMIZED - single DB call)
   */
  async deductCredits(
    userId: string,
    amount: number,
    actionType: string,
    metadata?: Record<string, any>,
  ): Promise<boolean> {
    try {
      // Use optimized database function for atomic operation
      const { data, error } = await this.supabase.rpc('check_and_deduct_credits', {
        p_user_id: userId,
        p_amount: amount,
        p_action_type: actionType,
        p_metadata: metadata || {},
      });

      if (error) {
        console.error('[CreditService] Error calling check_and_deduct_credits:', error);
        
        // Fallback to old method if function doesn't exist
        return await this.deductCreditsLegacy(userId, amount, actionType, metadata);
      }

      const result = data as any;
      
      if (!result.success) {
        console.warn(`[CreditService] Credit deduction failed: ${result.error} - ${result.message}`);
        return false;
      }

      console.log(`[CreditService] Successfully deducted ${amount} credits. Remaining: ${result.total_remaining}`);
      return true;
    } catch (err) {
      console.error('[CreditService] Exception during credit deduction:', err);
      // Fallback to legacy method
      return await this.deductCreditsLegacy(userId, amount, actionType, metadata);
    }
  }

  /**
   * Legacy credit deduction (fallback)
   */
  private async deductCreditsLegacy(
    userId: string,
    amount: number,
    actionType: string,
    metadata?: Record<string, any>,
  ): Promise<boolean> {
    // Get current balance
    const balance = await this.getCreditBalance(userId);
    if (!balance) return false;

    const totalCredits = balance.daily_credits + balance.purchased_credits;
    if (totalCredits < amount) {
      return false; // Insufficient credits
    }

    // Deduct from daily first, then purchased
    let dailyDeduction = Math.min(balance.daily_credits, amount);
    let purchasedDeduction = amount - dailyDeduction;

    const newDailyCredits = balance.daily_credits - dailyDeduction;
    const newPurchasedCredits = balance.purchased_credits - purchasedDeduction;

    // Update credits
    const { error: updateError } = await this.supabase
      .from('credits')
      .update({
        daily_credits: newDailyCredits,
        purchased_credits: newPurchasedCredits,
      })
      .eq('user_id', userId);

    if (updateError) {
      console.error('Error deducting credits:', updateError);
      return false;
    }

    // Log usage
    if (dailyDeduction > 0) {
      await this.logUsage(userId, dailyDeduction, 'daily', actionType, metadata);
    }
    if (purchasedDeduction > 0) {
      await this.logUsage(userId, purchasedDeduction, 'purchased', actionType, metadata);
    }

    return true;
  }

  /**
   * Add purchased credits
   */
  async addPurchasedCredits(userId: string, amount: number): Promise<boolean> {
    const { error } = await this.supabase.rpc('add_purchased_credits', {
      p_user_id: userId,
      p_amount: amount,
    });

    if (error) {
      // Fallback to manual update if function doesn't exist
      console.log('[CreditService] RPC function not available, using manual upsert');
      
      // Get current balance or set defaults
      const balance = await this.getCreditBalance(userId);
      const currentPurchased = balance?.purchased_credits || 0;
      const currentDaily = balance?.daily_credits || 5;  // Default 5 daily credits
      const currentPeriodStart = balance?.period_start_total || (currentDaily + currentPurchased);
      const now = new Date();
      const resetAt = balance?.daily_reset_at || new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

      const newPurchased = currentPurchased + amount;
      const newTotal = currentDaily + newPurchased;

      // UPSERT to create row if it doesn't exist
      const { error: upsertError } = await this.supabase
        .from('credits')
        .upsert(
          {
            user_id: userId,
            daily_credits: currentDaily,
            purchased_credits: newPurchased,
            period_start_total: newTotal, // Update period total when purchasing
            daily_reset_at: resetAt,
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: 'user_id',
            ignoreDuplicates: false,
          }
        );

      if (upsertError) {
        console.error('[CreditService] Error adding purchased credits:', upsertError);
        return false;
      }

      console.log(`[CreditService] Added ${amount} purchased credits to user ${userId}`);
    }

    return true;
  }

  /**
   * Check and reset daily credits if needed
   */
  async checkAndResetDailyCredits(userId: string): Promise<void> {
    const balance = await this.getCreditBalance(userId);
    if (!balance) return;

    const now = new Date();
    const resetAt = new Date(balance.daily_reset_at);

    if (now >= resetAt) {
      const newDailyCredits = 5; // Default daily allowance (resets daily - use it or lose it)
      const newTotal = newDailyCredits + balance.purchased_credits;
      
      // Reset daily credits and update period start total
      await this.supabase
        .from('credits')
        .update({
          daily_credits: newDailyCredits,
          daily_reset_at: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
          period_start_total: newTotal, // Track the new period's starting total
        })
        .eq('user_id', userId);
    }
  }

  /**
   * Log credit usage
   */
  private async logUsage(
    userId: string,
    creditsDeducted: number,
    creditType: 'daily' | 'purchased',
    actionType: string,
    metadata?: Record<string, any>,
  ): Promise<void> {
    await this.supabase.from('credit_usage').insert({
      user_id: userId,
      credits_deducted: creditsDeducted,
      credit_type: creditType,
      action_type: actionType,
      metadata: metadata || {},
    });
  }

  /**
   * Get credit usage history
   */
  async getUsageHistory(
    userId: string,
    limit: number = 50,
    offset: number = 0,
  ): Promise<CreditUsage[]> {
    const { data, error } = await this.supabase
      .from('credit_usage')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error('Error fetching usage history:', error);
      return [];
    }

    return data || [];
  }
}

