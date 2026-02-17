import { useEffect, useState, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { chatStore } from '~/lib/stores/chat';
import { ProfileCard, ProfileCardSkeleton } from './ProfileCard.client';
import { useAuth } from '~/lib/hooks/useAuth';
import { isElectronApp, startElectronAuthFlow, navigateForAuth } from '~/lib/utils/electron';

interface User {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  credits_daily: number;
  credits_purchased: number;
  credits_total: number;
  period_start_total?: number;
  subscription_tier?: string;
}

export function AuthButton() {
  const [user, setUser] = useState<User | null>(null);
  const [previousUserId, setPreviousUserId] = useState<string | null>(null);
  const [isLoadingUserData, setIsLoadingUserData] = useState(false);
  const [electronAuthStatus, setElectronAuthStatus] = useState<string | null>(null);
  const [, forceUpdate] = useState({});
  const chatStarted = useStore(chatStore).started;
  const authCleanupRef = useRef<(() => void) | null>(null);

  // Use Supabase authentication
  const { user: authUser, isLoading: authLoading, logout: authLogout } = useAuth();

  // Cleanup auth flow on unmount
  useEffect(() => {
    return () => {
      if (authCleanupRef.current) {
        authCleanupRef.current();
      }
    };
  }, []);

  // Force re-render on navigation
  const triggerUpdate = () => forceUpdate({});

  // Listen for navigation changes
  useEffect(() => {
    // Listen for navigation changes (browser back/forward)
    const handlePopState = () => {
      triggerUpdate();
    };

    // Listen for pushState/replaceState (client-side navigation)
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function (...args) {
      originalPushState.apply(history, args);
      triggerUpdate();
    };

    history.replaceState = function (...args) {
      originalReplaceState.apply(history, args);
      triggerUpdate();
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      history.pushState = originalPushState;
      history.replaceState = originalReplaceState;
    };
  }, []);

  // Fetch extended user data (credits, etc.) when authenticated
  useEffect(() => {
    if (authUser) {
      fetchExtendedUserData();

      // Refresh user data every 5 minutes to keep credits up to date
      const interval = setInterval(fetchExtendedUserData, 5 * 60 * 1000);

      return () => {
        clearInterval(interval);
      };
    } else {
      setUser(null);
      setPreviousUserId(null);
      setIsLoadingUserData(false);
    }
  }, [authUser]);

  const fetchExtendedUserData = async () => {
    // Set loading state when fetching user data
    setIsLoadingUserData(true);

    try {
      const response = await fetch('/api/auth/me');

      if (response.ok) {
        const data = (await response.json()) as { user: User };

        // Clear previous user data if switching accounts
        if (previousUserId && previousUserId !== data.user.id) {
          setUser(null);
          await new Promise(resolve => setTimeout(resolve, 100));
        }

        setUser(data.user);
        setPreviousUserId(data.user.id);
      } else {
        // If extended data fails, use basic auth user data
        if (authUser) {
          setUser({
            id: authUser.id,
            email: authUser.email,
            name: authUser.name,
            avatar_url: authUser.avatar_url,
            credits_daily: 0,
            credits_purchased: 0,
            credits_total: 0,
          });
        }
      }
    } catch (error) {
      console.error('Failed to fetch extended user data:', error);
      // Fall back to basic auth user data
      if (authUser) {
        setUser({
          id: authUser.id,
          email: authUser.email,
          name: authUser.name,
          avatar_url: authUser.avatar_url,
          credits_daily: 0,
          credits_purchased: 0,
          credits_total: 0,
        });
      }
    } finally {
      // Always clear loading state when done
      setIsLoadingUserData(false);
    }
  };

  const handleLogout = async () => {
    // Clear local user data immediately
    setUser(null);
    setPreviousUserId(null);
    setIsLoadingUserData(false);

    // Call Supabase logout
    await authLogout();
  };

  /**
   * Handle Sign In / Sign Up button clicks.
   * In Electron: starts the full auth flow (browser + token polling).
   * In Web: navigates to the auth page normally.
   */
  const handleAuthClick = (path: '/login' | '/signup') => {
    if (isElectronApp()) {
      // Cancel any previous auth flow
      if (authCleanupRef.current) {
        authCleanupRef.current();
      }

      setElectronAuthStatus('Opening browser...');

      const { cleanup } = startElectronAuthFlow({
        provider: 'login',
        onStatusChange: (status, message) => {
          switch (status) {
            case 'opening':
              setElectronAuthStatus('Opening browser...');
              break;
            case 'polling':
              setElectronAuthStatus('Waiting for sign-in...');
              break;
            case 'success':
              setElectronAuthStatus(null);
              // Force page reload to pick up new auth state
              window.location.reload();
              break;
            case 'timeout':
              setElectronAuthStatus(null);
              break;
            case 'error':
              setElectronAuthStatus(null);
              break;
          }
        },
      });

      authCleanupRef.current = cleanup;
    } else {
      navigateForAuth(path);
    }
  };

  // Check pathname directly in render for instant updates
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
  const onHomePage = currentPath === '/';
  const shouldShow = onHomePage && !chatStarted;

  // Show skeleton while loading auth OR while loading user data
  if ((authLoading || (authUser && isLoadingUserData)) && shouldShow) {
    return <ProfileCardSkeleton />;
  }

  // Only show profile card on home page when user is authenticated and chat hasn't started
  if (user && shouldShow) {
    return <ProfileCard user={user} onLogout={handleLogout} />;
  }

  // Show buttons only on home page when user is NOT authenticated and chat hasn't started
  if (shouldShow && !authUser && !authLoading) {
    return (
      <div className="flex items-center gap-2">
        {electronAuthStatus ? (
          <span className="text-xs text-white/60 animate-pulse">{electronAuthStatus}</span>
        ) : (
          <>
            <button
              onClick={() => handleAuthClick('/login')}
              className="inline-flex items-center justify-center whitespace-nowrap rounded-lg transition-all shrink-0 outline-none border-none h-7 px-3 gap-1 text-sm font-medium bg-white/12 text-white/95 hover:bg-white/16 active:bg-white/16 cursor-pointer"
            >
              Sign in
            </button>
            <button
              onClick={() => handleAuthClick('/signup')}
              className="inline-flex items-center justify-center whitespace-nowrap rounded-lg transition-all shrink-0 outline-none border-none h-7 px-3 gap-1 text-sm font-medium bg-white text-gray-950 hover:bg-white/80 active:bg-white/80 cursor-pointer"
            >
              Sign up
            </button>
          </>
        )}
      </div>
    );
  }

  // Don't show anything on other pages
  return null;
}
