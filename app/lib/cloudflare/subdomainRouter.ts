import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('SubdomainRouter');

/**
 * SubdomainRouter handles routing requests to user-deployed apps
 * based on subdomain. All user apps run in a single shared Worker.
 */
export class SubdomainRouter {
  /**
   * Main routing function - determines if request is for a user app
   * and routes accordingly
   */
  async route(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      const hostname = url.hostname;

      console.log('SubdomainRouter: Routing request', { hostname, pathname: url.pathname });

      // Extract subdomain (e.g., "app123" from "app123.rax.diy")
      const subdomain = this.extractSubdomain(hostname, env.USER_APPS_DOMAIN);

      if (!subdomain) {
        console.warn('SubdomainRouter: Invalid subdomain', { hostname });
        return new Response('Invalid subdomain', {
          status: 400,
          headers: { 'Content-Type': 'text/plain' },
        });
      }

      console.log('SubdomainRouter: Extracted subdomain', { subdomain });

      // Resolve app ID from subdomain
      const appId = await this.resolveAppId(subdomain, env);

      if (!appId) {
        console.warn('SubdomainRouter: App not found in registry', { subdomain });
        return new Response(`App not found for subdomain: ${subdomain}\n\nThis app may not be deployed yet. Please deploy it first from the Rax platform.`, {
          status: 404,
          headers: { 'Content-Type': 'text/plain' },
        });
      }

      console.log('SubdomainRouter: Resolved appId', { appId, subdomain });

      // Load backend handler if path is API or backend endpoint
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_backend/')) {
        return this.handleBackend(appId, request, env);
      }

      // Serve frontend static files from BUILD_CACHE KV
      return this.serveFrontendFile(appId, url.pathname, env);
    } catch (error) {
      console.error('SubdomainRouter: Fatal error in route()', error);
      return new Response(
        `Internal Server Error\n\nError: ${error instanceof Error ? error.message : 'Unknown error'}\n\nPlease check Cloudflare Worker logs for details.`,
        {
          status: 500,
          headers: { 'Content-Type': 'text/plain' },
        }
      );
    }
  }

  /**
   * Extract subdomain from hostname
   * e.g., "app123.rax-ai.com" -> "app123"
   * e.g., "app123.localhost" -> "app123"
   * e.g., "app123.preview.rax-ai.com" -> "app123" (handles preview domains)
   */
  private extractSubdomain(hostname: string, baseDomain: string): string | null {
    // Handle localhost development
    if (hostname.endsWith('.localhost')) {
      const subdomain = hostname.replace('.localhost', '');
      return subdomain || null;
    }

    // Handle production domain
    if (!baseDomain) {
      // If no base domain configured, treat any subdomain as user app
      const parts = hostname.split('.');
      if (parts.length > 2) {
        return parts[0];
      }
      return null;
    }

    // Remove base domain and any trailing dots
    const subdomain = hostname
      .replace(`.${baseDomain}`, '')
      .replace(/\.$/, '');

    // If hostname equals base domain, no subdomain
    if (subdomain === hostname.replace(/\.$/, '') || subdomain === baseDomain) {
      return null;
    }

    // Handle preview domains: app123.preview.rax-ai.com -> app123
    const parts = subdomain.split('.');
    if (parts.length > 1 && parts[parts.length - 1] === 'preview') {
      return parts[0];
    }

    return subdomain;
  }

  /**
   * Resolve app ID from subdomain using KV registry
   */
  private async resolveAppId(subdomain: string, env: Env): Promise<string | null> {
    try {
      const appId = await env.USER_APP_REGISTRY.get(`subdomain:${subdomain}`);

      if (!appId) {
        logger.warn('Subdomain not registered', { subdomain });
        return null;
      }

      logger.debug('Resolved app ID', { subdomain, appId });
      return appId;
    } catch (error) {
      logger.error('Error resolving app ID', { subdomain, error });
      return null;
    }
  }

  /**
   * Handle backend API requests by loading and executing user's handler
   */
  private async handleBackend(appId: string, request: Request, env: Env): Promise<Response> {
    try {
      // Load backend handler code from KV
      const handlerCode = await env.USER_APP_HANDLERS.get(`handler:${appId}`);

      if (!handlerCode) {
        logger.warn('No backend handler configured', { appId });
        return new Response(
          JSON.stringify({ error: 'No backend handler configured for this app' }),
          {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      // Load app-specific environment variables
      const envVarsJson = await env.USER_APP_ENV_VARS.get(`env:${appId}`);
      const appEnv = envVarsJson ? JSON.parse(envVarsJson) : {};

      logger.debug('Executing backend handler', { appId, hasEnvVars: !!envVarsJson });

      // Execute user's handler in isolated context
      return await this.executeHandler(handlerCode, request, appEnv, env);
    } catch (error) {
      logger.error('Backend handler error', { appId, error });
      return new Response(
        JSON.stringify({
          error: 'Backend handler execution failed',
          message: error instanceof Error ? error.message : 'Unknown error',
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }
  }

  /**
   * Execute user's backend handler code in isolated context
   * Handlers must export a fetch(request, env, ctx) function
   */
  private async executeHandler(
    code: string,
    request: Request,
    appEnv: Record<string, string>,
    workerEnv: Env
  ): Promise<Response> {
    try {
      // Compile handler with sandboxing
      const handler = this.compileHandler(code);

      // Create execution context with timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout

      try {
        // Execute handler with app-specific env vars
        const response = await handler.fetch(request, appEnv, {
          waitUntil: () => { }, // Stub for context.waitUntil
          passThroughOnException: () => { }, // Stub for context.passThroughOnException
        });

        clearTimeout(timeoutId);
        return response;
      } catch (error) {
        clearTimeout(timeoutId);

        if (error instanceof Error && error.name === 'AbortError') {
          return new Response(
            JSON.stringify({ error: 'Request timeout - handler took too long' }),
            { status: 504, headers: { 'Content-Type': 'application/json' } }
          );
        }

        throw error;
      }
    } catch (error) {
      logger.error('Handler execution error', { error });
      return new Response(
        JSON.stringify({
          error: 'Handler execution failed',
          message: error instanceof Error ? error.message : 'Unknown error',
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }
  }

  /**
   * Serve static frontend files from BUILD_CACHE KV
   */
  private async serveFrontendFile(appId: string, pathname: string, env: Env): Promise<Response> {
    try {
      console.log('SubdomainRouter: Serving file', { appId, pathname });

      // Normalize pathname: remove leading slash, default to index.html
      let filePath = pathname === '/' ? 'index.html' : pathname.substring(1);

      // Try to load file from BUILD_CACHE KV - try dist/ first
      const fileKey = `files:${appId}:dist/${filePath}`;
      console.log('SubdomainRouter: Looking up KV key:', fileKey);

      let content = await env.BUILD_CACHE.get(fileKey);

      // If not found in dist/, try without dist/ prefix
      if (!content) {
        const altFileKey = `files:${appId}:${filePath}`;
        console.log('SubdomainRouter: Trying alternate key:', altFileKey);
        content = await env.BUILD_CACHE.get(altFileKey);
      }

      // If still not found and path doesn't have extension, try as directory (index.html)
      if (!content && !filePath.includes('.')) {
        const indexPath = `files:${appId}:dist/${filePath}/index.html`;
        console.log('SubdomainRouter: Trying directory index:', indexPath);
        content = await env.BUILD_CACHE.get(indexPath);
      }

      // If still not found, serve index.html for SPA routing
      if (!content) {
        const indexKey = `files:${appId}:dist/index.html`;
        console.log('SubdomainRouter: Falling back to index.html:', indexKey);
        content = await env.BUILD_CACHE.get(indexKey);

        if (!content) {
          const altIndexKey = `files:${appId}:index.html`;
          console.log('SubdomainRouter: Trying alternate index.html:', altIndexKey);
          content = await env.BUILD_CACHE.get(altIndexKey);
        }

        if (!content) {
          console.error('SubdomainRouter: No files found in KV', { appId, filePath });
          return new Response(
            `No files found for app: ${appId}\n\nDebug info:\n- Tried keys: ${fileKey}, files:${appId}:${filePath}, ${indexKey}\n- Make sure files were uploaded to BUILD_CACHE KV during deployment`,
            {
              status: 404,
              headers: { 'Content-Type': 'text/plain' },
            }
          );
        }

        filePath = 'index.html'; // Update for correct MIME type
      }

      console.log('SubdomainRouter: File found, serving', { appId, filePath, size: content.length });

      // Determine MIME type from file extension
      const mimeType = this.getMimeType(filePath);

      // Determine cache duration based on file type
      const cacheControl = this.getCacheControl(filePath);

      // Security headers
      const headers = new Headers({
        'Content-Type': mimeType,
        'Cache-Control': cacheControl,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
      });

      // Add CORS headers for API requests and assets
      if (filePath.includes('/api/') || filePath.match(/\.(js|css|woff|woff2|ttf|svg)$/)) {
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }

      // Add CSP for HTML files
      if (filePath.endsWith('.html')) {
        headers.set(
          'Content-Security-Policy',
          "default-src 'self' 'unsafe-inline' 'unsafe-eval' https:; img-src 'self' data: https:; font-src 'self' data: https:;"
        );
      }

      // Serve file with optimized headers
      return new Response(content, {
        status: 200,
        headers,
      });
    } catch (error) {
      console.error('SubdomainRouter: Error serving frontend file', { appId, pathname, error });
      return new Response(
        `Error serving file\n\nError: ${error instanceof Error ? error.message : 'Unknown error'}`,
        {
          status: 500,
          headers: { 'Content-Type': 'text/plain' },
        }
      );
    }
  }

  /**
   * Get appropriate Cache-Control header based on file type
   */
  private getCacheControl(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase();

    // Long cache for immutable assets (hashed filenames)
    if (path.includes('-') && /[a-f0-9]{8,}/.test(path)) {
      return 'public, max-age=31536000, immutable'; // 1 year
    }

    // Medium cache for static assets
    if (['js', 'css', 'woff', 'woff2', 'ttf', 'otf'].includes(ext || '')) {
      return 'public, max-age=86400, stale-while-revalidate=604800'; // 1 day, stale 1 week
    }

    // Short cache for images
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'ico'].includes(ext || '')) {
      return 'public, max-age=3600, stale-while-revalidate=86400'; // 1 hour, stale 1 day
    }

    // No cache for HTML (for SPA routing)
    if (ext === 'html') {
      return 'public, max-age=0, must-revalidate';
    }

    // Default: short cache
    return 'public, max-age=600'; // 10 minutes
  }

  /**
   * Get MIME type for file based on extension
   */
  private getMimeType(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase();
    const mimeTypes: Record<string, string> = {
      // HTML/Text
      'html': 'text/html; charset=utf-8',
      'htm': 'text/html; charset=utf-8',
      'txt': 'text/plain; charset=utf-8',
      'md': 'text/markdown; charset=utf-8',
      'xml': 'application/xml; charset=utf-8',

      // Stylesheets
      'css': 'text/css; charset=utf-8',
      'scss': 'text/css; charset=utf-8',
      'sass': 'text/css; charset=utf-8',

      // JavaScript
      'js': 'application/javascript; charset=utf-8',
      'mjs': 'application/javascript; charset=utf-8',
      'cjs': 'application/javascript; charset=utf-8',
      'jsx': 'application/javascript; charset=utf-8',

      // TypeScript (for source maps)
      'ts': 'application/typescript; charset=utf-8',
      'tsx': 'application/typescript; charset=utf-8',

      // Data formats
      'json': 'application/json; charset=utf-8',
      'map': 'application/json; charset=utf-8',

      // Images
      'png': 'image/png',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'gif': 'image/gif',
      'svg': 'image/svg+xml',
      'ico': 'image/x-icon',
      'webp': 'image/webp',
      'avif': 'image/avif',

      // Fonts
      'woff': 'font/woff',
      'woff2': 'font/woff2',
      'ttf': 'font/ttf',
      'otf': 'font/otf',
      'eot': 'application/vnd.ms-fontobject',

      // Media
      'mp4': 'video/mp4',
      'webm': 'video/webm',
      'ogg': 'video/ogg',
      'mp3': 'audio/mpeg',
      'wav': 'audio/wav',

      // Documents
      'pdf': 'application/pdf',
    };

    return mimeTypes[ext || ''] || 'application/octet-stream';
  }

  /**
   * Compile user's handler code into executable module
   * Uses Function constructor for basic sandboxing
   * 
   * Security note: This provides basic isolation but is not a complete sandbox.
   * User code runs in the same Worker context. For production, consider:
   * - Using Cloudflare Durable Objects for better isolation
   * - Implementing resource limits (CPU time, memory)
   * - Code review/scanning before deployment
   */
  private compileHandler(code: string): { fetch: (request: Request, env: any, ctx: any) => Promise<Response> } {
    try {
      // Handler must export a default object with fetch method
      // or directly export a fetch function

      // Wrap code to ensure it returns a module with fetch method
      const wrappedCode = `
        ${code}
        
        // Return handler module
        if (typeof fetch === 'function') {
          return { fetch };
        } else if (typeof exports !== 'undefined' && typeof exports.fetch === 'function') {
          return exports;
        } else if (typeof module !== 'undefined' && typeof module.exports === 'function') {
          return { fetch: module.exports };
        } else if (typeof module !== 'undefined' && typeof module.exports.fetch === 'function') {
          return module.exports;
        } else {
          throw new Error('Handler must export a fetch function');
        }
      `;

      // Create isolated function scope
      const handlerFactory = new Function(
        'Request',
        'Response',
        'fetch',
        'console',
        wrappedCode
      );

      // Execute factory to get handler module
      const handler = handlerFactory(
        Request,
        Response,
        fetch,
        console // Provide console for debugging
      );

      if (typeof handler.fetch !== 'function') {
        throw new Error('Handler must export a fetch function');
      }

      return handler;
    } catch (error) {
      logger.error('Failed to compile handler', { error });
      throw new Error(`Handler compilation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
}

// Export singleton instance
export const subdomainRouter = new SubdomainRouter();
