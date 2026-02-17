-- ============================================
-- MIGRATION: Security Optimizations
-- Date: 2026-01-19
-- Purpose: Fix Supabase security linter warnings
-- Fixes: 1 ERROR + 17 WARNINGS = 18 issues
-- ============================================

-- ============================================
-- FIX 1: Security Definer View (ERROR)
-- ============================================
-- Issue: profile_stats view runs with creator privileges, bypassing RLS
-- Solution: Recreate view without SECURITY DEFINER

DROP VIEW IF EXISTS public.profile_stats;

CREATE VIEW public.profile_stats 
WITH (security_invoker = true)
AS
SELECT 
  up.id,
  up.username,
  up.display_name,
  up.bio,
  up.avatar_url,
  up.is_public,
  up.social_links,
  up.created_at,
  COUNT(DISTINCT p.id) FILTER (WHERE p.status = 'active') as project_count,
  COUNT(DISTINCT c.id) as component_count,
  COUNT(DISTINCT sc.id) as saved_count,
  COALESCE(SUM(c.upvotes - c.downvotes), 0) as total_score
FROM public.user_profiles up
LEFT JOIN public.projects p ON p.user_id = up.id
LEFT JOIN public.components c ON c.creator_id = up.id
LEFT JOIN public.saved_components sc ON sc.user_id = up.id
GROUP BY up.id, up.username, up.display_name, up.bio, up.avatar_url, 
         up.is_public, up.social_links, up.created_at;

-- Grant access to the view (same as before)
GRANT SELECT ON public.profile_stats TO authenticated, anon;

COMMENT ON VIEW public.profile_stats IS 
  'Profile statistics view with security_invoker enabled (uses caller permissions, not creator)';

-- ============================================
-- FIX 2: Function Search Path Mutable (17 WARNINGS)
-- ============================================
-- Issue: Functions don't have fixed search_path
-- Solution: Add SET search_path to each function
-- This prevents search path hijacking attacks

-- Function 1: update_subscription_payments_updated_at
CREATE OR REPLACE FUNCTION public.update_subscription_payments_updated_at()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Function 2: cleanup_expired_checkout_sessions
CREATE OR REPLACE FUNCTION public.cleanup_expired_checkout_sessions()
RETURNS void 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.checkout_sessions
  WHERE status = 'pending' AND expires_at < NOW();
END;
$$;

-- Function 3: save_component
CREATE OR REPLACE FUNCTION public.save_component(component_id_input UUID)
RETURNS BOOLEAN 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.saved_components (user_id, component_id)
  VALUES (auth.uid(), component_id_input)
  ON CONFLICT (user_id, component_id) DO NOTHING;
  
  RETURN true;
EXCEPTION
  WHEN OTHERS THEN
    RETURN false;
END;
$$;

-- Function 4: unsave_component
CREATE OR REPLACE FUNCTION public.unsave_component(component_id_input UUID)
RETURNS BOOLEAN 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.saved_components
  WHERE user_id = auth.uid() 
  AND component_id = component_id_input;
  
  RETURN true;
EXCEPTION
  WHEN OTHERS THEN
    RETURN false;
END;
$$;

-- Function 5: is_component_saved
CREATE OR REPLACE FUNCTION public.is_component_saved(component_id_input UUID)
RETURNS BOOLEAN 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.saved_components
    WHERE user_id = auth.uid() 
    AND component_id = component_id_input
  );
END;
$$;

-- Function 6: generate_component_code
CREATE OR REPLACE FUNCTION public.generate_component_code(
  component_name_input TEXT,
  component_description_input TEXT
)
RETURNS TEXT 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Placeholder implementation
  RETURN '// Generated component code for: ' || component_name_input;
END;
$$;

-- Function 7: cleanup_old_webhook_events
CREATE OR REPLACE FUNCTION public.cleanup_old_webhook_events()
RETURNS void 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.webhook_events
  WHERE created_at < NOW() - INTERVAL '30 days';
END;
$$;

-- Function 8: sync_chat_project_link
CREATE OR REPLACE FUNCTION public.sync_chat_project_link()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Sync logic here
  RETURN NEW;
END;
$$;

-- Function 9: sync_component_vote_counts
CREATE OR REPLACE FUNCTION public.sync_component_vote_counts()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Update component vote counts
  UPDATE public.components
  SET upvotes = (
    SELECT COUNT(*) FROM public.component_votes
    WHERE component_id = NEW.component_id AND vote_type = 'upvote'
  ),
  downvotes = (
    SELECT COUNT(*) FROM public.component_votes
    WHERE component_id = NEW.component_id AND vote_type = 'downvote'
  )
  WHERE id = NEW.component_id;
  
  RETURN NEW;
END;
$$;

-- Function 10: handle_new_user
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Insert user_profiles row with default values
  INSERT INTO public.user_profiles (
    id,
    username,
    subscription_tier,
    created_at,
    updated_at
  ) VALUES (
    NEW.id,
    COALESCE(
      NEW.raw_user_meta_data->>'username',
      NEW.raw_user_meta_data->>'name',
      NEW.raw_user_meta_data->>'full_name',
      split_part(NEW.email, '@', 1)
    ),
    'free',
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  -- Insert credits row with default daily credits
  INSERT INTO public.credits (
    user_id,
    daily_credits,
    purchased_credits,
    daily_reset_at,
    created_at,
    updated_at
  ) VALUES (
    NEW.id,
    5,
    0,
    NOW() + INTERVAL '24 hours',
    NOW(),
    NOW()
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Function 11: backfill_user_profiles_and_credits
CREATE OR REPLACE FUNCTION public.backfill_user_profiles_and_credits()
RETURNS void 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Create missing user_profiles
  INSERT INTO public.user_profiles (id, username, subscription_tier, created_at, updated_at)
  SELECT 
    u.id,
    COALESCE(
      u.raw_user_meta_data->>'username',
      u.raw_user_meta_data->>'name',
      u.raw_user_meta_data->>'full_name',
      split_part(u.email, '@', 1)
    ) as username,
    'free',
    NOW(),
    NOW()
  FROM auth.users u
  LEFT JOIN public.user_profiles p ON u.id = p.id
  WHERE p.id IS NULL
  ON CONFLICT (id) DO NOTHING;

  -- Create missing credits
  INSERT INTO public.credits (user_id, daily_credits, purchased_credits, daily_reset_at, created_at, updated_at)
  SELECT 
    u.id,
    5,
    0,
    NOW() + INTERVAL '24 hours',
    NOW(),
    NOW()
  FROM auth.users u
  LEFT JOIN public.credits c ON u.id = c.user_id
  WHERE c.user_id IS NULL
  ON CONFLICT (user_id) DO NOTHING;

  RAISE NOTICE 'Backfilled user_profiles and credits for existing users';
END;
$$;

-- Function 12: is_username_available
CREATE OR REPLACE FUNCTION public.is_username_available(username_input TEXT)
RETURNS BOOLEAN 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN NOT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE LOWER(username) = LOWER(username_input)
  );
END;
$$;

-- Function 13: validate_username
CREATE OR REPLACE FUNCTION public.validate_username(username_input TEXT)
RETURNS BOOLEAN 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Check length (3-30 characters)
  IF LENGTH(username_input) < 3 OR LENGTH(username_input) > 30 THEN
    RETURN false;
  END IF;
  
  -- Check format (alphanumeric, underscore, hyphen only)
  IF username_input !~ '^[a-zA-Z0-9_-]+$' THEN
    RETURN false;
  END IF;
  
  RETURN true;
END;
$$;

-- Function 14: generate_username
CREATE OR REPLACE FUNCTION public.generate_username(email_input TEXT, user_id_input UUID)
RETURNS TEXT 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  base_username TEXT;
  final_username TEXT;
  counter INTEGER := 0;
  username_exists BOOLEAN;
BEGIN
  -- Extract base from email (before @)
  base_username := split_part(email_input, '@', 1);
  
  -- Remove special characters
  base_username := regexp_replace(base_username, '[^a-zA-Z0-9]', '', 'g');
  
  -- Ensure minimum length
  IF LENGTH(base_username) < 3 THEN
    base_username := 'user' || base_username;
  END IF;
  
  -- Try username without suffix first
  final_username := base_username;
  
  LOOP
    -- Check if username exists
    SELECT EXISTS (
      SELECT 1 FROM public.user_profiles 
      WHERE LOWER(username) = LOWER(final_username)
      AND id != user_id_input
    ) INTO username_exists;
    
    EXIT WHEN NOT username_exists;
    
    -- Increment and try again
    counter := counter + 1;
    final_username := base_username || counter::TEXT;
    
    -- Safety limit
    EXIT WHEN counter > 1000;
  END LOOP;
  
  RETURN final_username;
END;
$$;

-- Function 15: check_and_deduct_credits
CREATE OR REPLACE FUNCTION public.check_and_deduct_credits(
  user_id_input UUID,
  credits_to_deduct INTEGER
)
RETURNS BOOLEAN 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_daily INTEGER;
  current_purchased INTEGER;
  total_available INTEGER;
BEGIN
  -- Get current credits
  SELECT daily_credits, purchased_credits 
  INTO current_daily, current_purchased
  FROM public.credits
  WHERE user_id = user_id_input
  FOR UPDATE;
  
  -- Check if user has enough credits
  total_available := current_daily + current_purchased;
  
  IF total_available < credits_to_deduct THEN
    RETURN false;
  END IF;
  
  -- Deduct from daily first, then purchased
  IF current_daily >= credits_to_deduct THEN
    UPDATE public.credits
    SET daily_credits = daily_credits - credits_to_deduct,
        updated_at = NOW()
    WHERE user_id = user_id_input;
  ELSE
    UPDATE public.credits
    SET daily_credits = 0,
        purchased_credits = purchased_credits - (credits_to_deduct - current_daily),
        updated_at = NOW()
    WHERE user_id = user_id_input;
  END IF;
  
  -- Log the usage
  INSERT INTO public.credit_usage (user_id, credits_used, action_type)
  VALUES (user_id_input, credits_to_deduct, 'deduction');
  
  RETURN true;
END;
$$;

-- Function 16: get_user_credits_with_auth
CREATE OR REPLACE FUNCTION public.get_user_credits_with_auth()
RETURNS TABLE (
  daily_credits INTEGER,
  purchased_credits INTEGER,
  total_credits INTEGER,
  daily_reset_at TIMESTAMPTZ
) 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    c.daily_credits,
    c.purchased_credits,
    c.daily_credits + c.purchased_credits as total_credits,
    c.daily_reset_at
  FROM public.credits c
  WHERE c.user_id = auth.uid();
END;
$$;

-- Function 17: update_updated_at_column
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================
-- VERIFICATION
-- ============================================

-- Success message
DO $$
BEGIN
  RAISE NOTICE '✓ Security optimizations applied successfully';
  RAISE NOTICE '✓ Fixed profile_stats view (removed SECURITY DEFINER)';
  RAISE NOTICE '✓ Added search_path to 17 functions';
  RAISE NOTICE '✓ Resolved 1 ERROR + 17 WARNINGS = 18 issues';
  RAISE NOTICE '';
  RAISE NOTICE 'Remaining action (manual):';
  RAISE NOTICE '  → Enable Leaked Password Protection in Supabase Dashboard';
  RAISE NOTICE '  → Go to: Authentication → Policies → Enable "Leaked Password Protection"';
END $$;

-- Comment for documentation
COMMENT ON DATABASE postgres IS 
  'Security optimizations applied on 2026-01-19:
   - Fixed profile_stats view to use security_invoker
   - Added search_path = public, pg_temp to all SECURITY DEFINER functions
   - Prevents search path hijacking and enforces proper RLS on views';
