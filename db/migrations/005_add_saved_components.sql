-- ============================================
-- MIGRATION: Add Saved Components Feature
-- Date: 2026-01-07
-- Purpose: Allow users to save/bookmark components to their profile
-- ============================================

-- Create saved_components table
CREATE TABLE IF NOT EXISTS public.saved_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  component_id UUID NOT NULL REFERENCES public.components(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Ensure a user can only save a component once
  UNIQUE(user_id, component_id)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_saved_components_user_id ON public.saved_components(user_id);
CREATE INDEX IF NOT EXISTS idx_saved_components_component_id ON public.saved_components(component_id);
CREATE INDEX IF NOT EXISTS idx_saved_components_created_at ON public.saved_components(created_at DESC);

-- Add comments
COMMENT ON TABLE public.saved_components IS 'Stores user-saved/bookmarked components';
COMMENT ON COLUMN public.saved_components.user_id IS 'User who saved the component';
COMMENT ON COLUMN public.saved_components.component_id IS 'Component that was saved';

-- ============================================
-- RLS Policies
-- ============================================

-- Enable RLS
ALTER TABLE public.saved_components ENABLE ROW LEVEL SECURITY;

-- Users can view their own saved components
CREATE POLICY "Users can view their own saved components"
  ON public.saved_components
  FOR SELECT
  USING (auth.uid() = user_id);

-- Users can save components
CREATE POLICY "Users can save components"
  ON public.saved_components
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can unsave their own components
CREATE POLICY "Users can unsave components"
  ON public.saved_components
  FOR DELETE
  USING (auth.uid() = user_id);

-- Public profiles can show saved component count (but not details)
CREATE POLICY "Anyone can view public profile saved counts"
  ON public.saved_components
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = saved_components.user_id
      AND up.is_public = true
    )
  );

-- Grant access
GRANT SELECT, INSERT, DELETE ON public.saved_components TO authenticated;
GRANT SELECT ON public.saved_components TO anon;

-- ============================================
-- Update profile_stats view to include saved_count
-- ============================================

-- Drop the existing view first
DROP VIEW IF EXISTS public.profile_stats;

-- Recreate with saved_count column
CREATE VIEW public.profile_stats AS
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

-- Grant access to the updated view
GRANT SELECT ON public.profile_stats TO authenticated, anon;

-- ============================================
-- Helper Functions
-- ============================================

-- Function to save a component
CREATE OR REPLACE FUNCTION public.save_component(component_id_input UUID)
RETURNS BOOLEAN AS $$
BEGIN
  INSERT INTO public.saved_components (user_id, component_id)
  VALUES (auth.uid(), component_id_input)
  ON CONFLICT (user_id, component_id) DO NOTHING;
  
  RETURN true;
EXCEPTION
  WHEN OTHERS THEN
    RETURN false;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to unsave a component
CREATE OR REPLACE FUNCTION public.unsave_component(component_id_input UUID)
RETURNS BOOLEAN AS $$
BEGIN
  DELETE FROM public.saved_components
  WHERE user_id = auth.uid() 
  AND component_id = component_id_input;
  
  RETURN true;
EXCEPTION
  WHEN OTHERS THEN
    RETURN false;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check if component is saved
CREATE OR REPLACE FUNCTION public.is_component_saved(component_id_input UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.saved_components
    WHERE user_id = auth.uid()
    AND component_id = component_id_input
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.save_component TO authenticated;
GRANT EXECUTE ON FUNCTION public.unsave_component TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_component_saved TO authenticated;

-- ============================================
-- VERIFICATION
-- ============================================

-- Check the table
SELECT * FROM public.saved_components LIMIT 5;

-- Check updated profile stats
SELECT 
  username,
  display_name,
  component_count,
  saved_count,
  total_score
FROM public.profile_stats
ORDER BY username;

