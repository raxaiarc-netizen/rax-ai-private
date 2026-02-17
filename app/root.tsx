import { useStore } from '@nanostores/react';
import type { LinksFunction, LoaderFunctionArgs } from '@remix-run/cloudflare';
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData } from '@remix-run/react';
import tailwindReset from '@unocss/reset/tailwind-compat.css?url';
import { themeStore } from './lib/stores/theme';
import { stripIndents } from './utils/stripIndent';
import { createHead } from 'remix-island';
import { useEffect, useState } from 'react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { ClientOnly } from 'remix-utils/client-only';

import reactToastifyStyles from 'react-toastify/dist/ReactToastify.css?url';
import globalStyles from './styles/index.scss?url';

import 'virtual:uno.css';

// Loader to expose environment variables to the client
export async function loader({ context }: LoaderFunctionArgs) {
  const env = context.cloudflare.env as any;
  
  return {
    ENV: {
      // Only expose public/safe environment variables to the client
      SUPABASE_URL: env.SUPABASE_URL,
      SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
      // Note: NEVER expose SUPABASE_SERVICE_ROLE_KEY to the client (server-only)
    },
  };
}

export const links: LinksFunction = () => [
  {
    rel: 'icon',
    href: '/favicon.png',
    type: 'image/png',
  },
  {
    rel: 'apple-touch-icon',
    href: '/apple-touch-icon.png',
  },
  {
    rel: 'apple-touch-icon-precomposed',
    href: '/apple-touch-icon-precomposed.png',
  },
  // PERFORMANCE: DNS Prefetch for external resources
  {
    rel: 'dns-prefetch',
    href: 'https://fonts.googleapis.com',
  },
  {
    rel: 'dns-prefetch',
    href: 'https://fonts.gstatic.com',
  },
  // PERFORMANCE: Preconnect to critical origins early
  {
    rel: 'preconnect',
    href: 'https://fonts.googleapis.com',
  },
  {
    rel: 'preconnect',
    href: 'https://fonts.gstatic.com',
    crossOrigin: 'anonymous',
  },
  // PERFORMANCE: Preload critical CSS to avoid render blocking
  { rel: 'preload', href: globalStyles, as: 'style' },
  { rel: 'preload', href: tailwindReset, as: 'style' },
  // PERFORMANCE: Load critical CSS first
  { rel: 'stylesheet', href: tailwindReset },
  { rel: 'stylesheet', href: globalStyles },
  // Load toast styles immediately to prevent unstyled toasts
  { rel: 'stylesheet', href: reactToastifyStyles },
  // PERFORMANCE: Load fonts with font-display: swap for faster initial render
  {
    rel: 'preload',
    href: 'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap',
    as: 'style',
  },
  {
    rel: 'stylesheet',
    href: 'https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&display=swap',
  },
];

const inlineThemeCode = stripIndents`
  setTutorialKitTheme();

  function setTutorialKitTheme() {
    // Always set dark theme
    const theme = 'dark';
    localStorage.setItem('rax_theme', theme);
    document.querySelector('html')?.setAttribute('data-theme', theme);
  }
`;

export const Head = createHead(() => {
  const data = useLoaderData<typeof loader>();
  
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <Meta />
      <Links />
      {/* Expose environment variables to client-side code */}
      <script
        dangerouslySetInnerHTML={{
          __html: `window.ENV = ${JSON.stringify(data?.ENV || {})};`,
        }}
      />
      <style dangerouslySetInnerHTML={{ __html: `
        /* PERFORMANCE: Critical inline CSS for instant black background */
        html, body, #root {
          background-color: #000000 !important;
          margin: 0;
          padding: 0;
          width: 100%;
        }
        html {
          background: #000000 !important;
        }
        body {
          background: #000000 !important;
        }
        /* Prevent white flash during page transitions */
        body::before {
          content: '';
          position: fixed;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          background: #000000;
          z-index: -1;
          pointer-events: none;
        }
        /* Loading animation for skeleton */
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        /* Prevent layout shift */
        * {
          box-sizing: border-box;
        }
      ` }} />
      <script dangerouslySetInnerHTML={{ __html: inlineThemeCode }} />
    </>
  );
});

export function Layout({ children }: { children: React.ReactNode }) {
  const theme = useStore(themeStore);

  useEffect(() => {
    document.querySelector('html')?.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <>
      <ClientOnly>{() => <DndProvider backend={HTML5Backend}>{children}</DndProvider>}</ClientOnly>
      <ScrollRestoration />
      <Scripts />
    </>
  );
}

import { logStore } from './lib/stores/logs';
import { AuthProvider } from './lib/hooks/useAuth';
import { setupMonacoWorkers } from './utils/monacoWorkers';

export default function App() {
  const theme = useStore(themeStore);

  useEffect(() => {
    // Initialize Monaco Editor workers
    setupMonacoWorkers();
    
    logStore.logSystem('Application initialized', {
      theme,
      platform: navigator.platform,
      userAgent: navigator.userAgent,
      timestamp: new Date().toISOString(),
    });

    // OPTIMIZED: Defer debug logger initialization to after page is interactive
    // This prevents blocking the initial render
    const timeoutId = setTimeout(() => {
      import('./utils/debugLogger')
        .then(({ debugLogger }) => {
          /*
           * The debug logger initializes itself and starts disabled by default
           * It will only start capturing when enableDebugMode() is called
           */
          const status = debugLogger.getStatus();
          logStore.logSystem('Debug logging ready', {
            initialized: status.initialized,
            capturing: status.capturing,
            enabled: status.enabled,
          });
        })
        .catch((error) => {
          logStore.logError('Failed to initialize debug logging', error);
        });
    }, 2000); // Wait 2 seconds after page load

    return () => clearTimeout(timeoutId);
  }, []);

  return (
    <Layout>
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    </Layout>
  );
}
