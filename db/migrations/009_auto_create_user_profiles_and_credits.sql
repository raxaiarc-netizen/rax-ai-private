-- ============================================
-- Auto-Create User Profiles and Credits on Signup
-- Ensures ALL users have necessary rows automatically
-- ============================================

-- Function to auto-create user_profile when a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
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
    'free',  -- Default to free tier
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
    5,  -- Default daily credits (resets daily - use it or lose it)
    0,    -- No purchased credits yet
    NOW() + INTERVAL '24 hours',
    NOW(),
    NOW()
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger on auth.users table
-- This fires AFTER a new user is inserted
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Also create a function to ensure existing users have profiles
-- This can be called manually for existing users
CREATE OR REPLACE FUNCTION public.backfill_user_profiles_and_credits()
RETURNS void AS $$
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
  LEFT JOIN user_profiles p ON u.id = p.id
  WHERE p.id IS NULL
  ON CONFLICT (id) DO NOTHING;

  -- Create missing credits
  INSERT INTO public.credits (user_id, daily_credits, purchased_credits, daily_reset_at, created_at, updated_at)
  SELECT 
    u.id,
    5,  -- Default daily credits (resets daily - use it or lose it)
    0,
    NOW() + INTERVAL '24 hours',
    NOW(),
    NOW()
  FROM auth.users u
  LEFT JOIN credits c ON u.id = c.user_id
  WHERE c.user_id IS NULL
  ON CONFLICT (user_id) DO NOTHING;

  RAISE NOTICE 'Backfilled user_profiles and credits for existing users';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Run backfill for existing users
SELECT public.backfill_user_profiles_and_credits();

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
GRANT EXECUTE ON FUNCTION public.backfill_user_profiles_and_credits() TO service_role;

-- Comments for documentation
COMMENT ON FUNCTION public.handle_new_user() IS 'Auto-creates user_profiles and credits rows when a new user signs up';
COMMENT ON FUNCTION public.backfill_user_profiles_and_credits() IS 'One-time backfill function to create missing user_profiles and credits for existing users';
