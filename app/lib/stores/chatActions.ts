import { atom } from 'nanostores';
import type { Message } from 'ai';

/**
 * Store for chat action functions that need to be accessible globally
 * This allows components like deployment dialogs to send messages to the chat
 */

type AppendMessageFunction = (message: Message | { role: string; content: string }) => void;

export const appendMessageFunction = atom<AppendMessageFunction | null>(null);

/**
 * Set the append message function when chat is initialized
 */
export function setAppendMessageFunction(fn: AppendMessageFunction) {
  appendMessageFunction.set(fn);
}

/**
 * Clear the append message function when chat is unmounted
 */
export function clearAppendMessageFunction() {
  appendMessageFunction.set(null);
}

/**
 * Get the current append message function
 */
export function getAppendMessageFunction(): AppendMessageFunction | null {
  return appendMessageFunction.get();
}
