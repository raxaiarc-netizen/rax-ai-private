-- ============================================
-- RLS OPTIMIZATION - SIMPLE VERIFICATION
-- Quick check that the optimization was applied successfully
-- ============================================
-- 
-- USAGE:
-- 1. Copy this entire file
-- 2. Paste in Supabase Dashboard → SQL Editor
-- 3. Click "Run"
-- 4. All checks should show ✅
-- ============================================

-- Check 1: Count RLS policies
SELECT 
  '✅ Check 1: RLS Policy Count' as check_name,
  COUNT(*) as policy_count,
  CASE 
    WHEN COUNT(*) >= 35 THEN '✅ PASSED'
    ELSE '❌ FAILED - Expected 35+ policies'
  END as status
FROM pg_policies 
WHERE schemaname = 'public'
AND tablename IN (
  'user_profiles', 'credits', 'credit_usage', 
  'chats', 'projects', 'project_files',
  'component_categories', 'components', 
  'component_votes', 'component_usage',
  'saved_components', 'subscription_payments',
  'checkout_sessions'
);

-- Check 2: Verify RLS is enabled on all tables
SELECT 
  '✅ Check 2: RLS Enabled' as check_name,
  COUNT(*) as tables_with_rls,
  CASE 
    WHEN COUNT(*) >= 13 THEN '✅ PASSED - All tables have RLS'
    ELSE '❌ FAILED - Some tables missing RLS'
  END as status
FROM pg_class
WHERE relname IN (
  'user_profiles', 'credits', 'credit_usage',
  'chats', 'projects', 'project_files',
  'component_categories', 'components',
  'component_votes', 'component_usage',
  'saved_components', 'subscription_payments',
  'checkout_sessions'
)
AND relrowsecurity = true;

-- Check 3: Verify consolidated policies on saved_components
SELECT 
  '✅ Check 3: Consolidated Policies' as check_name,
  COUNT(*) as select_policies,
  CASE 
    WHEN COUNT(*) = 1 THEN '✅ PASSED - saved_components has 1 SELECT policy'
    ELSE '⚠️  WARNING - saved_components has ' || COUNT(*) || ' SELECT policies'
  END as status
FROM pg_policies
WHERE schemaname = 'public'
AND tablename = 'saved_components'
AND cmd = 'SELECT';

-- Check 4: Verify consolidated policies on user_profiles
SELECT 
  '✅ Check 4: User Profiles Policies' as check_name,
  COUNT(*) as select_policies,
  CASE 
    WHEN COUNT(*) = 1 THEN '✅ PASSED - user_profiles has 1 SELECT policy'
    ELSE '⚠️  WARNING - user_profiles has ' || COUNT(*) || ' SELECT policies'
  END as status
FROM pg_policies
WHERE schemaname = 'public'
AND tablename = 'user_profiles'
AND cmd = 'SELECT';

-- Summary: List all policies by table
SELECT 
  '📋 Policy Summary by Table' as section,
  tablename,
  COUNT(*) as policy_count,
  string_agg(DISTINCT cmd::text, ', ') as operations
FROM pg_policies
WHERE schemaname = 'public'
AND tablename IN (
  'user_profiles', 'credits', 'credit_usage',
  'chats', 'projects', 'project_files',
  'component_categories', 'components',
  'component_votes', 'component_usage',
  'saved_components', 'subscription_payments',
  'checkout_sessions'
)
GROUP BY tablename
ORDER BY tablename;

-- Final message
SELECT 
  '🎉 VERIFICATION COMPLETE' as status,
  'If all checks show ✅, the optimization was successful!' as message,
  'Next: Check Supabase Dashboard → Database → Linter for 0 warnings' as next_step;
