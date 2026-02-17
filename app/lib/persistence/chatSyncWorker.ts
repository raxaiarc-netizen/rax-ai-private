/**
 * Background Chat Sync Worker
 * Adapted from Chef's incremental save system
 * 
 * Automatically saves messages and file snapshots in the background
 * Features:
 * - Saves after each complete tool invocation/text chunk
 * - Debounced by 1 second to avoid excessive API calls
 * - Compresses messages and snapshots using LZ4
 * - Shows toast warnings after 3 consecutive failures
 * - Prevents tab closure when unsaved work exists
 */

import type { Message } from 'ai';
import { toast } from 'react-toastify';
import { compressMessages } from '~/lib/compression/lz4';
import {
  lastCompleteMessageInfoStore,
  chatSyncState,
  waitForNewMessages,
  type CompleteMessageInfo,
  type ChatSyncState,
} from './messagePartTracking';
import { chatId as chatIdAtom, description } from './index';
import {
  getFileUpdateCounter,
  waitForFileUpdateCounterChanged,
} from './fileUpdateCounter';
import { buildUncompressedSnapshot } from './snapshot.client';
import { compressWithLz4 } from '~/lib/compression/lz4';

const BACKUP_DEBOUNCE_MS = 1000; // 1 second debounce

/**
 * Detect if running in Electron environment
 */
function isElectron(): boolean {
  return typeof window !== 'undefined' && !!(window as any).electronAPI?.storage;
}

/**
 * Get current user ID from Supabase
 */
async function getCurrentUserId(): Promise<string | null> {
  try {
    // Use a dynamic import to avoid SSR issues
    const { getSupabaseBrowserClient } = await import('~/lib/supabase/client');
    const supabase = getSupabaseBrowserClient();
    const { data: { session } } = await supabase.auth.getSession();
    return session?.user?.id || null;
  } catch {
    return null;
  }
}

/**
 * Initialize the background sync worker
 * This runs continuously in the background, monitoring for changes
 */
export function startChatSyncWorker(chatIdValue: string) {
  const currentState = chatSyncState.get();

  if (currentState.started) {
    return;
  }

  chatSyncState.set({
    ...currentState,
    started: true,
  });

  // Check environment and start appropriate worker loop
  if (isElectron()) {
    console.log('[ChatSyncWorker] Running in Electron - using local storage');
    void chatSyncWorkerLoopLocal(chatIdValue);
  } else {
    console.log('[ChatSyncWorker] Running in web - using cloud sync');
    void chatSyncWorkerLoop(chatIdValue);
  }
}

/**
 * Main worker loop - runs continuously
 */
async function chatSyncWorkerLoop(chatIdValue: string) {
  while (true) {
    try {
      const currentState = await waitForInitialized();
      const completeMessageInfo = lastCompleteMessageInfoStore.get();

      if (completeMessageInfo === null) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }

      // Check if we have valid persisted state
      if (!currentState.persistedMessageInfo || currentState.savedFileUpdateCounter === null) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }

      const areMessagesUpToDate =
        completeMessageInfo.partIndex === currentState.persistedMessageInfo.partIndex &&
        completeMessageInfo.messageIndex === currentState.persistedMessageInfo.messageIndex;

      // Wait for changes if everything is up to date
      if (areMessagesUpToDate) {
        if (!completeMessageInfo.hasNextPart) {
          // Between messages - wait for either file change OR new message
          const fileUpdatePromise = waitForFileUpdateCounterChanged(currentState.savedFileUpdateCounter);
          const newMessagesPromise = waitForNewMessages(
            currentState.persistedMessageInfo.messageIndex,
            currentState.persistedMessageInfo.partIndex,
            true, // Alert on next part start
          );
          await Promise.race([fileUpdatePromise, newMessagesPromise]);
        } else {
          // Next part has started - wait for it to complete
          await waitForNewMessages(
            currentState.persistedMessageInfo.messageIndex,
            currentState.persistedMessageInfo.partIndex,
            false, // Don't alert on next part start
          );
        }
      }

      // Debounce - wait at least 1 second between saves
      const nextSync = currentState.lastSync + BACKUP_DEBOUNCE_MS;
      const now = Date.now();
      
      if (now < nextSync) {
        await new Promise((resolve) => setTimeout(resolve, nextSync - now));
      }

      // Prepare data to save
      const shouldSaveMessages =
        currentState.persistedMessageInfo &&
        (completeMessageInfo.messageIndex !== currentState.persistedMessageInfo.messageIndex ||
          completeMessageInfo.partIndex !== currentState.persistedMessageInfo.partIndex);

      const shouldSaveFiles = currentState.savedFileUpdateCounter !== getFileUpdateCounter();

      if (!shouldSaveMessages && !shouldSaveFiles) {
        continue;
      }

      let compressedMessages: Uint8Array | undefined;
      let newPersistedMessageInfo: { messageIndex: number; partIndex: number } | null = null;

      if (shouldSaveMessages) {
        // Slice messages up to the last complete part
        const slicedMessages = completeMessageInfo.allMessages.slice(
          0,
          completeMessageInfo.messageIndex + 1,
        );

        // Trim the last message to only include complete parts
        if (slicedMessages.length > 0) {
          const lastMsg = slicedMessages[completeMessageInfo.messageIndex];
          slicedMessages[completeMessageInfo.messageIndex] = {
            ...lastMsg,
            parts: lastMsg.parts?.slice(0, completeMessageInfo.partIndex + 1),
          };
        }

        compressedMessages = compressMessages(slicedMessages);
        newPersistedMessageInfo = {
          messageIndex: completeMessageInfo.messageIndex,
          partIndex: completeMessageInfo.partIndex,
        };
      }

      // Prepare file snapshot if needed
      let compressedSnapshot: Uint8Array | undefined;
      
      if (shouldSaveFiles) {
        const snapshot = await prepareFileSnapshot();
        // Only set if snapshot was successfully created (WebContainer is ready)
        if (snapshot) {
          compressedSnapshot = snapshot;
        }
      }

      // Upload to server
      try {
        const finalChatId = chatIdAtom.get();
        
        if (!finalChatId) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          continue;
        }

        await uploadCompressedData(finalChatId, {
          messages: compressedMessages,
          snapshot: compressedSnapshot,
          title: description.get(),
        });

        // Update sync state on success
        const updates: Partial<ChatSyncState> = {
          lastSync: now,
          numFailures: 0,
          savedFileUpdateCounter: getFileUpdateCounter(),
        };

        if (newPersistedMessageInfo !== null) {
          updates.persistedMessageInfo = newPersistedMessageInfo;
        }

        chatSyncState.set({
          ...currentState,
          ...updates,
        });

        // Dismiss any previous save failure toasts
        if (currentState.numFailures >= 3) {
          toast.dismiss('chat-save-failure');
        }
      } catch (error: any) {
        const newFailureCount = currentState.numFailures + 1;
        
        chatSyncState.set({
          ...currentState,
          numFailures: newFailureCount,
        });

        console.error(`[ChatSyncWorker] Save failed (attempt ${newFailureCount}):`, error);

        // Show persistent toast after 3 failures
        if (newFailureCount >= 3) {
          toast.error(
            'Your chat is having trouble saving and progress may be lost. Download your code to save it.',
            {
              toastId: 'chat-save-failure',
              autoClose: false,
            },
          );
        }

        // Exponential backoff
        const sleepTime = Math.min(1000 * Math.pow(2, newFailureCount - 1), 30000);
        await new Promise((resolve) => setTimeout(resolve, sleepTime));
      }
    } catch (error: any) {
      console.error('[ChatSyncWorker] Unexpected error in worker loop:', error);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

/**
 * Wait for sync state to be initialized
 */
async function waitForInitialized(): Promise<Required<ChatSyncState>> {
  const state = chatSyncState.get();
  
  if (state.persistedMessageInfo !== null && state.savedFileUpdateCounter !== null) {
    return state as Required<ChatSyncState>;
  }

  return new Promise<Required<ChatSyncState>>((resolve) => {
    const unsubscribe = chatSyncState.subscribe((state) => {
      if (state.persistedMessageInfo !== null && state.savedFileUpdateCounter !== null) {
        unsubscribe();
        resolve(state as Required<ChatSyncState>);
      }
    });
  });
}

/**
 * Prepare compressed file snapshot from WebContainer
 * Uses WebContainer's native export for complete filesystem snapshot
 * Returns null if WebContainer is not ready yet
 */
async function prepareFileSnapshot(): Promise<Uint8Array | null> {
  try {
    const uncompressedSnapshot = await buildUncompressedSnapshot();
    
    // Skip if WebContainer not ready
    if (!uncompressedSnapshot) {
      return null;
    }
    
    const compressed = compressWithLz4(uncompressedSnapshot);
    return compressed;
  } catch (error) {
    console.error('[ChatSyncWorker] Failed to prepare snapshot:', error);
    return null;
  }
}

/**
 * Upload compressed data to server
 */
async function uploadCompressedData(
  chatId: string,
  data: {
    messages?: Uint8Array;
    snapshot?: Uint8Array;
    title?: string;
  },
): Promise<void> {
  const formData = new FormData();

  if (data.messages) {
    formData.append('messages', new Blob([data.messages]), 'messages.lz4');
  }

  if (data.snapshot) {
    formData.append('snapshot', new Blob([data.snapshot]), 'snapshot.lz4');
  }

  if (data.title) {
    formData.append('title', data.title);
  }

  formData.append('chatId', chatId);
  formData.append('compressed', 'true'); // Flag to indicate compressed data

  const response = await fetch('/api/chats/save-compressed', {
    method: 'POST',
    body: formData,
    credentials: 'include',
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Save failed' }));
    throw new Error(errorData.error || 'Failed to save chat');
  }
}

/**
 * Local storage worker loop for Electron
 * Simplified version that saves directly to local file system
 */
async function chatSyncWorkerLoopLocal(chatIdValue: string) {
  while (true) {
    try {
      // Wait for messages to be available
      const completeMessageInfo = lastCompleteMessageInfoStore.get();

      if (!completeMessageInfo) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }

      const { allMessages } = completeMessageInfo;

      // Get current chat state from storage
      const userId = await getCurrentUserId();

      if (!userId) {
        console.warn('[ChatSyncWorker] User not authenticated, skipping save');
        await new Promise((resolve) => setTimeout(resolve, 2000));
        continue;
      }

      try {
        const existingChat = await (window as any).electronAPI.storage.getChat(chatIdValue, userId);

        if (existingChat) {
          // Update existing chat
          const updated = {
            ...existingChat,
            messages: allMessages,
            title: description.get() || existingChat.title,
            updated_at: new Date().toISOString(),
          };

          await (window as any).electronAPI.storage.saveChat(updated);
        } else {
          // Create new chat
          const newChat = {
            id: chatIdValue,
            user_id: userId,
            title: description.get() || null,
            messages: allMessages,
            metadata: {},
            project_id: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };

          await (window as any).electronAPI.storage.saveChat(newChat);
        }

        // Save snapshot if files have changed
        const currentFileUpdateCounter = getFileUpdateCounter();
        const currentState = chatSyncState.get();

        if (currentState.savedFileUpdateCounter !== currentFileUpdateCounter) {
          const snapshot = await prepareFileSnapshot();

          if (snapshot) {
            await (window as any).electronAPI.storage.saveSnapshot(chatIdValue, snapshot);
          }
        }

        // Update sync state on success
        chatSyncState.set({
          ...chatSyncState.get(),
          lastSync: Date.now(),
          numFailures: 0,
          persistedMessageInfo: {
            messageIndex: completeMessageInfo.messageIndex,
            partIndex: completeMessageInfo.partIndex,
          },
          savedFileUpdateCounter: currentFileUpdateCounter,
        });

        console.log('[ChatSyncWorker] Local save successful');
      } catch (error) {
        console.error('[ChatSyncWorker] Local save failed:', error);

        // Update failure count
        const currentState = chatSyncState.get();
        const newFailureCount = currentState.numFailures + 1;

        chatSyncState.set({
          ...currentState,
          numFailures: newFailureCount,
        });

        // Show warning after 3 failures
        if (newFailureCount >= 3) {
          toast.error(
            'Your chat is having trouble saving to local storage. Some progress may be lost.',
            {
              toastId: 'chat-save-failure',
              autoClose: false,
            },
          );
        }

        // Backoff
        await new Promise((resolve) => setTimeout(resolve, 5000));
        continue;
      }

      // Less aggressive polling for local saves (no network latency)
      // Poll every 2 seconds
      await new Promise((resolve) => setTimeout(resolve, 2000));
    } catch (error) {
      console.error('[ChatSyncWorker] Unexpected error in local worker loop:', error);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}
