#!/usr/bin/env node
import { spawn } from 'child_process';
import { createServer, build } from 'vite';
import electron from 'electron';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, '..');

console.log('🚀 Starting Electron development environment...\n');

let electronProcess = null;
let manualRestart = false;

/**
 * Build Electron main and preload scripts
 */
async function buildElectron() {
  console.log('📦 Building Electron main process...');

  try {
    // Build main process
    await build({
      configFile: join(rootDir, 'electron/main/vite.config.ts'),
      build: {
        watch: null,
      },
    });

    console.log('✅ Main process built\n');

    // Build preload script
    console.log('📦 Building Electron preload script...');
    await build({
      configFile: join(rootDir, 'electron/preload/vite.config.ts'),
      build: {
        watch: null,
      },
    });

    console.log('✅ Preload script built\n');
  } catch (error) {
    console.error('❌ Build failed:', error);
    process.exit(1);
  }
}

/**
 * Start Electron app
 */
function startElectron() {
  if (electronProcess) {
    return;
  }

  const args = [
    join(rootDir, 'build/electron/main/index.mjs'),
  ];

  console.log('⚡️ Starting Electron...\n');

  electronProcess = spawn(electron, args, {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'development',
    },
  });

  electronProcess.on('close', (code) => {
    if (!manualRestart) {
      console.log('\n👋 Electron exited, stopping dev server...');
      process.exit(code || 0);
    }
  });
}

/**
 * Restart Electron
 */
function restartElectron() {
  console.log('\n🔄 Restarting Electron...\n');
  manualRestart = true;

  if (electronProcess) {
    electronProcess.kill();
    electronProcess = null;
  }

  setTimeout(() => {
    manualRestart = false;
    startElectron();
  }, 1000);
}

/**
 * Watch Electron files for changes
 */
async function watchElectron() {
  // Watch main process
  const mainWatcher = await createServer({
    configFile: join(rootDir, 'electron/main/vite.config.ts'),
    build: {
      watch: {},
    },
  });

  mainWatcher.watcher.on('change', () => {
    console.log('📝 Main process changed, rebuilding...');
    buildElectron().then(() => restartElectron());
  });

  // Watch preload script
  const preloadWatcher = await createServer({
    configFile: join(rootDir, 'electron/preload/vite.config.ts'),
    build: {
      watch: {},
    },
  });

  preloadWatcher.watcher.on('change', () => {
    console.log('📝 Preload script changed, rebuilding...');
    buildElectron().then(() => restartElectron());
  });
}

/**
 * Main entry point
 */
async function main() {
  try {
    // Build Electron first
    await buildElectron();

    // Start watching for changes
    console.log('👀 Watching for file changes...\n');
    await watchElectron();

    // Wait for Vite dev server to be ready
    console.log('⏳ Waiting for Vite dev server on http://localhost:5173...');

    const maxAttempts = 30;
    let attempts = 0;

    while (attempts < maxAttempts) {
      try {
        const response = await fetch('http://localhost:5173');
        if (response.ok) {
          console.log('✅ Vite dev server is ready!\n');
          break;
        }
      } catch (error) {
        // Server not ready yet
      }

      attempts++;
      if (attempts >= maxAttempts) {
        console.error('❌ Vite dev server did not start in time');
        console.error('   Please make sure to run "pnpm dev" first');
        process.exit(1);
      }

      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    // Start Electron
    startElectron();

  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

// Handle process termination
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down...');
  if (electronProcess) {
    electronProcess.kill();
  }
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n👋 Shutting down...');
  if (electronProcess) {
    electronProcess.kill();
  }
  process.exit(0);
});

// Run
main();
