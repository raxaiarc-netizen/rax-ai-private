-- Optimize credit operations with atomic functions
-- This reduces multiple round trips to a single database call

-- Function to check and deduct credits atomically
CREATE OR REPLACE FUNCTION check_and_deduct_credits(
  p_user_id UUID,
  p_amount INTEGER,
  p_action_type TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB AS $$
DECLARE
  v_balance RECORD;
  v_daily_deduction INTEGER;
  v_purchased_deduction INTEGER;
  v_new_daily INTEGER;
  v_new_purchased INTEGER;
  v_now TIMESTAMP WITH TIME ZONE;
BEGIN
  v_now := NOW();
  
  -- Get and lock the credit balance row
  SELECT * INTO v_balance
  FROM credits
  WHERE user_id = p_user_id
  FOR UPDATE;
  
  -- If no balance exists, return error
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'NO_BALANCE',
      'message', 'Credit balance not found'
    );
  END IF;
  
  -- Check if user has enough credits
  IF (v_balance.daily_credits + v_balance.purchased_credits) < p_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INSUFFICIENT_CREDITS',
      'message', 'Insufficient credits',
      'available', v_balance.daily_credits + v_balance.purchased_credits,
      'required', p_amount
    );
  END IF;
  
  -- Calculate deductions (daily first, then purchased)
  v_daily_deduction := LEAST(v_balance.daily_credits, p_amount);
  v_purchased_deduction := p_amount - v_daily_deduction;
  v_new_daily := v_balance.daily_credits - v_daily_deduction;
  v_new_purchased := v_balance.purchased_credits - v_purchased_deduction;
  
  -- Update credits
  UPDATE credits
  SET 
    daily_credits = v_new_daily,
    purchased_credits = v_new_purchased,
    updated_at = v_now
  WHERE user_id = p_user_id;
  
  -- Log daily usage if any
  IF v_daily_deduction > 0 THEN
    INSERT INTO credit_usage (user_id, credits_deducted, credit_type, action_type, metadata)
    VALUES (p_user_id, v_daily_deduction, 'daily', p_action_type, p_metadata);
  END IF;
  
  -- Log purchased usage if any
  IF v_purchased_deduction > 0 THEN
    INSERT INTO credit_usage (user_id, credits_deducted, credit_type, action_type, metadata)
    VALUES (p_user_id, v_purchased_deduction, 'purchased', p_action_type, p_metadata);
  END IF;
  
  -- Return success
  RETURN jsonb_build_object(
    'success', true,
    'daily_deducted', v_daily_deduction,
    'purchased_deducted', v_purchased_deduction,
    'remaining_daily', v_new_daily,
    'remaining_purchased', v_new_purchased,
    'total_remaining', v_new_daily + v_new_purchased
  );
END;
$$ LANGUAGE plpgsql;

-- Function to get credit balance with auth check in one call
CREATE OR REPLACE FUNCTION get_user_credits_with_auth(
  p_user_id UUID
)
RETURNS JSONB AS $$
DECLARE
  v_balance RECORD;
  v_now TIMESTAMP WITH TIME ZONE;
  v_reset_at TIMESTAMP WITH TIME ZONE;
BEGIN
  v_now := NOW();
  
  -- Get credit balance
  SELECT * INTO v_balance
  FROM credits
  WHERE user_id = p_user_id;
  
  -- If no balance exists, return empty
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'exists', false,
      'message', 'No credit balance found'
    );
  END IF;
  
  -- Check if daily credits need reset
  v_reset_at := v_balance.daily_reset_at::timestamp with time zone;
  
  RETURN jsonb_build_object(
    'exists', true,
    'daily_credits', v_balance.daily_credits,
    'purchased_credits', v_balance.purchased_credits,
    'total_credits', v_balance.daily_credits + v_balance.purchased_credits,
    'needs_reset', v_now >= v_reset_at,
    'daily_reset_at', v_balance.daily_reset_at,
    'period_start_total', v_balance.period_start_total
  );
END;
$$ LANGUAGE plpgsql;

-- Add index for faster credit lookups
CREATE INDEX IF NOT EXISTS idx_credits_user_id ON credits(user_id);
CREATE INDEX IF NOT EXISTS idx_credit_usage_user_id_created ON credit_usage(user_id, created_at DESC);

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION check_and_deduct_credits TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_credits_with_auth TO authenticated;
