import { defineConfig } from 'vite';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { builtinModules } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Get all dependencies from package.json to mark as external
const external = [
  'electron',
  'node-pty',
  'simple-git',
  'express',
  '@remix-run/node',
  '@remix-run/express',
  ...builtinModules,
  ...builtinModules.map(m => `node:${m}`),
];

export default defineConfig({
  build: {
    outDir: resolve(__dirname, '../../build/electron/main'),
    emptyOutDir: true,
    lib: {
      entry: resolve(__dirname, 'index.ts'),
      formats: ['es'],
      fileName: () => 'index.mjs',
    },
    rollupOptions: {
      external: (id) => {
        // External if it's in our list or is a Node builtin
        return external.some(ext => id === ext || id.startsWith(ext + '/'));
      },
      output: {
        format: 'es',
        entryFileNames: '[name].mjs',
      },
    },
    target: 'node20',
    minify: false,
    sourcemap: true,
  },
  resolve: {
    conditions: ['node'],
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
