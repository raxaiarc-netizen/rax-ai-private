/**
 * Supabase Client - Server-side (OPTIMIZED)
 * Used in Remix loaders and actions (server-side only)
 */
import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';

export function createSupabaseServerClient(request: Request, env: any) {
  const headers = new Headers();

  // SECURITY: Always use environment variables, never hardcode credentials
  if (!env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) {
    console.error('Supabase credentials not found. Please set SUPABASE_URL and SUPABASE_ANON_KEY environment variables.');
    throw new Error(
      'Supabase credentials not found. Please set SUPABASE_URL and SUPABASE_ANON_KEY environment variables.',
    );
  }

  const supabase = createServerClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return parseCookieHeader(request.headers.get('Cookie') ?? '');
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          headers.append('Set-Cookie', serializeCookieHeader(name, value, options));
        });
      },
    },
    db: {
      schema: 'public',
    },
    auth: {
      // Optimize auth settings for server
      autoRefreshToken: true,
      persistSession: false, // Server doesn't need to persist
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        'x-client-info': 'rax-ai-server',
      },
    },
  });

  return { supabase, headers };
}

// Cache admin client for reuse (connection pooling)
let cachedAdminClient: ReturnType<typeof createClient> | null = null;
let cachedEnvKey: string | null = null;

/**
 * Create server client with service role key (bypasses RLS) - OPTIMIZED
 * Use only for admin operations
 * WARNING: This client has elevated privileges and bypasses Row Level Security
 * 
 * Performance: Caches the client instance for connection pooling
 */
export function createSupabaseAdminClient(env: any) {
  // SECURITY: Service role key is highly sensitive and should never be exposed to clients
  if (!env?.SUPABASE_URL || !env?.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Supabase admin credentials not found. Please set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.');
    throw new Error(
      'Supabase admin credentials not found. Please set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables.',
    );
  }

  // Create a unique key for this environment
  const envKey = `${env.SUPABASE_URL}-${env.SUPABASE_SERVICE_ROLE_KEY.substring(0, 10)}`;

  // Reuse cached client if env hasn't changed (connection pooling)
  if (cachedAdminClient && cachedEnvKey === envKey) {
    return cachedAdminClient;
  }

  // Create new client with optimized settings
  cachedAdminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    db: {
      schema: 'public',
    },
    global: {
      headers: {
        'x-client-info': 'rax-ai-admin',
      },
    },
  });

  cachedEnvKey = envKey;

  return cachedAdminClient;
}

