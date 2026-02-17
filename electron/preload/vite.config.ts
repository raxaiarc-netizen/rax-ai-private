import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export default defineConfig({
  build: {
    outDir: resolve(__dirname, '../../build/electron/preload'),
    emptyOutDir: true,
    lib: {
      entry: resolve(__dirname, 'index.ts'),
      formats: ['cjs'],
      fileName: () => 'index.cjs',
    },
    rollupOptions: {
      external: [
        'electron',
      ],
    },
    target: 'node20',
    minify: false,
    sourcemap: true,
  },
  server: {
    watch: {
      // Prevent infinite rebuild loop
      ignored: [
        '**/build/**',
        '**/node_modules/**',
        '**/dist/**',
        '**/.git/**',
        '**/rax-projects/**',
        '**/*.lock*',
        '**/yarn.lock',
        '**/package-lock.json',
        '**/pnpm-lock.yaml',
        '**/bun.lockb',
      ],
    },
  },
});
