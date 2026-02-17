import type { ServerBuild } from '@remix-run/cloudflare';
import { createPagesFunctionHandler } from '@remix-run/cloudflare-pages';
import { SubdomainRouter } from '../app/lib/cloudflare/subdomainRouter';

// Initialize subdomain router for user app requests
const subdomainRouter = new SubdomainRouter();

export const onRequest: PagesFunction = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);
  
  // Check if this is a user app subdomain request
  // User apps have subdomains (e.g., app123.rax-ai.com or app123.localhost:5173)
  // Platform requests go to base domain (e.g., rax-ai.com, www.rax-ai.com, or localhost:5173)
  const isLocalhost = url.hostname === 'localhost' || url.hostname.endsWith('.localhost');
  
  let isUserAppSubdomain = false;
  
  if (isLocalhost) {
    // For localhost development: treat any subdomain.localhost as user app
    // e.g., myapp.localhost:5173 is a user app, localhost:5173 is platform
    isUserAppSubdomain = url.hostname.includes('.') && url.hostname !== 'localhost';
  } else if (env.USER_APPS_DOMAIN) {
    // For production: check against USER_APPS_DOMAIN
    isUserAppSubdomain = 
      url.hostname.includes('.') && 
      url.hostname !== env.USER_APPS_DOMAIN &&
      url.hostname !== `www.${env.USER_APPS_DOMAIN}` &&
      url.hostname.endsWith(`.${env.USER_APPS_DOMAIN}`);
  }
  
  if (isUserAppSubdomain) {
    // Route to user app handler via SubdomainRouter
    try {
      return await subdomainRouter.route(request, env);
    } catch (error) {
      console.error('Subdomain router error:', error);
      return new Response(
        JSON.stringify({ 
          error: 'Failed to route user app request',
          message: error instanceof Error ? error.message : 'Unknown error',
        }),
        { 
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }
  }
  
  // Otherwise handle Rax platform routes (existing Remix app)
  const serverBuild = (await import('../build/server')) as unknown as ServerBuild;

  const handler = createPagesFunctionHandler({
    build: serverBuild,
  });

  const response = await handler(context);
  
  // Add COOP/COEP headers for SharedArrayBuffer support
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};
