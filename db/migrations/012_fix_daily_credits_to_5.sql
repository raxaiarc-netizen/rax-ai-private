-- ============================================
-- Fix Daily Credits from 100 to 5
-- Changes default daily credits to 5 (use it or lose it)
-- ============================================

-- Update all users who have 100 daily credits (the old default) to 5 credits
-- Only update if they have exactly 100 and no purchased credits
-- This ensures we don't accidentally reduce credits for users who purchased extra
UPDATE public.credits
SET 
  daily_credits = 5,
  period_start_total = 5 + purchased_credits,
  updated_at = NOW()
WHERE 
  daily_credits = 100 
  AND purchased_credits = 0;

-- For users with 100 daily credits AND purchased credits,
-- set daily to 5 but keep their purchased credits
UPDATE public.credits
SET 
  daily_credits = 5,
  period_start_total = 5 + purchased_credits,
  updated_at = NOW()
WHERE 
  daily_credits = 100 
  AND purchased_credits > 0;

-- Update any daily_credits above 5 to 5 (for users with free tier)
-- This handles edge cases where daily credits accumulated
-- Join with user_profiles to check subscription tier
UPDATE public.credits c
SET 
  daily_credits = 5,
  period_start_total = 5 + c.purchased_credits,
  updated_at = NOW()
FROM public.user_profiles p
WHERE 
  c.user_id = p.id
  AND p.subscription_tier = 'free' 
  AND c.daily_credits > 5;

-- Add a comment to the table for documentation
COMMENT ON COLUMN public.credits.daily_credits IS 'Daily credits that reset to 5 every 24 hours for free plan (use it or lose it)';

-- Log the changes
DO $$
DECLARE
  updated_count INTEGER;
BEGIN
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RAISE NOTICE 'Updated % user credit records from 100 to 5 daily credits', updated_count;
END $$;
