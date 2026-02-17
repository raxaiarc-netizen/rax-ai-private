
/**
 * Electron Utility Functions
 * 
 * Helpers for detecting Electron environment, opening URLs in the system
 * browser, and syncing authentication from the web app.
 */

import { getSupabaseBrowserClient } from '~/lib/supabase/client';

/**
 * Returns true when running inside the Electron desktop app.
 */
export function isElectronApp(): boolean {
    return typeof window !== 'undefined' && !!(window as any).electronAPI;
}

/**
 * The base URL of the Rax website for auth/payment flows.
 * In Electron, users should be redirected here for login/signup/payments
 * so they can authenticate using their default browser (with existing sessions).
 */
export const RAX_WEBSITE_URL = 'https://rax-ai.com';

/**
 * Open a URL in the user's default system browser.
 * 
 * - In Electron: Uses `shell.openExternal` via IPC to open the system browser.
 * - In Web: Falls back to `window.open` with `_blank`.
 * 
 * @returns true if the URL was opened successfully, false otherwise.
 */
export async function openExternalUrl(url: string): Promise<boolean> {
    if (isElectronApp()) {
        try {
            const electronAPI = (window as any).electronAPI;
            if (electronAPI?.app?.openExternal) {
                return await electronAPI.app.openExternal(url);
            }
        } catch (error) {
            console.error('[openExternalUrl] Electron openExternal failed:', error);
        }
    }

    // Fallback for web or if Electron API is unavailable
    window.open(url, '_blank', 'noopener,noreferrer');
    return true;
}

/**
 * Navigate to a URL, but in Electron, redirect auth-related pages
 * to the external browser on rax-ai.com instead.
 * 
 * For login/signup in Electron, this starts the full auth flow
 * (with session_id and token polling) so the Electron app actually
 * receives the auth tokens.
 * 
 * For non-auth pages, normal navigation is used.
 */
export function navigateForAuth(path: string): void {
    if (isElectronApp()) {
        // For auth pages, use the full token exchange flow
        if (path === '/login' || path === '/signup') {
            startElectronAuthFlow({
                provider: 'login',
                onStatusChange: (status) => {
                    if (status === 'success') {
                        window.location.reload();
                    }
                },
            });
            return;
        }

        // For other pages (pricing, reset-password, etc.), just open in browser
        openExternalUrl(`${RAX_WEBSITE_URL}${path}`);
    } else {
        // Web environment: normal navigation
        window.location.href = path;
    }
}

/**
 * Open the checkout/payment flow.
 * 
 * In Electron, opens the URL in the default browser so the user can
 * complete payment using their existing browser sessions (saved payment
 * methods, logged-in accounts, etc.).
 * 
 * In Web, navigates normally.
 */
export function navigateForPayment(url: string): void {
    if (isElectronApp()) {
        openExternalUrl(url);
    } else {
        window.location.href = url;
    }
}

// ─── Electron Auth Token Exchange ────────────────────────────────────────────

/**
 * Generate a cryptographically secure random session ID for the token exchange.
 */
export function generateSessionId(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Start the Electron auth flow:
 * 1. Generate a unique session_id
 * 2. Open rax-ai.com/api/auth/oauth/{provider}?source=electron&session_id=xxx in the browser
 * 3. Start polling rax-ai.com/api/auth/electron-token-poll?session_id=xxx for tokens
 * 4. When tokens arrive, call supabase.auth.setSession() to sign in locally
 * 
 * @param options.provider - OAuth provider ('google' | 'github') or 'login' for generic login
 * @param options.onStatusChange - Callback for status updates
 * @param options.pollInterval - How often to poll (ms), default 2000
 * @param options.timeout - Max time to wait (ms), default 300000 (5 min)
 * @returns cleanup function to stop polling
 */
export function startElectronAuthFlow(options: {
    provider?: 'google' | 'github' | 'login';
    onStatusChange?: (status: 'opening' | 'polling' | 'success' | 'error' | 'timeout', message?: string) => void;
    pollInterval?: number;
    timeout?: number;
}): { sessionId: string; cleanup: () => void } {
    const {
        provider = 'login',
        onStatusChange,
        pollInterval = 2000,
        timeout = 300000, // 5 minutes
    } = options;

    const sessionId = generateSessionId();
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const cleanup = () => {
        stopped = true;
        if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
        }
        if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
        }
    };

    // Build the auth URL
    let authUrl: string;
    if (provider === 'login') {
        // Generic login page — user picks their method on the web
        authUrl = `${RAX_WEBSITE_URL}/login?source=electron&session_id=${sessionId}`;
    } else {
        // Direct OAuth — go straight to the provider
        authUrl = `${RAX_WEBSITE_URL}/api/auth/oauth/${provider}?source=electron&session_id=${sessionId}`;
    }

    // Step 1: Open the browser
    onStatusChange?.('opening', 'Opening browser...');
    openExternalUrl(authUrl);

    // Step 2: Start polling for tokens
    const startPolling = () => {
        onStatusChange?.('polling', 'Waiting for sign-in...');

        intervalId = setInterval(async () => {
            if (stopped) return;

            try {
                const response = await fetch(
                    `${RAX_WEBSITE_URL}/api/auth/electron-token-poll?session_id=${sessionId}`,
                    { method: 'GET' },
                );

                if (response.status === 200) {
                    // Tokens received!
                    const data = await response.json();

                    if (stopped) return; // Another callback already handled this

                    if (data.status === 'complete') {
                        cleanup();

                        // Step 3: Set the Supabase session locally
                        try {
                            const supabase = getSupabaseBrowserClient();

                            if (data.type === 'otp' && data.email && data.email_otp) {
                                // New OTP-based approach: verify the magic link OTP
                                // This creates a completely fresh session — no stale token issues!
                                console.log('[ElectronAuth] Verifying OTP for:', data.email);

                                const { data: otpResult, error: otpError } = await supabase.auth.verifyOtp({
                                    email: data.email,
                                    token: data.email_otp,
                                    type: 'email',
                                });

                                if (otpError) {
                                    console.error('[ElectronAuth] OTP verification failed:', otpError);
                                    onStatusChange?.('error', 'Failed to verify authentication: ' + otpError.message);
                                } else if (otpResult?.session) {
                                    console.log('[ElectronAuth] Session created via OTP for:', data.email);
                                    onStatusChange?.('success', 'Signed in successfully!');
                                } else {
                                    console.error('[ElectronAuth] OTP verification returned no session');
                                    onStatusChange?.('error', 'Failed to create session');
                                }
                            } else if (data.access_token && data.refresh_token) {
                                // Legacy: direct token approach (fallback)
                                const { error } = await supabase.auth.setSession({
                                    access_token: data.access_token,
                                    refresh_token: data.refresh_token,
                                });

                                if (error) {
                                    console.error('[ElectronAuth] Failed to set session:', error);
                                    onStatusChange?.('error', 'Failed to set session: ' + error.message);
                                } else {
                                    console.log('[ElectronAuth] Session set successfully for user:', data.user?.email);
                                    onStatusChange?.('success', 'Signed in successfully!');
                                }
                            } else {
                                console.error('[ElectronAuth] Invalid data from poll:', Object.keys(data));
                                onStatusChange?.('error', 'Invalid authentication data received');
                            }
                        } catch (err: any) {
                            console.error('[ElectronAuth] Error setting session:', err);
                            onStatusChange?.('error', 'Failed to set session');
                        }
                    }
                }
                // 202 = still waiting, keep polling
                // Other status codes = keep polling (could be transient error)
            } catch (err) {
                // Network error — keep polling, might be transient
                console.warn('[ElectronAuth] Poll error (will retry):', err);
            }
        }, pollInterval);

        // Timeout after the specified duration
        timeoutId = setTimeout(() => {
            if (!stopped) {
                cleanup();
                onStatusChange?.('timeout', 'Sign-in timed out. Please try again.');
            }
        }, timeout);
    };

    // Small delay to let the browser open first
    setTimeout(startPolling, 1000);

    return { sessionId, cleanup };
}
