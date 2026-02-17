-- ============================================
-- Webhook Events Idempotency Table
-- Prevents duplicate webhook processing and race conditions
-- ============================================

-- Create webhook_events table for idempotency tracking
CREATE TABLE IF NOT EXISTS public.webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id TEXT UNIQUE NOT NULL,  -- From webhook-id header (Svix format)
  event_type TEXT NOT NULL,         -- payment.succeeded, payment.refunded, etc.
  whop_payment_id TEXT,             -- Payment ID from webhook payload (for reference)
  payload JSONB,                    -- Full webhook payload for debugging
  processed_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_webhook_events_webhook_id ON public.webhook_events(webhook_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_created_at ON public.webhook_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_event_type ON public.webhook_events(event_type);
CREATE INDEX IF NOT EXISTS idx_webhook_events_whop_payment_id ON public.webhook_events(whop_payment_id);

-- Enable RLS (only service role can access)
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

-- No user policies - this table is webhook-only (service role)
-- Explicitly deny all user access for security
CREATE POLICY "Deny all user access to webhook events"
  ON public.webhook_events
  FOR ALL
  USING (false);

-- Function to clean up old webhook events (older than 30 days)
CREATE OR REPLACE FUNCTION cleanup_old_webhook_events()
RETURNS void AS $$
BEGIN
  DELETE FROM public.webhook_events
  WHERE created_at < NOW() - INTERVAL '30 days';
  
  -- Log cleanup results
  RAISE NOTICE 'Cleaned up webhook events older than 30 days';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Comment on table for documentation
COMMENT ON TABLE public.webhook_events IS 'Tracks all webhook events for idempotency - prevents duplicate processing and race conditions';
COMMENT ON COLUMN public.webhook_events.webhook_id IS 'Unique webhook ID from Svix webhook-id header';
COMMENT ON COLUMN public.webhook_events.event_type IS 'Type of webhook event (payment.succeeded, etc.)';
COMMENT ON COLUMN public.webhook_events.whop_payment_id IS 'Payment ID extracted from webhook payload for reference';
COMMENT ON COLUMN public.webhook_events.payload IS 'Full webhook payload stored for debugging and audit purposes';
