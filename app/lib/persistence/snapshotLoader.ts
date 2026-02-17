/**
 * Snapshot Loader
 * Client-side utilities for loading and restoring WebContainer snapshots
 */
import { restoreFromSnapshot } from './snapshot.client';
import { compressWithLz4, decompressWithLz4 } from '~/lib/compression/lz4';

/**
 * Load and restore a chat's snapshot from S3
 */
export async function loadChatSnapshot(chatId: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/chats/snapshot/${chatId}`, {
      credentials: 'include',
    });

    if (response.status === 404) {
      return false;
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[SnapshotLoader] Failed to load snapshot:', errorText);
      return false;
    }

    // Get compressed snapshot blob
    const compressedBlob = await response.arrayBuffer();
    const compressedSnapshot = new Uint8Array(compressedBlob);

    // Decompress the snapshot
    const uncompressedSnapshot = decompressWithLz4(compressedSnapshot);

    // Restore to WebContainer
    await restoreFromSnapshot(uncompressedSnapshot);

    return true;
  } catch (error) {
    console.error('[SnapshotLoader] Error loading snapshot:', error);
    return false;
  }
}

/**
 * Check if a snapshot exists for a chat
 */
export async function hasSnapshot(chatId: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/chats/snapshot/${chatId}`, {
      method: 'HEAD',
      credentials: 'include',
    });

    return response.ok;
  } catch (error) {
    console.error('[SnapshotLoader] Error checking snapshot:', error);
    return false;
  }
}
