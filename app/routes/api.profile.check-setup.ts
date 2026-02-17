/**
 * Check if profile system is set up correctly
 */
import { json, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';

export async function loader({ request, context }: LoaderFunctionArgs) {
  const env = context.cloudflare?.env as any;
  const { supabase } = createSupabaseServerClient(request, env);

  const checks = {
    usernameColumn: false,
    isPublicColumn: false,
    socialLinksColumn: false,
    profileStatsView: false,
    generateUsernameFunction: false,
    user: null as any,
  };

  try {
    // Check if username column exists by trying to select it
    const { data: profileData, error: profileError } = await supabase
      .from('user_profiles')
      .select('id, username, is_public, social_links')
      .limit(1);

    if (!profileError) {
      checks.usernameColumn = true;
      checks.isPublicColumn = true;
      checks.socialLinksColumn = true;
    }

    // Check if profile_stats view exists
    const { data: statsData, error: statsError } = await supabase
      .from('profile_stats')
      .select('*')
      .limit(1);

    if (!statsError) {
      checks.profileStatsView = true;
    }

    // Check current user
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: userProfile } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      checks.user = {
        id: user.id,
        email: user.email,
        profile: userProfile,
      };
    }

    return json({
      success: true,
      checks,
      ready: checks.usernameColumn && checks.isPublicColumn && checks.profileStatsView,
      message: getSetupMessage(checks),
    });
  } catch (error: any) {
    return json({
      success: false,
      error: error.message,
      checks,
    });
  }
}

function getSetupMessage(checks: any): string {
  if (checks.usernameColumn && checks.isPublicColumn && checks.profileStatsView) {
    return 'Profile system is set up correctly!';
  }

  const missing = [];
  if (!checks.usernameColumn) missing.push('username column');
  if (!checks.isPublicColumn) missing.push('is_public column');
  if (!checks.socialLinksColumn) missing.push('social_links column');
  if (!checks.profileStatsView) missing.push('profile_stats view');

  return `Missing: ${missing.join(', ')}. Please run the migration: db/migrations/002_add_profile_username_privacy.sql`;
}

