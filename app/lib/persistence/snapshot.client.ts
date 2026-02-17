/**
 * WebContainer Snapshot Builder
 * Creates compressed binary snapshots of the entire filesystem
 * Based on Chef's snapshot implementation
 */

const IGNORED_RELATIVE_PATHS = [
  'node_modules',
  '.git',
  '.cache',
  'dist',
  'build',
  '.next',
  '.nuxt',
];

/**
 * Build an uncompressed binary snapshot of the WebContainer filesystem
 * Uses WebContainer's built-in export functionality
 */
export async function buildUncompressedSnapshot(): Promise<Uint8Array | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  // Get the WebContainer instance from the global scope
  const webcontainerInstance = (globalThis as any).webcontainer;
  
  if (!webcontainerInstance) {
    // WebContainer not ready yet, skip snapshot
    return null;
  }

  try {
    // Export the entire filesystem as a binary snapshot
    const snapshot = await webcontainerInstance.export('.', {
      excludes: IGNORED_RELATIVE_PATHS,
      format: 'binary',
    });

    return snapshot;
  } catch (error) {
    console.error('[Snapshot] Failed to build snapshot:', error);
    return null;
  }
}

/**
 * Restore a WebContainer from a snapshot
 */
export async function restoreFromSnapshot(snapshot: Uint8Array): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('restoreFromSnapshot can only be used in browser environments');
  }

  const start = Date.now();

  const webcontainerInstance = (globalThis as any).webcontainer;
  
  if (!webcontainerInstance) {
    throw new Error('WebContainer not initialized');
  }

  try {
    // Import the snapshot into the WebContainer
    await webcontainerInstance.import(snapshot);
  } catch (error) {
    console.error('[Snapshot] Failed to restore snapshot:', error);
    throw new Error(`Failed to restore snapshot: ${error}`);
  }
}
