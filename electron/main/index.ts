import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as net from 'net';
import { fileURLToPath } from 'url';
import express, { type Express, type Request, type Response } from 'express';
import { createRequestHandler } from '@remix-run/express';
import Store from 'electron-store';
import * as dotenv from 'dotenv';
import { autoUpdater } from 'electron-updater';
import log from 'electron-log';
import { TerminalManager } from './services/terminal-manager.js';
import { FilesystemService } from './services/filesystem.js';
import { StorageService } from './services/storage-service.js';
import { ProjectImportService } from './services/projectImportService.js';
import { VercelService } from './services/vercel-service.js';

// Load environment variables from .env.local
dotenv.config({ path: path.join(app.getAppPath(), '.env.local') });
dotenv.config({ path: path.join(app.getAppPath(), '.env') });

// ESM equivalent of __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDev = !app.isPackaged;
const REMIX_PORT = isDev ? 5173 : 3000;

// ── Deep Link (rax:// custom protocol) ───────────────────────────────────────

/**
 * Parse a rax:// deep link URL and forward auth tokens to the renderer.
 * Called from both the macOS `open-url` event and the Windows/Linux
 * `second-instance` event.
 *
 * Expected URL format:
 *   rax://auth?access_token=xxx&refresh_token=yyy
 *   rax://auth?error=xxx
 */
function handleDeepLink(url: string): void {
  console.log('[DeepLink] Received:', url);

  try {
    const parsed = new URL(url);

    if (parsed.hostname === 'auth') {
      const accessToken = parsed.searchParams.get('access_token');
      const refreshToken = parsed.searchParams.get('refresh_token');
      const error = parsed.searchParams.get('error');

      if (mainWindow) {
        mainWindow.focus();
        mainWindow.webContents.send('auth:deep-link', {
          access_token: accessToken,
          refresh_token: refreshToken,
          error,
        });
        console.log('[DeepLink] Auth payload forwarded to renderer');
      } else {
        console.warn('[DeepLink] mainWindow is null, cannot forward auth payload');
      }
    }
  } catch (err) {
    console.error('[DeepLink] Failed to parse URL:', url, err);
  }
}

// Initialize electron-store for persistent storage with corruption recovery
function createStore(): Store {
  try {
    return new Store();
  } catch (error) {
    console.error('[Electron] electron-store config is corrupted, resetting:', error);

    // Delete the corrupted config file and retry
    const configPath = path.join(app.getPath('userData'), 'config.json');

    try {
      if (fs.existsSync(configPath)) {
        fs.unlinkSync(configPath);
        console.log('[Electron] Deleted corrupted config file:', configPath);
      }
    } catch (deleteError) {
      console.error('[Electron] Failed to delete corrupted config:', deleteError);
    }

    // Retry with a fresh store
    return new Store();
  }
}

const store = createStore();

/**
 * Detect whether this is a fresh app install.
 *
 * Strategy: Compare the birth timestamp of the app's executable (or the .app
 * bundle on macOS) against a value stored in electron-store.
 *
 * - On the very first launch there is no stored value → fresh install.
 * - When the user deletes the app and reinstalls, the new .app bundle gets a
 *   new birthtime (even if the path is the same), so the stored value won't
 *   match → fresh install detected.
 * - On a normal relaunch the birthtime stays the same → not a fresh install.
 *
 * @param dryRun  If true, only check without writing. Used by the IPC handler
 *                so that a simple query doesn't flip the flag.
 */
function detectFreshInstall(dryRun = false): boolean {
  try {
    // Use the app executable path to get a stable reference to the installed binary.
    // On macOS this is inside the .app bundle, which is replaced on every install.
    const exePath = app.getPath('exe');
    const stats = fs.statSync(exePath);

    // Build a unique signature from the executable's birth-time and size.
    // This combination changes on every reinstall.
    const currentSignature = `${stats.birthtimeMs}-${stats.size}`;
    const storedSignature = store.get('installSignature') as string | undefined;

    const isFreshInstall = storedSignature !== currentSignature;

    if (isFreshInstall && !dryRun) {
      // Persist the new signature so subsequent launches are not treated as fresh.
      store.set('installSignature', currentSignature);
      console.log('[Electron] Fresh install detected — showing welcome page');

      // Clear renderer session storage so localStorage flags (e.g.
      // rax_onboarding_completed) from a previous install don't interfere.
      session.defaultSession.clearStorageData({
        storages: ['localstorage'],
      }).catch((err) => {
        console.warn('[Electron] Failed to clear localStorage on fresh install:', err);
      });
    } else if (!isFreshInstall) {
      console.log('[Electron] Returning user — skipping welcome page');
    }

    return isFreshInstall;
  } catch (error) {
    console.error('[Electron] Failed to detect fresh install, defaulting to first-launch:', error);
    return true; // Fail-safe: show welcome page
  }
}

let mainWindow: BrowserWindow | null = null;
let remixServer: any = null;
let terminalManager: TerminalManager | null = null;
let filesystemService: FilesystemService | null = null;
let storageService: StorageService | null = null;
let vercelService: VercelService | null = null;

/**
 * Setup auto-updater (electron-updater)
 *
 * Checks for updates on launch and every 4 hours.
 * When an update is downloaded, shows a dialog asking the user to restart.
 */
function setupAutoUpdater() {
  // Configure logging
  autoUpdater.logger = log;
  if (log.transports?.file) {
    log.transports.file.level = 'info';
  }

  // Don't auto-download — let us control the flow
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  // Check for updates (won't do anything in dev)
  if (!isDev) {
    // Check on launch (with a small delay to let the app settle)
    setTimeout(() => {
      autoUpdater.checkForUpdatesAndNotify().catch((err) => {
        log.error('[AutoUpdater] Failed to check for updates:', err);
      });
    }, 5000);

    // Check every 4 hours
    setInterval(() => {
      autoUpdater.checkForUpdatesAndNotify().catch((err) => {
        log.error('[AutoUpdater] Failed to check for updates:', err);
      });
    }, 4 * 60 * 60 * 1000);
  }

  // --- Events ---
  autoUpdater.on('checking-for-update', () => {
    log.info('[AutoUpdater] Checking for updates...');
    mainWindow?.webContents.send('updater:checking');
  });

  autoUpdater.on('update-available', (info) => {
    log.info('[AutoUpdater] Update available:', info.version);
    mainWindow?.webContents.send('updater:available', info);
  });

  autoUpdater.on('update-not-available', (info) => {
    log.info('[AutoUpdater] Already up to date:', info.version);
    mainWindow?.webContents.send('updater:not-available', info);
  });

  autoUpdater.on('download-progress', (progress) => {
    log.info(`[AutoUpdater] Download progress: ${progress.percent.toFixed(1)}%`);
    mainWindow?.webContents.send('updater:progress', progress);
  });

  autoUpdater.on('update-downloaded', (info) => {
    log.info('[AutoUpdater] Update downloaded:', info.version);
    mainWindow?.webContents.send('updater:downloaded', info);

    // Show a dialog asking the user to restart
    dialog
      .showMessageBox(mainWindow!, {
        type: 'info',
        title: 'Update Ready',
        message: `Rax v${info.version} has been downloaded.`,
        detail: 'The update will be installed when you restart the app. Would you like to restart now?',
        buttons: ['Restart Now', 'Later'],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) {
          autoUpdater.quitAndInstall();
        }
      });
  });

  autoUpdater.on('error', (err) => {
    log.error('[AutoUpdater] Error:', err);
    mainWindow?.webContents.send('updater:error', err.message);
  });

  // IPC: Allow renderer to trigger manual update check
  ipcMain.handle('updater:checkForUpdates', async () => {
    if (isDev) return { updateAvailable: false };
    try {
      const result = await autoUpdater.checkForUpdates();
      return { updateAvailable: !!result?.updateInfo };
    } catch (err) {
      log.error('[AutoUpdater] Manual check failed:', err);
      return { updateAvailable: false, error: String(err) };
    }
  });

  // IPC: Allow renderer to trigger quit-and-install
  ipcMain.handle('updater:quitAndInstall', async () => {
    autoUpdater.quitAndInstall();
  });

  // IPC: Get current app version
  ipcMain.handle('updater:getVersion', async () => {
    return app.getVersion();
  });

  console.log('[Electron] Auto-updater configured');
}

/**
 * Cloud API URL — all /api/* routes are proxied here in production.
 * Secret API keys (Anthropic, Google, xAI, etc.) live on this server,
 * NOT in the Electron app.
 */
const CLOUD_API_URL = process.env.CLOUD_API_URL || 'https://rax-ai.com';

/**
 * Start Remix server on localhost
 */
async function startRemixServer() {
  if (isDev) {
    // In development, Vite dev server runs separately
    console.log('[Electron] Development mode: expecting Vite dev server on port', REMIX_PORT);
    return;
  }

  // In production, start Express server with Remix handler
  try {
    // app.getAppPath() returns the root of the asar archive
    const appRoot = app.getAppPath();
    const buildPath = path.join(appRoot, 'build', 'server', 'index.js');
    const clientPath = path.join(appRoot, 'build', 'client');

    console.log('[Electron] App root:', appRoot);
    console.log('[Electron] Server build path:', buildPath);
    console.log('[Electron] Client path:', clientPath);

    if (!fs.existsSync(buildPath)) {
      throw new Error(`Remix build not found at ${buildPath}`);
    }

    const build = await import(buildPath);
    const expressApp: Express = express();

    // Serve static client assets (CSS, JS, images, etc.)
    expressApp.use(express.static(clientPath, {
      maxAge: '1y',
      immutable: true,
    }));

    // ─────────────────────────────────────────────────────────────────────────
    // Cloud API Proxy — forward /api/* to Cloudflare (rax-ai.com)
    //
    // This is the SaaS proxy pattern: the Electron app has NO secret keys.
    // All AI calls (Anthropic, Google, xAI) and server-side operations
    // (credits, auth validation, chat storage) are handled by the Cloudflare
    // deployment, which has the real API keys set as environment variables.
    //
    // The proxy forwards all headers (cookies, Authorization) so that
    // Supabase auth works seamlessly. Streaming (SSE) for /api/chat is
    // handled by piping the response body chunk-by-chunk.
    // ─────────────────────────────────────────────────────────────────────────
    expressApp.all('/api/*', async (req: any, res: any) => {
      const targetUrl = `${CLOUD_API_URL}${req.originalUrl}`;
      console.log(`[Electron] Proxying ${req.method} ${req.originalUrl} → ${targetUrl}`);

      try {
        // Collect the raw request body (needed for POST/PUT/PATCH)
        const bodyChunks: Buffer[] = [];
        await new Promise<void>((resolve, reject) => {
          req.on('data', (chunk: Buffer) => bodyChunks.push(chunk));
          req.on('end', () => resolve());
          req.on('error', reject);
        });
        const bodyBuffer = Buffer.concat(bodyChunks);

        // Forward all headers except host/connection (they must match the target)
        const forwardHeaders: Record<string, string> = {};
        for (const [key, val] of Object.entries(req.headers)) {
          const lower = key.toLowerCase();
          if (lower === 'host' || lower === 'connection') continue;
          if (typeof val === 'string') {
            forwardHeaders[key] = val;
          } else if (Array.isArray(val)) {
            forwardHeaders[key] = val.join(', ');
          }
        }

        // ── Auth Cookie Injection ──────────────────────────────────────────
        // The Cloudflare server's createSupabaseServerClient reads auth from
        // cookies (via @supabase/ssr's parseCookieHeader), NOT from the
        // Authorization header. In Electron, auth is stored in localStorage
        // and sent via the Authorization header by our fetch interceptor.
        //
        // Here we convert the Bearer token into the cookie format that
        // the Supabase SSR SDK expects: `sb-<ref>-auth-token=base64-<data>`
        // split into chunks of ~3180 chars each.
        // ───────────────────────────────────────────────────────────────────
        const authHeader = forwardHeaders['authorization'] || forwardHeaders['Authorization'] || '';
        if (authHeader.startsWith('Bearer ')) {
          const accessToken = authHeader.slice(7);

          // Build a minimal Supabase session JSON that the SDK can parse
          const sessionData = JSON.stringify({
            access_token: accessToken,
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            refresh_token: '',
          });

          // Encode as base64 (Supabase SSR uses base64- prefix for chunked cookies)
          const base64Session = Buffer.from(sessionData).toString('base64');

          // The Supabase SSR SDK cookie name is sb-<ref>-auth-token
          // The project ref is extracted from the Supabase URL in the env
          const supabaseUrl = process.env.SUPABASE_URL || '';
          const urlMatch = supabaseUrl.match(/https:\/\/([^.]+)\./);
          const projectRef = urlMatch ? urlMatch[1] : 'xxfnfxftzzhxuwnlekot';

          // Split into chunks of ~3180 chars (Supabase SSR SDK limit)
          const CHUNK_SIZE = 3180;
          const chunks: string[] = [];
          const encoded = `base64-${base64Session}`;
          for (let i = 0; i < encoded.length; i += CHUNK_SIZE) {
            chunks.push(encoded.slice(i, i + CHUNK_SIZE));
          }

          // Build cookie strings
          const cookieParts: string[] = [];
          if (chunks.length === 1) {
            cookieParts.push(`sb-${projectRef}-auth-token=${chunks[0]}`);
          } else {
            chunks.forEach((chunk, i) => {
              cookieParts.push(`sb-${projectRef}-auth-token.${i}=${chunk}`);
            });
          }

          // Merge with existing cookies
          const existingCookies = forwardHeaders['cookie'] || '';
          const authCookieString = cookieParts.join('; ');
          forwardHeaders['cookie'] = existingCookies
            ? `${existingCookies}; ${authCookieString}`
            : authCookieString;

          console.log(`[Electron] Injected Supabase auth cookie for project ref: ${projectRef}`);
        }

        const fetchOptions: RequestInit = {
          method: req.method,
          headers: forwardHeaders,
        };

        if (req.method !== 'GET' && req.method !== 'HEAD' && bodyBuffer.length > 0) {
          fetchOptions.body = bodyBuffer;
        }

        const cloudResponse = await fetch(targetUrl, fetchOptions);

        // Forward response status
        res.status(cloudResponse.status);

        // Forward response headers (skip problematic ones)
        cloudResponse.headers.forEach((value, key) => {
          const lower = key.toLowerCase();
          if (lower === 'transfer-encoding' || lower === 'content-encoding') return;
          res.setHeader(key, value);
        });

        // Stream the response body back to the client
        // This properly handles SSE streaming for /api/chat
        if (cloudResponse.body) {
          const reader = (cloudResponse.body as ReadableStream<Uint8Array>).getReader();
          const pump = async () => {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                res.end();
                break;
              }
              const canContinue = res.write(Buffer.from(value));
              if (!canContinue) {
                await new Promise<void>((resolve) => res.once('drain', resolve));
              }
            }
          };
          pump().catch((err) => {
            console.error('[Electron] Proxy stream error:', err);
            if (!res.headersSent) {
              res.status(502).json({ error: 'Cloud API stream error' });
            } else {
              res.end();
            }
          });
        } else {
          res.end();
        }
      } catch (error) {
        console.error('[Electron] Cloud API proxy error:', error);
        if (!res.headersSent) {
          res.status(502).json({
            error: 'Failed to connect to cloud API. Please check your internet connection.',
          });
        }
      }
    });

    // Handle all NON-API requests with Remix (serves the UI)
    expressApp.all('*', createRequestHandler({
      build,
      getLoadContext() {
        return {
          cloudflare: {
            env: process.env,
          },
        };
      },
    }));

    remixServer = expressApp.listen(REMIX_PORT, () => {
      console.log(`[Electron] Remix server listening on http://localhost:${REMIX_PORT}`);
      console.log(`[Electron] API proxy target: ${CLOUD_API_URL}`);
    });
  } catch (error) {
    console.error('[Electron] Failed to start Remix server:', error);
    throw error;
  }
}

/**
 * Create main application window
 */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    backgroundColor: '#1e1e1e',
    titleBarStyle: 'hiddenInset', // macOS: hidden title bar with traffic lights
    trafficLightPosition: { x: 15, y: 15 }, // macOS: position traffic lights
    webPreferences: {
      nodeIntegration: false, // Security: disable Node.js in renderer
      contextIsolation: true, // Security: isolate preload context
      preload: path.join(__dirname, '../preload/index.cjs'),
      webSecurity: isDev ? false : true, // Disable web security in dev for localhost iframes
      allowRunningInsecureContent: isDev, // Allow localhost (http) in dev mode
      sandbox: false, // Required for some native modules
      devTools: isDev, // Enable DevTools only in development
    },
    show: false, // Don't show until ready-to-show
  });

  // Detect fresh install by comparing the app binary's birth timestamp.
  // On macOS, deleting the app and reinstalling creates a new .app bundle with a
  // different birth timestamp, even though electron-store data in
  // ~/Library/Application Support/ persists.
  const isFirstLaunch = detectFreshInstall();

  // Load app from Remix server - redirect to welcome page on first launch
  if (isFirstLaunch) {
    mainWindow.loadURL(`http://localhost:${REMIX_PORT}/welcome`);
  } else {
    mainWindow.loadURL(`http://localhost:${REMIX_PORT}`);
  }

  // Show window when ready
  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    if (isDev) {
      mainWindow?.webContents.openDevTools();
    }
  });

  // Handle window close
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Initialize services ONLY on first window creation
  if (!terminalManager) {
    terminalManager = new TerminalManager(mainWindow);
    filesystemService = new FilesystemService(mainWindow);
    storageService = new StorageService();
    storageService.registerIpcHandlers();
    vercelService = new VercelService(store);
    vercelService.registerIpcHandlers();
    console.log('[Electron] Services initialized (including StorageService, VercelService)');
  } else {
    // Update window reference for existing services
    terminalManager.updateWindow(mainWindow);
    filesystemService?.updateWindow(mainWindow);
    console.log('[Electron] Services updated with new window');
  }

  console.log('[Electron] Main window created');
}

/**
 * Port scanning for native preview (replaces WebContainer port detection)
 */
function setupPortScanner() {
  ipcMain.handle('ports:check', async (_event, port: number): Promise<boolean> => {
    return new Promise((resolve) => {
      const socket = new net.Socket();
      socket.setTimeout(300);
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.once('error', () => {
        socket.destroy();
        resolve(false);
      });
      socket.connect(port, '127.0.0.1');
    });
  });

  ipcMain.handle('ports:scan', async (_event, ports: number[]): Promise<number[]> => {
    const results = await Promise.all(
      ports.map(async (port) => {
        return new Promise<number | null>((resolve) => {
          const socket = new net.Socket();
          socket.setTimeout(300);
          socket.once('connect', () => {
            socket.destroy();
            resolve(port);
          });
          socket.once('timeout', () => {
            socket.destroy();
            resolve(null);
          });
          socket.once('error', () => {
            socket.destroy();
            resolve(null);
          });
          socket.connect(port, '127.0.0.1');
        });
      })
    );
    return results.filter((p): p is number => p !== null);
  });

  // IPC handler to reset first-time launch flag (useful for testing)
  ipcMain.handle('app:resetFirstLaunch', async () => {
    store.delete('installSignature');
    return true;
  });

  // IPC handler to check if this is first launch
  ipcMain.handle('app:isFirstLaunch', async () => {
    return detectFreshInstall(true); // dry-run: check without marking
  });

  console.log('[Electron] Port scanner IPC registered');
}

/**
 * Project import IPC handlers
 */
function setupProjectImportHandlers() {
  ipcMain.handle('projectImport:selectLocalProject', async () => {
    if (!mainWindow) {
      return null;
    }
    return ProjectImportService.selectLocalProject(mainWindow);
  });

  ipcMain.handle('projectImport:selectDestinationFolder', async () => {
    if (!mainWindow) {
      return null;
    }
    return ProjectImportService.selectDestinationFolder(mainWindow);
  });

  ipcMain.handle('projectImport:validatePath', async (_event, projectPath: string) => {
    return ProjectImportService.validatePath(projectPath);
  });

  ipcMain.handle('projectImport:validateProject', async (_event, projectPath: string) => {
    return ProjectImportService.validateProject(projectPath);
  });

  ipcMain.handle(
    'projectImport:cloneGitRepository',
    async (_event, repoUrl: string, destinationPath: string, options?: { branch?: string; token?: string }) => {
      return ProjectImportService.cloneGitRepository(repoUrl, destinationPath, options);
    }
  );

  ipcMain.handle('projectImport:getGitRemoteUrl', async (_event, projectPath: string) => {
    return ProjectImportService.getGitRemoteUrl(projectPath);
  });

  ipcMain.handle('projectImport:getGitStatus', async (_event, projectPath: string) => {
    return ProjectImportService.getGitStatus(projectPath);
  });

  ipcMain.handle('projectImport:commitChanges', async (_event, projectPath: string, message: string) => {
    return ProjectImportService.commitChanges(projectPath, message);
  });

  ipcMain.handle(
    'projectImport:pushToGitRemote',
    async (_event, projectPath: string, remoteName?: string, branch?: string) => {
      return ProjectImportService.pushToGitRemote(projectPath, remoteName, branch);
    }
  );

  ipcMain.handle('projectImport:getChangedFiles', async (_event, projectPath: string) => {
    return ProjectImportService.getChangedFiles(projectPath);
  });

  ipcMain.handle('projectImport:getGitDiff', async (_event, projectPath: string) => {
    return ProjectImportService.getGitDiff(projectPath);
  });

  ipcMain.handle('projectImport:isGitInstalled', async () => {
    return ProjectImportService.isGitInstalled();
  });

  console.log('[Electron] Project import IPC handlers registered');
}

/**
 * Wait for Remix server to be ready
 */
async function waitForRemixServer(): Promise<void> {
  return new Promise((resolve) => {
    const checkServer = async () => {
      try {
        // Use dynamic import for fetch in Node.js
        const response = await (globalThis as any).fetch(`http://localhost:${REMIX_PORT}`);
        console.log('[Electron] Remix server is ready');
        resolve();
      } catch {
        // Server not ready, try again
        setTimeout(checkServer, 100);
      }
    };
    checkServer();
  });
}

/**
 * Configure session to allow localhost iframes for preview
 */
function configureSession() {
  const filter = {
    urls: ['<all_urls>']  // Apply to all URLs
  };

  // Intercept and modify ALL response headers
  session.defaultSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    const responseHeaders = details.responseHeaders || {};
    const url = details.url;

    // Only modify localhost URLs
    if (url.includes('localhost') || url.includes('127.0.0.1')) {
      console.log('[Electron] Modifying headers for:', url);

      // Count removed headers
      let removedCount = 0;

      // Remove ALL security headers that block iframes (case-insensitive)
      Object.keys(responseHeaders).forEach(key => {
        const lowerKey = key.toLowerCase();
        if (lowerKey.includes('content-security-policy') ||
          lowerKey.includes('x-frame-options') ||
          lowerKey.includes('x-content-type-options') ||
          lowerKey.includes('cross-origin-embedder-policy') ||
          lowerKey.includes('cross-origin-opener-policy')) {
          console.log('[Electron] Removing header:', key, '=', responseHeaders[key]);
          delete responseHeaders[key];
          removedCount++;
        }
      });

      if (removedCount > 0) {
        console.log('[Electron] Removed', removedCount, 'security headers');
      }

      // DON'T add any CSP - let it be completely unrestricted for localhost
      // This allows Workers, blob:, data:, everything

      // Add CORS headers to allow cross-origin requests between localhost ports
      responseHeaders['Access-Control-Allow-Origin'] = ['*'];
      responseHeaders['Access-Control-Allow-Methods'] = ['GET, POST, PUT, DELETE, OPTIONS'];
      responseHeaders['Access-Control-Allow-Headers'] = ['*'];
      responseHeaders['Access-Control-Allow-Credentials'] = ['true'];
    }

    callback({ responseHeaders });
  });

  // Handle before-send-headers to ensure proper CORS
  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    const requestHeaders = details.requestHeaders || {};
    const url = details.url;

    if (url.includes('localhost') || url.includes('127.0.0.1')) {
      requestHeaders['Origin'] = `http://localhost:${REMIX_PORT}`;
    }

    callback({ requestHeaders });
  });

  console.log('[Electron] Session configured - CSP completely disabled for localhost');
}

/**
 * App lifecycle: ready
 */
app.whenReady().then(async () => {
  console.log('[Electron] App is ready');

  // ── Custom protocol: rax:// ──────────────────────────────────────────────
  // Register as default handler so the OS routes rax:// deep links here.
  // Must be called before app windows are created.
  if (!app.isDefaultProtocolClient('rax')) {
    app.setAsDefaultProtocolClient('rax');
    console.log('[DeepLink] Registered rax:// protocol handler');
  }

  // macOS: deep links arrive via the open-url event
  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleDeepLink(url);
  });

  try {
    // Configure session for localhost iframe support
    configureSession();

    // Start Remix server
    await startRemixServer();

    // Set up port scanner for native preview
    setupPortScanner();

    // Set up project import handlers
    setupProjectImportHandlers();

    // Set up auto-updater
    setupAutoUpdater();

    // Set up external URL opener (for auth & payment flows)
    ipcMain.handle('shell:openExternal', async (_event, url: string) => {
      try {
        const parsed = new URL(url);
        // Allow http, https, and rax:// (our custom deep link protocol)
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'rax:') {
          await shell.openExternal(url);
          return true;
        }
        console.warn('[Electron] Blocked protocol in openExternal:', parsed.protocol);
        return false;
      } catch (error) {
        console.error('[Electron] Failed to open external URL:', error);
        return false;
      }
    });
    console.log('[Electron] External URL handler registered');

    // Wait for server to be responsive
    await waitForRemixServer();

    // Create window
    createWindow();

    // macOS: re-create window when dock icon is clicked
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  } catch (error) {
    console.error('[Electron] Failed to start app:', error);
    app.quit();
  }
});

// Windows / Linux: deep links arrive via second-instance (the OS launches a
// new process with the URL as argv[1]; the existing instance receives it here).
app.on('second-instance', (_event, argv) => {
  // The deep link URL is the last argument on Windows/Linux
  const url = argv.find((arg) => arg.startsWith('rax://'));
  if (url) {
    handleDeepLink(url);
  }
  // Bring the existing window to the front
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

/**
 * App lifecycle: all windows closed
 */
app.on('window-all-closed', () => {
  // On macOS, keep app running until Cmd+Q
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

/**
 * App lifecycle: before quit
 */
app.on('before-quit', () => {
  console.log('[Electron] App is quitting');

  // Cleanup services
  if (terminalManager) {
    terminalManager.cleanup();
  }

  if (filesystemService) {
    filesystemService.cleanup();
  }

  if (storageService) {
    storageService.cleanup();
  }

  if (vercelService) {
    vercelService.cleanup();
  }

  // Stop Remix server
  if (remixServer) {
    remixServer.close();
  }
});

/**
 * Handle uncaught exceptions
 */
process.on('uncaughtException', (error) => {
  console.error('[Electron] Uncaught exception:', error);
});

process.on('unhandledRejection', (reason) => {
  console.error('[Electron] Unhandled rejection:', reason);
});
