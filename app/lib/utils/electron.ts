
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
 * In Electron, users are redirected here for login/signup/payments
 * so they can authenticate using their default browser.
 */
export const RAX_WEBSITE_URL = 'https://rax-ai.com';

/**
 * Open a URL in the user's default system browser.
 *
 * - In Electron: Uses `shell.openExternal` via IPC.
 * - In Web: Falls back to `window.open` with `_blank`.
 *
 * @returns true if opened successfully.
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
    window.open(url, '_blank', 'noopener,noreferrer');
    return true;
}

/**
 * Navigate to a URL, but in Electron redirect auth pages to rax-ai.com
 * using the deep link token exchange flow.
 */
export function navigateForAuth(path: string): void {
    if (isElectronApp()) {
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
        openExternalUrl(`${RAX_WEBSITE_URL}${path}`);
    } else {
        window.location.href = path;
    }
}

/**
 * Open the checkout/payment flow.
 */
export function navigateForPayment(url: string): void {
    if (isElectronApp()) {
        openExternalUrl(url);
    } else {
        window.location.href = url;
    }
}

// ─── Electron Auth — Deep Link Flow ──────────────────────────────────────────
//
// PREVIOUS FLOW (broken on iPhone hotspot):
//   Electron opens browser → Google OAuth → web callback stores OTP in KV
//   → Electron polls rax-ai.com/api/auth/electron-token-poll every 2s
//   → iCloud Private Relay changes IP mid-flow → Google blocks the exchange
//
// NEW FLOW (works on any network):
//   1. Electron opens rax-ai.com/login?source=electron&redirect_to=rax://auth
//   2. User authenticates in browser (Google, GitHub, email — anything)
//   3. Web callback redirects browser to: rax://auth?access_token=xxx&refresh_token=yyy
//   4. macOS/Windows/Linux hands the rax:// URL to the Electron app
//   5. Electron main process sends auth:deep-link IPC event to the renderer
//   6. Renderer calls supabase.auth.setSession() — done, zero polling
//
// Key benefit: No outbound network calls from Electron during the callback.
// The OS deep link mechanism is completely network-independent.

/**
 * Generate a cryptographically secure random session ID.
 */
export function generateSessionId(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Start the Electron auth flow using the rax:// deep link approach.
 *
 * Opens rax-ai.com in the default browser, then waits for the OS to deliver
 * a `rax://auth?access_token=...&refresh_token=...` deep link back to this
 * Electron instance via the `auth:deep-link` IPC channel.
 *
 * @returns { sessionId, cleanup } — call cleanup() to cancel.
 */
export function startElectronAuthFlow(options: {
    provider?: 'google' | 'github' | 'login';
    onStatusChange?: (
        status: 'opening' | 'polling' | 'success' | 'error' | 'timeout',
        message?: string,
    ) => void;
    /** compat: unused in deep link flow */
    pollInterval?: number;
    timeout?: number;
}): { sessionId: string; cleanup: () => void } {
    const {
        provider = 'login',
        onStatusChange,
        timeout = 300000, // 5 minutes
    } = options;

    const sessionId = generateSessionId();
    let stopped = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    // The web app will redirect the browser to this URL after successful auth.
    const deepLinkCallback = `rax://auth`;

    // Build the URL opened in the system browser.
    let authUrl: string;
    if (provider === 'login') {
        authUrl = `${RAX_WEBSITE_URL}/login?source=electron&session_id=${sessionId}&redirect_to=${encodeURIComponent(deepLinkCallback)}`;
    } else {
        authUrl = `${RAX_WEBSITE_URL}/api/auth/oauth/${provider}?source=electron&session_id=${sessionId}&redirect_to=${encodeURIComponent(deepLinkCallback)}`;
    }

    // ── Deep link handler (called by Electron main via IPC) ─────────────────
    const deepLinkHandler = async (payload: {
        access_token: string | null;
        refresh_token: string | null;
        error: string | null;
    }) => {
        if (stopped) return;
        cleanup(); // stop timeout, remove listener

        if (payload.error) {
            console.error('[ElectronAuth] Deep link error:', payload.error);
            onStatusChange?.('error', payload.error);
            return;
        }

        if (!payload.access_token || !payload.refresh_token) {
            console.error('[ElectronAuth] Deep link missing tokens');
            onStatusChange?.('error', 'Missing authentication tokens');
            return;
        }

        try {
            const supabase = getSupabaseBrowserClient();
            const { error } = await supabase.auth.setSession({
                access_token: payload.access_token,
                refresh_token: payload.refresh_token,
            });

            if (error) {
                console.error('[ElectronAuth] Failed to set session:', error);
                onStatusChange?.('error', 'Failed to set session: ' + error.message);
            } else {
                console.log('[ElectronAuth] Session set successfully via deep link');
                onStatusChange?.('success', 'Signed in successfully!');
            }
        } catch (err: any) {
            console.error('[ElectronAuth] Error setting session:', err);
            onStatusChange?.('error', 'Failed to set session');
        }
    };

    const cleanup = () => {
        stopped = true;
        if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
        }
        const electronAPI = (window as any).electronAPI;
        if (electronAPI?.off) {
            electronAPI.off('auth:deep-link', deepLinkHandler);
        }
    };

    // ── Register deep link listener ─────────────────────────────────────────
    const electronAPI = (window as any).electronAPI;
    if (electronAPI?.on) {
        electronAPI.on('auth:deep-link', deepLinkHandler);
    } else {
        console.warn('[ElectronAuth] electronAPI not available');
    }

    // ── Open browser ────────────────────────────────────────────────────────
    onStatusChange?.('opening', 'Opening browser...');
    openExternalUrl(authUrl);
    onStatusChange?.('polling', 'Waiting for authentication in browser...');

    // ── Timeout ─────────────────────────────────────────────────────────────
    timeoutId = setTimeout(() => {
        if (!stopped) {
            cleanup();
            onStatusChange?.('timeout', 'Sign-in timed out. Please try again.');
        }
    }, timeout);

    return { sessionId, cleanup };
}
