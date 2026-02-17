import type { AppLoadContext } from '@remix-run/cloudflare';
import { RemixServer } from '@remix-run/react';
import { isbot } from 'isbot';
import { renderToString } from 'react-dom/server';
import { renderHeadToString } from 'remix-island';
import { Head } from './root';
import { themeStore } from '~/lib/stores/theme';

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  remixContext: any,
  _loadContext: AppLoadContext,
) {
  const appHtml = renderToString(<RemixServer context={remixContext} url={request.url} />);

  const head = renderHeadToString({ request, remixContext, Head });

  const html = `<!DOCTYPE html><html lang="en" data-theme="${themeStore.value}"><head>${head}</head><body><div id="root" class="w-full h-full">${appHtml}</div></body></html>`;

  responseHeaders.set('Content-Type', 'text/html');

  // OPTIMIZED: Add cache headers for static HTML (only for GET requests, not for dynamic content)
  if (request.method === 'GET' && !request.url.includes('/api/')) {
    responseHeaders.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  }

  // Set Cross-Origin headers for WebContainer/SharedArrayBuffer support (matching Cloudflare deployment)
  responseHeaders.set('Cross-Origin-Embedder-Policy', 'credentialless');
  responseHeaders.set('Cross-Origin-Opener-Policy', 'same-origin');

  return new Response(html, {
    headers: responseHeaders,
    status: responseStatusCode,
  });
}

