import { json, type MetaFunction, type LoaderFunctionArgs } from '@remix-run/cloudflare';
import { ClientOnly } from 'remix-utils/client-only';
import { useStore } from '@nanostores/react';
import { Suspense, lazy, useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { BaseChat } from '~/components/chat/BaseChat';
import { Chat } from '~/components/chat/Chat.client';
import { Header } from '~/components/header/Header';
import { chatStore } from '~/lib/stores/chat';
import { createSupabaseServerClient } from '~/lib/supabase/client.server';
import { getAuthenticatedUser } from '~/lib/supabase/auth';
import { WorkbenchLoadingScreen } from '~/components/workbench/WorkbenchLoadingScreen';
import { workbenchReadyState } from '~/lib/stores/workbenchReady';

// PERFORMANCE: Lazy load StarfieldBackground - it's heavy and not critical for initial render
const StarfieldBackground = lazy(() =>
  import('~/components/ui/StarfieldBackground').then(module => ({
    default: module.StarfieldBackground
  }))
);

export const meta: MetaFunction = () => {
  return [{ title: 'Rax' }, { name: 'description', content: 'Talk with Rax, an expert AI assistant' }];
};

// OPTIMIZED: Add cache headers to the loader
export const loader = async ({ request, context }: LoaderFunctionArgs) => {
  const env = context.cloudflare.env as any;

  // Optional: Check authentication but don't redirect (Supabase)
  let user = null;
  try {
    const { supabase, headers } = createSupabaseServerClient(request, env);
    const authData = await getAuthenticatedUser(supabase);
    if (authData) {
      user = authData.user;
    }

    return json(
      { user },
      {
        headers: {
          ...Object.fromEntries(headers),
          'Cache-Control': 'private, max-age=0, must-revalidate',
        },
      }
    );
  } catch (error) {
    console.error('Auth check failed:', error);
    return json(
      { user: null },
      {
        headers: {
          'Cache-Control': 'private, max-age=0, must-revalidate',
        },
      }
    );
  }
};

// PERFORMANCE: Clean loading screen with just the Rax logo centered
const LoadingSkeleton = () => (
  <div className="flex items-center justify-center h-full w-full relative bg-black">
    {/* Starfield-like background during loading */}
    <div className="absolute inset-0 bg-gradient-to-b from-black via-gray-900 to-black">
      <div className="absolute inset-0 opacity-20">
        {[...Array(20)].map((_, i) => (
          <div
            key={i}
            className="absolute rounded-full bg-white"
            style={{
              width: Math.random() * 2 + 1 + 'px',
              height: Math.random() * 2 + 1 + 'px',
              top: Math.random() * 100 + '%',
              left: Math.random() * 100 + '%',
              animation: `pulse ${Math.random() * 3 + 2}s infinite`,
            }}
          />
        ))}
      </div>
    </div>
    {/* Rax logo centered */}
    <img
      src="/ai.v2.png"
      alt="Rax"
      className="relative z-10 w-32 h-auto animate-pulse"
      style={{ animation: 'pulse 2s ease-in-out infinite' }}
    />
  </div>
);

/**
 * Landing page component for Rax
 * OPTIMIZED: Deferred loading of heavy components with loading skeleton
 */
export default function Index() {
  const { started: chatStarted } = useStore(chatStore);
  const [showBackground, setShowBackground] = useState(false);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [isHydrated, setIsHydrated] = useState(false);
  const readyState = useStore(workbenchReadyState);

  // PERFORMANCE: Improved loading sequence to eliminate black screen
  useEffect(() => {
    // Mark as hydrated immediately
    setIsHydrated(true);

    // PERFORMANCE: Prefetch templates in background so "Browse Templates" loads instantly
    import('~/lib/services/templateCacheClient').then(({ prefetchTemplates }) => {
      prefetchTemplates();
    });

    // Load background after a brief delay for smooth transition
    const bgTimer = setTimeout(() => setShowBackground(true), 150);

    // Show main content after ensuring smooth initial paint
    const loadTimer = setTimeout(() => setIsInitialLoad(false), 300);

    return () => {
      clearTimeout(bgTimer);
      clearTimeout(loadTimer);
    };
  }, []);

  // Apply overflow hidden to body for chat interface
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    document.body.style.height = '100%';
    document.documentElement.style.height = '100%';

    return () => {
      document.body.style.overflow = '';
      document.body.style.height = '';
      document.documentElement.style.height = '';
    };
  }, []);

  // PERFORMANCE: Show skeleton during SSR and initial hydration
  if (!isHydrated || isInitialLoad) {
    return <LoadingSkeleton />;
  }

  return (
    <div className="flex flex-col h-full w-full relative">
      {/* Full-screen loading when user sends first message */}
      <AnimatePresence>
        {readyState.showFullScreenLoading && <WorkbenchLoadingScreen />}
      </AnimatePresence>

      {showBackground && (
        <div className={chatStarted ? 'opacity-0 pointer-events-none' : 'opacity-100'} style={{ transition: 'opacity 0.5s ease-out' }}>
          <Suspense fallback={<div />}>
            <StarfieldBackground />
          </Suspense>
        </div>
      )}
      <div className="relative z-10 flex flex-col h-full w-full" style={{ backgroundColor: chatStarted ? '#191a1a' : undefined, paddingTop: 'var(--header-height)' }}>
        <Header />
        <ClientOnly fallback={<BaseChat />}>{() => <Chat />}</ClientOnly>
      </div>
    </div>
  );
}
