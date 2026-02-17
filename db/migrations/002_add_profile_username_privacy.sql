-- ============================================
-- Profile Username and Privacy Migration
-- Adds username and privacy controls to user profiles
-- ============================================

-- Add username and privacy fields to user_profiles
DO $$
BEGIN
  -- Add username column if it doesn't exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'username'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN username TEXT UNIQUE;
  END IF;

  -- Add is_public column if it doesn't exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'is_public'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN is_public BOOLEAN DEFAULT true;
  END IF;

  -- Add social_links column if it doesn't exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'social_links'
  ) THEN
    ALTER TABLE public.user_profiles ADD COLUMN social_links JSONB DEFAULT '{}'::jsonb;
  END IF;
END $$;

-- Create index for username lookups (case-insensitive)
CREATE INDEX IF NOT EXISTS idx_user_profiles_username_lower ON public.user_profiles(LOWER(username));

-- Update RLS policies to allow public viewing of public profiles
DROP POLICY IF EXISTS "Anyone can view public profiles" ON public.user_profiles;
CREATE POLICY "Anyone can view public profiles"
  ON public.user_profiles
  FOR SELECT
  USING (is_public = true OR auth.uid() = id);

-- Function to generate unique username from email
CREATE OR REPLACE FUNCTION generate_username(email_input TEXT, user_id_input UUID)
RETURNS TEXT AS $$
DECLARE
  base_username TEXT;
  final_username TEXT;
  counter INTEGER := 0;
  username_exists BOOLEAN;
BEGIN
  -- Extract base from email (before @)
  base_username := split_part(email_input, '@', 1);
  
  -- Remove special characters and convert to lowercase
  base_username := LOWER(regexp_replace(base_username, '[^a-zA-Z0-9]', '', 'g'));
  
  -- Ensure username is at least 3 characters
  IF LENGTH(base_username) < 3 THEN
    base_username := base_username || substr(md5(random()::text), 1, 3);
  END IF;
  
  -- Try the base username first
  final_username := base_username;
  
  LOOP
    -- Check if username exists (excluding current user)
    SELECT EXISTS(
      SELECT 1 FROM public.user_profiles 
      WHERE username = final_username 
      AND id != user_id_input
    ) INTO username_exists;
    
    -- If username doesn't exist, we're done
    IF NOT username_exists THEN
      EXIT;
    END IF;
    
    -- Otherwise, append counter and try again
    counter := counter + 1;
    final_username := base_username || counter::TEXT;
    
    -- Safety check to prevent infinite loop
    IF counter > 10000 THEN
      final_username := base_username || substr(md5(random()::text), 1, 6);
      EXIT;
    END IF;
  END LOOP;
  
  RETURN final_username;
END;
$$ LANGUAGE plpgsql;

-- Update the handle_new_user function to generate username
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  generated_username TEXT;
BEGIN
  -- Generate unique username from email
  generated_username := generate_username(NEW.email, NEW.id);
  
  -- Create user profile with username
  INSERT INTO public.user_profiles (id, display_name, username, is_public)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    generated_username,
    true
  );

  -- Create initial credits (100 daily credits)
  INSERT INTO public.credits (user_id, daily_credits, purchased_credits, daily_reset_at)
  VALUES (
    NEW.id,
    100,
    0,
    NOW() + INTERVAL '1 day'
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Update existing users who don't have usernames
DO $$
DECLARE
  user_record RECORD;
  generated_username TEXT;
  user_email TEXT;
BEGIN
  FOR user_record IN 
    SELECT up.id, au.email 
    FROM public.user_profiles up
    JOIN auth.users au ON au.id = up.id
    WHERE up.username IS NULL
  LOOP
    -- Get email for this user
    user_email := user_record.email;
    
    -- Generate username
    generated_username := generate_username(user_email, user_record.id);
    
    -- Update the user profile
    UPDATE public.user_profiles
    SET username = generated_username
    WHERE id = user_record.id;
  END LOOP;
END $$;

-- After backfilling, make username NOT NULL
ALTER TABLE public.user_profiles ALTER COLUMN username SET NOT NULL;

-- ============================================
-- Profile Stats View (for display on profiles)
-- ============================================

CREATE OR REPLACE VIEW public.profile_stats AS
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
  COALESCE(SUM(c.upvotes - c.downvotes), 0) as total_score
FROM public.user_profiles up
LEFT JOIN public.projects p ON p.user_id = up.id
LEFT JOIN public.components c ON c.creator_id = up.id
GROUP BY up.id, up.username, up.display_name, up.bio, up.avatar_url, 
         up.is_public, up.social_links, up.created_at;

-- Grant access to the view
GRANT SELECT ON public.profile_stats TO authenticated, anon;

-- ============================================
-- Helper function to check username availability
-- ============================================

CREATE OR REPLACE FUNCTION public.is_username_available(username_input TEXT, user_id_input UUID)
RETURNS BOOLEAN AS $$
DECLARE
  username_exists BOOLEAN;
BEGIN
  -- Check if username exists (excluding current user)
  SELECT EXISTS(
    SELECT 1 FROM public.user_profiles 
    WHERE LOWER(username) = LOWER(username_input)
    AND id != user_id_input
  ) INTO username_exists;
  
  RETURN NOT username_exists;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- Username validation function
-- ============================================

CREATE OR REPLACE FUNCTION public.validate_username(username_input TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  -- Username must be 3-30 characters
  IF LENGTH(username_input) < 3 OR LENGTH(username_input) > 30 THEN
    RETURN false;
  END IF;
  
  -- Username can only contain letters, numbers, underscores, and hyphens
  IF username_input !~ '^[a-zA-Z0-9_-]+$' THEN
    RETURN false;
  END IF;
  
  -- Username cannot start or end with special characters
  IF username_input ~ '^[-_]|[-_]$' THEN
    RETURN false;
  END IF;
  
  RETURN true;
END;
$$ LANGUAGE plpgsql;


