/**
 * Supabase Client - Browser-side (OPTIMIZED)
 * Used in React components and hooks (client-side only)
 *
 * In Electron, we use a custom localStorage-based cookie adapter because
 * @supabase/ssr's default chunked-cookie storage double-serializes session
 * data in the http://localhost environment, causing _recoverAndRefresh to
 * receive a raw JSON string instead of a parsed object.
 */
import { createBrowserClient } from '@supabase/ssr';

const ELECTRON_SESSION_KEY = 'sb-electron-session-cookies';

/**
 * Detect Electron environment (inline to avoid circular imports).
 */
function isElectron(): boolean {
  return typeof window !== 'undefined' && !!(window as any).electronAPI;
}

let supabaseClient: ReturnType<typeof createBrowserClient> | null = null;

export function getSupabaseBrowserClient() {
  if (supabaseClient) {
    return supabaseClient;
  }

  // SECURITY: Always use environment variables, never hardcode credentials
  const supabaseUrl = typeof window !== 'undefined' ? window.ENV?.SUPABASE_URL : undefined;
  const supabaseAnonKey = typeof window !== 'undefined' ? window.ENV?.SUPABASE_ANON_KEY : undefined;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'Supabase credentials not found. Please set SUPABASE_URL and SUPABASE_ANON_KEY environment variables.',
    );
  }

  // In Electron, override the cookie storage with a localStorage-based adapter
  // to prevent the double-serialization bug in @supabase/ssr's chunked cookies.
  if (isElectron()) {
    supabaseClient = createBrowserClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          try {
            const raw = localStorage.getItem(ELECTRON_SESSION_KEY);
            return raw ? JSON.parse(raw) : [];
          } catch {
            return [];
          }
        },
        setAll(cookiesToSet) {
          try {
            const cookies = cookiesToSet.map(({ name, value }) => ({ name, value }));
            localStorage.setItem(ELECTRON_SESSION_KEY, JSON.stringify(cookies));
          } catch {
            // localStorage might be unavailable in some edge cases
          }
        },
      },
      db: {
        schema: 'public',
      },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        headers: {
          'x-client-info': 'rax-ai-client',
        },
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  } else {
    // Standard browser: use default cookie-based storage
    supabaseClient = createBrowserClient(supabaseUrl, supabaseAnonKey, {
      db: {
        schema: 'public',
      },
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        headers: {
          'x-client-info': 'rax-ai-client',
        },
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }

  return supabaseClient;
}

/**
 * Clear the cached client (useful for testing or when changing configs)
 */
export function clearSupabaseClient() {
  supabaseClient = null;
}


