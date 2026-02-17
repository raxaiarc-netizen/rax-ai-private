import { useState, useEffect, useRef, useCallback } from 'react';
import { Check, ExternalLink, Loader2, Globe, Shield } from 'lucide-react';
import { OnboardingBackground } from './OnboardingBackground';
import { startElectronAuthFlow } from '~/lib/utils/electron';

/**
 * Auth Slide (Slide 3) — Browser-Based Authentication for Electron
 *
 * Features:
 * - Auto-detects if user is signed in on rax-ai.com
 * - Opens browser for authentication
 * - Syncs account from web to desktop
 * - Clean, modern Electron-native UI
 * - Skip option to continue as guest
 *
 * Fixes:
 * - ✅ Fixed memory leak in auth polling
 * - ✅ Proper cleanup on unmount
 * - ✅ Extended timeout with user notification
 * - ✅ Check localStorage before API call
 */

// ── Constants ──
const AUTH_CHECK_DELAY_MS = 800;
const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 180000; // 3 minutes (extended from 2)
const AUTO_ADVANCE_DELAY_MS = 2000;

interface AuthSlideProps {
    isActive: boolean;
    onNext: () => void;
}

type AuthState = 'checking' | 'signed_out' | 'authenticating' | 'signed_in' | 'timeout';

export function AuthSlide({ isActive, onNext }: AuthSlideProps) {
    const [authState, setAuthState] = useState<AuthState>('checking');
    const [userEmail, setUserEmail] = useState<string | null>(null);
    const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const pollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const autoAdvanceRef = useRef<NodeJS.Timeout | null>(null);

    // Reset state when slide becomes inactive
    useEffect(() => {
        if (!isActive) {
            setAuthState('checking');
            setUserEmail(null);
            // Cleanup all timers and intervals
            if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
            }
            if (pollTimeoutRef.current) {
                clearTimeout(pollTimeoutRef.current);
                pollTimeoutRef.current = null;
            }
            if (autoAdvanceRef.current) {
                clearTimeout(autoAdvanceRef.current);
                autoAdvanceRef.current = null;
            }
        }
    }, [isActive]);

    // Check for existing session when slide becomes active
    useEffect(() => {
        if (!isActive) return;

        const checkAuth = async () => {
            try {
                // First check localStorage for cached auth state
                const cachedAuth = localStorage.getItem('rax_auth_cached');
                if (cachedAuth) {
                    const { email, timestamp } = JSON.parse(cachedAuth);
                    // Use cache if less than 5 minutes old
                    if (Date.now() - timestamp < 300000) {
                        setUserEmail(email);
                        setAuthState('signed_in');
                        return;
                    }
                }

                // Check if user is already authenticated
                const response = await fetch('/api/auth/me', {
                    credentials: 'include',
                });

                if (response.ok) {
                    const data = await response.json() as { user?: { email?: string } };
                    if (data.user?.email) {
                        setUserEmail(data.user.email);
                        setAuthState('signed_in');
                        // Cache the auth state
                        localStorage.setItem('rax_auth_cached', JSON.stringify({
                            email: data.user.email,
                            timestamp: Date.now(),
                        }));
                        return;
                    }
                }

                setAuthState('signed_out');
            } catch (error) {
                console.error('Auth check failed:', error);
                setAuthState('signed_out');
            }
        };

        // Simulate checking with a delay for smooth UX
        const timer = setTimeout(checkAuth, AUTH_CHECK_DELAY_MS);
        return () => clearTimeout(timer);
    }, [isActive]);

    // Ref to hold the cleanup function from startElectronAuthFlow
    const authCleanupRef = useRef<(() => void) | null>(null);

    // Cleanup polling on unmount or when authentication succeeds/times out
    const cleanupPolling = useCallback(() => {
        if (authCleanupRef.current) {
            authCleanupRef.current();
            authCleanupRef.current = null;
        }
        if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
        }
        if (pollTimeoutRef.current) {
            clearTimeout(pollTimeoutRef.current);
            pollTimeoutRef.current = null;
        }
    }, []);

    // Handle browser-based sign in using token exchange
    const handleSignIn = useCallback(() => {
        setAuthState('authenticating');

        // Start the Electron auth flow:
        // 1. Opens rax-ai.com/login?source=electron&session_id=xxx in default browser
        // 2. Polls rax-ai.com/api/auth/electron-token-poll for tokens
        // 3. When tokens arrive, calls supabase.auth.setSession() to sign in locally
        const { cleanup } = startElectronAuthFlow({
            provider: 'login',
            pollInterval: POLL_INTERVAL_MS,
            timeout: POLL_TIMEOUT_MS,
            onStatusChange: (status, message) => {
                switch (status) {
                    case 'success': {
                        // Fetch the user email from the local session
                        fetch('/api/auth/me', { credentials: 'include' })
                            .then(res => res.json())
                            .then((data: any) => {
                                const email = data?.user?.email || 'your account';
                                setUserEmail(email);
                                setAuthState('signed_in');
                                // Cache the auth state
                                localStorage.setItem('rax_auth_cached', JSON.stringify({
                                    email,
                                    timestamp: Date.now(),
                                }));
                            })
                            .catch(() => {
                                // Even if we can't fetch email, the session is set
                                setUserEmail('your account');
                                setAuthState('signed_in');
                            });
                        break;
                    }
                    case 'timeout':
                        setAuthState('timeout');
                        break;
                    case 'error':
                        console.error('[AuthSlide] Auth error:', message);
                        setAuthState('timeout');
                        break;
                }
            },
        });

        authCleanupRef.current = cleanup;
    }, []);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            cleanupPolling();
            if (autoAdvanceRef.current) {
                clearTimeout(autoAdvanceRef.current);
            }
        };
    }, [cleanupPolling]);

    // Auto-advance when signed in
    useEffect(() => {
        if (authState === 'signed_in') {
            autoAdvanceRef.current = setTimeout(() => {
                onNext();
            }, AUTO_ADVANCE_DELAY_MS);
            return () => {
                if (autoAdvanceRef.current) {
                    clearTimeout(autoAdvanceRef.current);
                }
            };
        }
    }, [authState, onNext]);

    // Retry after timeout
    const handleRetry = useCallback(() => {
        setAuthState('signed_out');
    }, []);

    return (
        <div className={`onboarding-slide ${isActive ? 'active' : ''}`}>
            {/* ── Shared Background ── */}
            <OnboardingBackground isActive={isActive} />

            {/* ── Main Content ── */}
            <div className="electron-auth-content">
                {/* Logo & Icon */}
                <div className={`electron-auth-icon ${isActive ? 'visible' : ''}`}>
                    {authState === 'checking' && (
                        <div className="electron-auth-icon-spinner">
                            <Loader2 size={48} className="animate-spin" />
                        </div>
                    )}
                    {authState === 'signed_out' && (
                        <div className="electron-auth-icon-shield">
                            <Shield size={48} />
                        </div>
                    )}
                    {authState === 'authenticating' && (
                        <div className="electron-auth-icon-globe">
                            <Globe size={48} />
                            <div className="electron-auth-pulse" />
                        </div>
                    )}
                    {authState === 'signed_in' && (
                        <div className="electron-auth-icon-check">
                            <Check size={48} />
                        </div>
                    )}
                    {authState === 'timeout' && (
                        <div className="electron-auth-icon-shield">
                            <Shield size={48} />
                        </div>
                    )}
                </div>

                {/* Title & Description */}
                <div className={`electron-auth-header ${isActive ? 'visible' : ''}`}>
                    <h2 className="electron-auth-title">
                        {authState === 'checking' && 'Checking your account...'}
                        {authState === 'signed_out' && 'Connect Your Account'}
                        {authState === 'authenticating' && 'Sign in via Browser'}
                        {authState === 'signed_in' && 'Welcome Back!'}
                        {authState === 'timeout' && 'Authentication Timed Out'}
                    </h2>
                    <p className="electron-auth-subtitle">
                        {authState === 'checking' && 'Looking for your Rax AI account'}
                        {authState === 'signed_out' && 'Sync your Rax AI account to access all features'}
                        {authState === 'authenticating' && 'Complete sign in in your browser, then return here'}
                        {authState === 'signed_in' && userEmail}
                        {authState === 'timeout' && 'Authentication took too long. Please try again.'}
                    </p>
                </div>

                {/* Action Buttons */}
                <div className={`electron-auth-actions ${isActive ? 'visible' : ''}`}>
                    {authState === 'signed_out' && (
                        <>
                            <button
                                type="button"
                                onClick={handleSignIn}
                                className="electron-auth-btn electron-auth-btn--primary"
                            >
                                <ExternalLink size={18} />
                                <span>Sign in with Browser</span>
                            </button>
                            <p className="electron-auth-hint">
                                Opens rax-ai.com in your browser
                            </p>
                        </>
                    )}

                    {authState === 'authenticating' && (
                        <>
                            <div className="electron-auth-waiting">
                                <Loader2 size={20} className="animate-spin" />
                                <span>Waiting for browser authentication...</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    cleanupPolling();
                                    setAuthState('signed_out');
                                }}
                                className="electron-auth-btn electron-auth-btn--secondary"
                            >
                                Cancel
                            </button>
                        </>
                    )}

                    {authState === 'signed_in' && (
                        <div className="electron-auth-success">
                            <Check size={20} />
                            <span>Account connected successfully</span>
                        </div>
                    )}

                    {authState === 'timeout' && (
                        <>
                            <button
                                type="button"
                                onClick={handleRetry}
                                className="electron-auth-btn electron-auth-btn--primary"
                            >
                                <ExternalLink size={18} />
                                <span>Try Again</span>
                            </button>
                            <p className="electron-auth-hint">
                                Make sure you complete sign in within 3 minutes
                            </p>
                        </>
                    )}
                </div>

                {/* Features List */}
                {authState === 'signed_out' && (
                    <div className={`electron-auth-features ${isActive ? 'visible' : ''}`}>
                        <div className="electron-auth-feature">
                            <div className="electron-auth-feature-icon">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                    <circle cx="12" cy="7" r="4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </div>
                            <span>Sync projects across devices</span>
                        </div>
                        <div className="electron-auth-feature">
                            <div className="electron-auth-feature-icon">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                                    <path d="M12 2v20M2 12h20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </div>
                            <span>Access premium AI models</span>
                        </div>
                        <div className="electron-auth-feature">
                            <div className="electron-auth-feature-icon">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </div>
                            <span>Secure cloud backups</span>
                        </div>
                    </div>
                )}

                {/* Skip / Continue as Guest */}
                {(authState === 'signed_out' || authState === 'authenticating' || authState === 'timeout') && (
                    <div className={`electron-auth-skip ${isActive ? 'visible' : ''}`}>
                        <button type="button" onClick={onNext} className="electron-auth-skip-btn">
                            Continue as Guest
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                                <path
                                    d="M5 12h14M12 5l7 7-7 7"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                />
                            </svg>
                        </button>
                        <p className="electron-auth-skip-hint">
                            You can sign in later from settings
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
