-- Add checkout_sessions table to track who initiated each checkout
-- This ensures credits go to the RIGHT user, even if emails don't match

CREATE TABLE IF NOT EXISTS public.checkout_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  plan_id TEXT NOT NULL,
  status TEXT DEFAULT 'pending', -- pending, completed, expired
  whop_payment_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '1 hour'),
  completed_at TIMESTAMPTZ
);

CREATE INDEX idx_checkout_sessions_session_id ON public.checkout_sessions(session_id);
CREATE INDEX idx_checkout_sessions_user_id ON public.checkout_sessions(user_id);
CREATE INDEX idx_checkout_sessions_status ON public.checkout_sessions(status);

-- RLS policies
ALTER TABLE public.checkout_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own checkout sessions"
  ON public.checkout_sessions
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own checkout sessions"
  ON public.checkout_sessions
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- SECURITY: Explicitly deny users from updating or deleting checkout sessions
-- Only webhook (via service role) should be able to update status
CREATE POLICY "Users cannot update checkout sessions"
  ON public.checkout_sessions
  FOR UPDATE
  USING (false);

CREATE POLICY "Users cannot delete checkout sessions"
  ON public.checkout_sessions
  FOR DELETE
  USING (false);

-- Function to clean up expired sessions (optional, for maintenance)
CREATE OR REPLACE FUNCTION cleanup_expired_checkout_sessions()
RETURNS void AS $$
BEGIN
  DELETE FROM public.checkout_sessions
  WHERE status = 'pending' AND expires_at < NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
