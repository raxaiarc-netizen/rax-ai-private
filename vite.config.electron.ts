import { defineConfig } from 'vite';
import { vitePlugin as remix } from '@remix-run/dev';
import tsconfigPaths from 'vite-tsconfig-paths';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import UnoCSS from 'unocss/vite';

export default defineConfig(({ isSsrBuild, command }) => {
  return {
    build: {
      target: 'esnext',
    },
    plugins: [
      //Node polyfills for client builds (server runs in Node.js and doesn't need them)
      nodePolyfills({
        // Polyfill all Node.js modules that may leak into client-side bundles
        include: ['buffer', 'process', 'util', 'stream', 'events', 'path', 'os', 'tty', 'crypto', 'http', 'https', 'url', 'querystring', 'zlib', 'net', 'dns', 'vm', 'readline'],
        globals: {
          Buffer: true,
          process: true,
          global: true,
        },
        protocolImports: true,
        exclude: ['child_process', 'fs'],
      }),
      remix({
        // Use Node.js adapter instead of Cloudflare
        serverModuleFormat: 'esm',
        ssr: {
          resolve: {
            externalConditions: ['node'],
          },
        },
        future: {
          v3_fetcherPersist: true,
          v3_relativeSplatPath: true,
          v3_throwAbortReason: true,
          v3_routeConfig: false,
        },
        ignoredRouteFiles: ['**/*.css'],
      }),
      tsconfigPaths(),
      UnoCSS(),
    ],
    resolve: {
      conditions: ['node', 'import', 'module', 'default'],
    },
    ssr: {
      // Bundle ALL npm packages EXCEPT Node.js built-ins
      // Use a negative lookahead regex approach since Vite doesn't handle function well
      noExternal: /^(?!(electron|node-pty|simple-git|fs|path|os|child_process|stream|events|util|crypto|buffer|http|https|net|tls|url|querystring|zlib|readline|dns|v8|vm|process|@aws-sdk\/|node:))/,
      resolve: {
        conditions: ['node'],
        externalConditions: ['node'],
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', '@remix-run/react'],
    },
  };
});
