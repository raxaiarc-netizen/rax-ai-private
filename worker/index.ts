/**
 * Multi-Tenant Routing Worker
 * 
 * This Worker handles ALL requests to *.rax-ai.com:
 * - Main domain (rax-ai.com) → Proxies to Cloudflare Pages
 * - Subdomains (*.rax-ai.com) → Serves user apps from KV
 */

import { SubdomainRouter } from '../app/lib/cloudflare/subdomainRouter';

// Initialize subdomain router
const subdomainRouter = new SubdomainRouter();

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    console.log('Worker: Handling request', { hostname: url.hostname, pathname: url.pathname });

    // Check if this is a user app subdomain request
    const isLocalhost = url.hostname === 'localhost' || url.hostname.endsWith('.localhost');

    let isUserAppSubdomain = false;

    if (isLocalhost) {
      // For localhost development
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
      // Route to user app handler
      console.log('Worker: Routing to user app subdomain');
      try {
        return await subdomainRouter.route(request, env);
      } catch (error) {
        console.error('Worker: Subdomain router error:', error);
        return new Response(
          `Error routing to user app\n\nError: ${error instanceof Error ? error.message : 'Unknown error'}\n\nPlease check Worker logs for details.`,
          {
            status: 500,
            headers: { 'Content-Type': 'text/plain' },
          }
        );
      }
    }

    // Otherwise, proxy to Cloudflare Pages (main Rax platform)
    console.log('Worker: Proxying to Cloudflare Pages', {
      path: url.pathname,
      method: request.method,
      hasCookies: request.headers.has('cookie'),
    });

    // Construct Pages URL
    const pagesUrl = new URL(request.url);
    pagesUrl.hostname = env.PAGES_DEPLOYMENT_URL || 'bolt-c6t.pages.dev';

    // Forward the request to Pages with ALL headers including cookies
    const headers = new Headers(request.headers);

    // Log cookie presence for debugging
    const cookies = request.headers.get('cookie');
    if (cookies) {
      console.log('Worker: Forwarding cookies to Pages');
    } else {
      console.log('Worker: No cookies in request');
    }

    const pagesRequest = new Request(pagesUrl, {
      method: request.method,
      headers: headers,
      body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : undefined,
      redirect: 'manual',
    });

    try {
      const response = await fetch(pagesRequest);

      // Add COOP/COEP headers for SharedArrayBuffer support
      const headers = new Headers(response.headers);
      headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
      headers.set('Cross-Origin-Opener-Policy', 'same-origin');

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      console.error('Worker: Error proxying to Pages:', error);
      return new Response(
        `Error loading Rax platform\n\nError: ${error instanceof Error ? error.message : 'Unknown error'}`,
        {
          status: 502,
          headers: { 'Content-Type': 'text/plain' },
        }
      );
    }
  },
};
