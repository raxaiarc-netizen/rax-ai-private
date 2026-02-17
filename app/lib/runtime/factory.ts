/**
 * Runtime Factory
 *
 * Detects the runtime environment and creates the appropriate adapter.
 * Provides singleton access to the runtime adapter.
 */

import { WebContainerAdapter } from './adapters/webcontainer';
import { NativeAdapter } from './adapters/native';
import type { RuntimeAdapter } from './adapter';

/**
 * Runtime environment types
 */
export type RuntimeEnvironment = 'electron' | 'web-webcontainer' | 'web-basic' | 'ssr';

/**
 * Detect the current runtime environment
 */
export function detectEnvironment(): RuntimeEnvironment {
  // SSR check (server-side rendering)
  if (typeof window === 'undefined') {
    return 'ssr';
  }

  // Electron check - look for electronAPI
  if ('electronAPI' in window && window.electronAPI !== undefined) {
    console.log('[Runtime] Detected Electron environment');
    return 'electron';
  }

  // WebContainer check - requires SharedArrayBuffer and cross-origin isolation
  if ('SharedArrayBuffer' in window && crossOriginIsolated) {
    console.log('[Runtime] Detected WebContainer-capable environment');
    return 'web-webcontainer';
  }

  // Basic web environment (no WebContainer support)
  console.log('[Runtime] Basic web environment detected (no SharedArrayBuffer or not cross-origin isolated)');
  return 'web-basic';
}

/**
 * Create runtime adapter based on environment
 */
export function createRuntimeAdapter(): RuntimeAdapter {
  const env = detectEnvironment();

  if (env === 'electron') {
    console.log('[Runtime] Using Native Electron adapter');
    return new NativeAdapter();
  }

  if (env === 'web-webcontainer') {
    console.log('[Runtime] Using WebContainer adapter');
    return new WebContainerAdapter();
  }

  if (env === 'ssr') {
    // During SSR, return a stub that will be replaced on client
    console.log('[Runtime] SSR environment, deferring adapter creation');
    throw new Error('Runtime adapter cannot be created during SSR');
  }

  throw new Error('No suitable runtime adapter available for this environment');
}

/**
 * Singleton runtime instance
 */
let runtimeInstance: RuntimeAdapter | null = null;

/**
 * Get runtime adapter instance (singleton)
 */
export function getRuntime(): RuntimeAdapter {
  if (!runtimeInstance) {
    runtimeInstance = createRuntimeAdapter();
  }

  return runtimeInstance;
}

/**
 * Reset runtime instance (useful for testing or hot reload)
 */
export function resetRuntime(): void {
  runtimeInstance = null;
}

/**
 * Check if runtime is available (safe SSR check)
 */
export function hasRuntime(): boolean {
  return typeof window !== 'undefined' && detectEnvironment() !== 'ssr';
}

/**
 * Initialize working directory for native runtime
 * Sets up project directory based on chat ID or creates a unique one
 * Uses custom path from workingDirectoryStore if available
 *
 * @param chatId - The chat ID to use for directory naming
 * @param localPath - Optional local path for imported projects (overrides default path)
 */
export async function initializeWorkingDirectory(chatId?: string, localPath?: string): Promise<void> {
  const runtime = getRuntime();

  if (runtime.type !== 'native') {
    console.log('[Runtime] Working directory initialization skipped (not native runtime)');
    return;
  }

  // Import the working directory store
  const { workingDirectoryStore } = await import('~/lib/stores/workingDirectory');

  // Prevent using "default" or undefined as chatId to avoid directory conflicts
  let safeChatId = chatId;
  if (!safeChatId || safeChatId === 'default' || safeChatId === 'undefined') {
    // Generate a unique chat ID
    const { nanoid } = await import('nanoid');
    safeChatId = nanoid();
    console.warn('[Runtime] ChatId was invalid, generated new unique ID:', safeChatId);
  }

  // Determine the project path
  let projectPath: string;

  if (localPath) {
    // Use the imported project's local path
    projectPath = localPath;
    console.log('[Runtime] Using imported project path:', projectPath);
  } else {
    // Get the working directory path (custom or default)
    projectPath = workingDirectoryStore.getWorkingDirectoryPath(safeChatId);
    console.log('[Runtime] Using default project path:', projectPath);
  }

  console.log('[Runtime] Initializing working directory:', projectPath, 'for chat:', safeChatId);

  try {
    // Set working directory FIRST before any file operations
    await runtime.setWorkingDirectory(projectPath);
    console.log('[Runtime] Working directory initialized successfully');

    // Mark as initialized in the store
    workingDirectoryStore.markAsInitialized();

    // Load existing files from the native filesystem
    // This will scan the directory and populate the FilesStore
    const { workbenchStore } = await import('~/lib/stores/workbench');
    const resolvedPath = runtime.workingDirectory;

    console.log('[Runtime] Loading files from native filesystem:', resolvedPath);
    await workbenchStore.loadFilesFromNativeFilesystem(resolvedPath);
    console.log('[Runtime] Files loaded successfully');
  } catch (error) {
    console.error('[Runtime] Failed to initialize working directory:', error);
    throw error;
  }
}

// Environment detection helpers (can be used for conditional features)
export const ENV = typeof window !== 'undefined' ? detectEnvironment() : 'ssr';
export const IS_ELECTRON = ENV === 'electron';
export const IS_WEB = ENV.startsWith('web-');
export const IS_SSR = ENV === 'ssr';
export const HAS_NATIVE_RUNTIME = IS_ELECTRON;
export const HAS_WEBCONTAINER = ENV === 'web-webcontainer';

// Log environment on load (browser only)
if (typeof window !== 'undefined') {
  console.log('[Runtime] Environment:', ENV);
  console.log('[Runtime] Capabilities:', {
    electron: IS_ELECTRON,
    webcontainer: HAS_WEBCONTAINER,
    nativeRuntime: HAS_NATIVE_RUNTIME,
  });
}
