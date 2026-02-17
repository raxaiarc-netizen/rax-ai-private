/**
 * Message Part Tracking for Incremental Saves
 * Adapted from Chef's message part system
 * 
 * Tracks which message parts have been completed and saved
 */
import { atom } from 'nanostores';
import type { Message } from 'ai';

/**
 * Information about the last complete message part
 * A "part" can be a tool invocation or a text chunk
 */
export interface CompleteMessageInfo {
  messageIndex: number;
  partIndex: number;
  hasNextPart: boolean;
  allMessages: Message[];
}

/**
 * Store for tracking the last complete message part
 * Used by the sync worker to know what to save
 */
export const lastCompleteMessageInfoStore = atom<CompleteMessageInfo | null>(null);

/**
 * Sync state tracking what's been persisted to the server
 */
export interface ChatSyncState {
  lastSync: number;
  numFailures: number;
  started: boolean;
  persistedMessageInfo: { messageIndex: number; partIndex: number } | null;
  savedFileUpdateCounter: number | null;
}

export const chatSyncState = atom<ChatSyncState>({
  lastSync: 0,
  numFailures: 0,
  started: false,
  persistedMessageInfo: null,
  savedFileUpdateCounter: null,
});

/**
 * Get the last complete part from messages
 * A part is "complete" when:
 * - It's a tool invocation with state === 'result'
 * - It's a text part and streaming is finished
 */
export function getLastCompletePart(
  messages: Message[],
  streamStatus: 'streaming' | 'submitted' | 'ready' | 'error',
): { messageIndex: number; partIndex: number; hasNextPart: boolean } | null {
  if (messages.length === 0) {
    return null;
  }

  // Find the last message with parts
  const lastPartIndices = getPrecedingPart(messages, { 
    messageIndex: messages.length, 
    partIndex: 0 
  });
  
  if (lastPartIndices === null) {
    return null;
  }

  const lastMessage = messages[lastPartIndices.messageIndex];
  const parts = lastMessage.parts || [];
  const lastPart = parts[lastPartIndices.partIndex];

  if (!lastPart) {
    return null;
  }

  // Check if this part is complete
  const isLastPartComplete =
    lastPart.type === 'tool-invocation'
      ? lastPart.toolInvocation.state === 'result'
      : streamStatus !== 'streaming';

  if (isLastPartComplete) {
    return {
      messageIndex: lastPartIndices.messageIndex,
      partIndex: lastPartIndices.partIndex,
      hasNextPart: lastPartIndices.messageIndex !== messages.length - 1,
    };
  }

  // Part is not complete, return the previous complete part
  const precedingPart = getPrecedingPart(messages, lastPartIndices);
  
  if (precedingPart === null) {
    return null;
  }

  return {
    messageIndex: precedingPart.messageIndex,
    partIndex: precedingPart.partIndex,
    hasNextPart: true,
  };
}

/**
 * Get the part that comes before the specified message/part index
 */
function getPrecedingPart(
  messages: Message[],
  args: { messageIndex: number; partIndex: number },
): { messageIndex: number; partIndex: number } | null {
  if (messages.length === 0) {
    return null;
  }

  if (args.messageIndex >= messages.length) {
    let messageIndex = messages.length - 1;
    
    while (messageIndex >= 0) {
      const message = messages[messageIndex];
      const parts = message.parts || [];
      
      if (parts.length > 0) {
        return { messageIndex, partIndex: parts.length - 1 };
      }
      
      messageIndex--;
    }
    
    return null;
  }

  const message = messages[args.messageIndex];
  const parts = message.parts || [];

  if (args.partIndex >= parts.length) {
    return { messageIndex: args.messageIndex, partIndex: parts.length - 1 };
  }

  if (args.partIndex === 0) {
    let messageIndex = args.messageIndex - 1;
    
    while (messageIndex >= 0) {
      const message = messages[messageIndex];
      const parts = message.parts || [];
      
      if (parts.length > 0) {
        return { messageIndex, partIndex: parts.length - 1 };
      }
      
      messageIndex--;
    }
    
    return null;
  }

  return { messageIndex: args.messageIndex, partIndex: args.partIndex - 1 };
}

/**
 * Wait for new messages or parts to be completed
 */
export function waitForNewMessages(
  messageIndex: number,
  partIndex: number,
  alertOnNextPartStart: boolean,
): Promise<void> {
  return new Promise<void>((resolve) => {
    const unsubscribe = lastCompleteMessageInfoStore.subscribe((info) => {
      if (
        info !== null &&
        (info.messageIndex !== messageIndex ||
          info.partIndex !== partIndex ||
          (alertOnNextPartStart && info.hasNextPart))
      ) {
        unsubscribe();
        resolve();
      }
    });
  });
}
