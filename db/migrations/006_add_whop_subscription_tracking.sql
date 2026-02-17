-- ============================================
-- Whop Subscription Tracking Migration
-- Adds subscription tier and payment tracking for Whop integration
-- ============================================

-- Add subscription_tier to user_profiles
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'subscription_tier'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN subscription_tier TEXT DEFAULT 'free';
  END IF;
END $$;

-- Create subscription_payments table for Whop transactions
CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  whop_payment_id TEXT UNIQUE NOT NULL,
  whop_membership_id TEXT,
  plan_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT DEFAULT 'USD',
  status TEXT NOT NULL,
  credits_granted INTEGER DEFAULT 0,
  subscription_period_start TIMESTAMPTZ,
  subscription_period_end TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_subscription_payments_user_id ON public.subscription_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_whop_payment_id ON public.subscription_payments(whop_payment_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_status ON public.subscription_payments(status);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_created_at ON public.subscription_payments(created_at DESC);

-- Enable RLS
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;

-- RLS policy: Users can view their own payments
DROP POLICY IF EXISTS "Users can view own payments" ON public.subscription_payments;
CREATE POLICY "Users can view own payments"
  ON public.subscription_payments
  FOR SELECT
  USING (auth.uid() = user_id);

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_subscription_payments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to automatically update updated_at
DROP TRIGGER IF EXISTS subscription_payments_updated_at ON public.subscription_payments;
CREATE TRIGGER subscription_payments_updated_at
  BEFORE UPDATE ON public.subscription_payments
  FOR EACH ROW
  EXECUTE FUNCTION update_subscription_payments_updated_at();

-- Grant permissions
GRANT SELECT ON public.subscription_payments TO authenticated;
GRANT SELECT ON public.subscription_payments TO anon;

-- Comment on table and columns for documentation
COMMENT ON TABLE public.subscription_payments IS 'Tracks all subscription payments processed through Whop';
COMMENT ON COLUMN public.subscription_payments.whop_payment_id IS 'Unique payment ID from Whop webhook';
COMMENT ON COLUMN public.subscription_payments.whop_membership_id IS 'Membership ID from Whop for subscription tracking';
COMMENT ON COLUMN public.subscription_payments.plan_id IS 'Whop plan ID that was purchased';
COMMENT ON COLUMN public.subscription_payments.status IS 'Payment status: completed, refunded, failed';
COMMENT ON COLUMN public.subscription_payments.credits_granted IS 'Number of credits granted with this payment';
