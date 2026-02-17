/**
 * Supabase Auth Helper Utilities
 * Helper functions for authentication operations
 */
import type { SupabaseClient, User } from '@supabase/supabase-js';

export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
  avatar_url?: string | null;
  email_verified: boolean;
  subscription_tier?: string;
  created_at: string;
}

/**
 * Convert Supabase User to our AuthUser format
 */
export function convertSupabaseUser(user: User): AuthUser {
  return {
    id: user.id,
    email: user.email || '',
    name: user.user_metadata?.name || user.user_metadata?.full_name || null,
    avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || null,
    email_verified: user.email_confirmed_at !== null,
    created_at: user.created_at,
  };
}

/**
 * Get current authenticated user from Supabase
 */
export async function getAuthenticatedUser(
  supabase: SupabaseClient,
): Promise<{ user: AuthUser; session: any } | null> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.user) {
    return null;
  }

  return {
    user: convertSupabaseUser(session.user),
    session,
  };
}

/**
 * Require authentication - throws if not authenticated
 */
export async function requireAuth(supabase: SupabaseClient): Promise<{ user: AuthUser; session: any }> {
  const authData = await getAuthenticatedUser(supabase);

  if (!authData) {
    throw new Error('Authentication required');
  }

  return authData;
}

/**
 * Sign up with email and password
 */
export async function signUpWithEmail(
  supabase: SupabaseClient,
  email: string,
  password: string,
  options?: {
    name?: string;
    redirectTo?: string;
  },
) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        name: options?.name,
      },
      emailRedirectTo: options?.redirectTo,
    },
  });

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Sign in with email and password
 */
export async function signInWithEmail(supabase: SupabaseClient, email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Sign in with OAuth provider
 */
export async function signInWithOAuth(
  supabase: SupabaseClient,
  provider: 'github' | 'google',
  redirectTo?: string,
) {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: redirectTo || `${typeof window !== 'undefined' ? window.location.origin : ''}/api/auth/callback`,
    },
  });

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Sign out
 */
export async function signOut(supabase: SupabaseClient) {
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw error;
  }
}

/**
 * Send password reset email
 */
export async function resetPasswordForEmail(supabase: SupabaseClient, email: string, redirectTo?: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo:
      redirectTo || `${typeof window !== 'undefined' ? window.location.origin : ''}/reset-password`,
  });

  if (error) {
    throw error;
  }
}

/**
 * Update user password
 */
export async function updatePassword(supabase: SupabaseClient, newPassword: string) {
  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    throw error;
  }
}

/**
 * Update user metadata
 */
export async function updateUserMetadata(
  supabase: SupabaseClient,
  metadata: {
    name?: string;
    avatar_url?: string;
  },
) {
  const { error } = await supabase.auth.updateUser({
    data: metadata,
  });

  if (error) {
    throw error;
  }
}

