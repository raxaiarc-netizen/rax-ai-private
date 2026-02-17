import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  build: {
    target: 'esnext',
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
    esbuild: {
      // Keep function parameter names to prevent ReferenceError
      keepNames: true,
      // Prevent aggressive minification of arrow function parameters
      minifyIdentifiers: false,
      minifySyntax: true,
      minifyWhitespace: true,
    },
  },
});
