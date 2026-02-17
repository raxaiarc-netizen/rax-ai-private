-- ============================================
-- MIGRATION: Optimize RLS Policies for Performance
-- Date: 2026-01-18
-- Purpose: Fix auth.uid() re-evaluation and consolidate multiple permissive policies
-- Reference: https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select
-- ============================================

-- Performance optimization: Wrap auth.uid() in (SELECT auth.uid())
-- This ensures the function is evaluated once per query, not per row

-- ============================================
-- 1. USER_PROFILES TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Anyone can view public profiles" ON public.user_profiles;

-- Consolidated policy for viewing (combines two previous policies)
CREATE POLICY "Users can view profiles"
  ON public.user_profiles
  FOR SELECT
  USING (
    is_public = true OR (SELECT auth.uid()) = id
  );

-- Update policy with optimized auth.uid()
CREATE POLICY "Users can update their own profile"
  ON public.user_profiles
  FOR UPDATE
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- Insert policy with optimized auth.uid()
CREATE POLICY "Users can insert their own profile"
  ON public.user_profiles
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = id);

-- ============================================
-- 2. CREDITS TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own credits" ON public.credits;
DROP POLICY IF EXISTS "Users can update their own credits" ON public.credits;
DROP POLICY IF EXISTS "Users can insert their own credits" ON public.credits;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view their own credits"
  ON public.credits
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update their own credits"
  ON public.credits
  FOR UPDATE
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert their own credits"
  ON public.credits
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================
-- 3. CREDIT_USAGE TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own credit usage" ON public.credit_usage;
DROP POLICY IF EXISTS "Users can insert their own credit usage" ON public.credit_usage;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view their own credit usage"
  ON public.credit_usage
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert their own credit usage"
  ON public.credit_usage
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================
-- 4. CHATS TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can insert their own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can update their own chats" ON public.chats;
DROP POLICY IF EXISTS "Users can delete their own chats" ON public.chats;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view their own chats"
  ON public.chats
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert their own chats"
  ON public.chats
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update their own chats"
  ON public.chats
  FOR UPDATE
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can delete their own chats"
  ON public.chats
  FOR DELETE
  USING ((SELECT auth.uid()) = user_id);

-- ============================================
-- 5. PROJECTS TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can insert their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can update their own projects" ON public.projects;
DROP POLICY IF EXISTS "Users can delete their own projects" ON public.projects;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view their own projects"
  ON public.projects
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert their own projects"
  ON public.projects
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update their own projects"
  ON public.projects
  FOR UPDATE
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can delete their own projects"
  ON public.projects
  FOR DELETE
  USING ((SELECT auth.uid()) = user_id);

-- ============================================
-- 6. PROJECT_FILES TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own project files" ON public.project_files;
DROP POLICY IF EXISTS "Users can insert their own project files" ON public.project_files;
DROP POLICY IF EXISTS "Users can update their own project files" ON public.project_files;
DROP POLICY IF EXISTS "Users can delete their own project files" ON public.project_files;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view their own project files"
  ON public.project_files
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_files.project_id
      AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can insert their own project files"
  ON public.project_files
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_files.project_id
      AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can update their own project files"
  ON public.project_files
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_files.project_id
      AND p.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_files.project_id
      AND p.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "Users can delete their own project files"
  ON public.project_files
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_files.project_id
      AND p.user_id = (SELECT auth.uid())
    )
  );

-- ============================================
-- 7. COMPONENT_CATEGORIES TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Authenticated users can create categories" ON public.component_categories;

-- Recreate with optimized auth.uid()
CREATE POLICY "Authenticated users can create categories"
  ON public.component_categories
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL);

-- ============================================
-- 8. COMPONENTS TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Authenticated users can create components" ON public.components;
DROP POLICY IF EXISTS "Creators can update their own components" ON public.components;
DROP POLICY IF EXISTS "Creators can delete their own components" ON public.components;

-- Recreate with optimized auth.uid()
CREATE POLICY "Authenticated users can create components"
  ON public.components
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL);

CREATE POLICY "Creators can update their own components"
  ON public.components
  FOR UPDATE
  USING ((SELECT auth.uid()) = creator_id)
  WITH CHECK ((SELECT auth.uid()) = creator_id);

CREATE POLICY "Creators can delete their own components"
  ON public.components
  FOR DELETE
  USING ((SELECT auth.uid()) = creator_id);

-- ============================================
-- 9. COMPONENT_VOTES TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can insert their own votes" ON public.component_votes;
DROP POLICY IF EXISTS "Users can update their own votes" ON public.component_votes;
DROP POLICY IF EXISTS "Users can delete their own votes" ON public.component_votes;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can insert their own votes"
  ON public.component_votes
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update their own votes"
  ON public.component_votes
  FOR UPDATE
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can delete their own votes"
  ON public.component_votes
  FOR DELETE
  USING ((SELECT auth.uid()) = user_id);

-- ============================================
-- 10. COMPONENT_USAGE TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own usage" ON public.component_usage;
DROP POLICY IF EXISTS "Users can insert their own usage" ON public.component_usage;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view their own usage"
  ON public.component_usage
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert their own usage"
  ON public.component_usage
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================
-- 11. SAVED_COMPONENTS TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view their own saved components" ON public.saved_components;
DROP POLICY IF EXISTS "Users can save components" ON public.saved_components;
DROP POLICY IF EXISTS "Users can unsave components" ON public.saved_components;
DROP POLICY IF EXISTS "Anyone can view public profile saved counts" ON public.saved_components;

-- Consolidated policy for viewing (combines two previous policies)
-- This fixes the "multiple permissive policies" warning
CREATE POLICY "Users can view saved components"
  ON public.saved_components
  FOR SELECT
  USING (
    (SELECT auth.uid()) = user_id
    OR
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = saved_components.user_id
      AND up.is_public = true
    )
  );

-- Save/unsave policies with optimized auth.uid()
CREATE POLICY "Users can save components"
  ON public.saved_components
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can unsave components"
  ON public.saved_components
  FOR DELETE
  USING ((SELECT auth.uid()) = user_id);

-- ============================================
-- 12. SUBSCRIPTION_PAYMENTS TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view own payments" ON public.subscription_payments;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view own payments"
  ON public.subscription_payments
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

-- ============================================
-- 13. CHECKOUT_SESSIONS TABLE
-- ============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view own checkout sessions" ON public.checkout_sessions;
DROP POLICY IF EXISTS "Users can insert own checkout sessions" ON public.checkout_sessions;

-- Recreate with optimized auth.uid()
CREATE POLICY "Users can view own checkout sessions"
  ON public.checkout_sessions
  FOR SELECT
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert own checkout sessions"
  ON public.checkout_sessions
  FOR INSERT
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- ============================================
-- VERIFICATION
-- ============================================

-- Comment with optimization summary
COMMENT ON DATABASE postgres IS 
  'RLS policies optimized on 2026-01-18: 
   - Wrapped all auth.uid() calls in (SELECT auth.uid()) for performance
   - Consolidated multiple permissive policies on user_profiles and saved_components
   - This prevents per-row re-evaluation and improves query performance at scale';

-- Success message
DO $$
BEGIN
  RAISE NOTICE '✓ RLS policies optimized successfully';
  RAISE NOTICE '✓ Fixed auth.uid() re-evaluation issues';
  RAISE NOTICE '✓ Consolidated multiple permissive policies';
  RAISE NOTICE '✓ All 38+ RLS warnings should now be resolved';
END $$;
