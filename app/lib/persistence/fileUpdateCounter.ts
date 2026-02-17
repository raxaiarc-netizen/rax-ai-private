/**
 * File Update Counter
 * Tracks filesystem changes to trigger snapshot saves
 * Based on Chef's fileUpdateCounter implementation
 */
import { atom } from 'nanostores';

const IGNORED_PATHS = [
  'node_modules/',
  '.git/',
  '.cache/',
  'dist/',
  'build/',
];

const fileUpdateCounter = atom(0);

let currentTimer: NodeJS.Timeout | null = null;
let lastUpdated = 0;
const DEBOUNCE_TIME = 1000; // 1 second debounce for file changes

export function useFileUpdateCounter() {
  return fileUpdateCounter.get();
}

export function getFileUpdateCounter() {
  return fileUpdateCounter.get();
}

/**
 * Wait for file update counter to change from a given value
 */
export async function waitForFileUpdateCounterChanged(counter: number) {
  return new Promise<void>((resolve) => {
    if (getFileUpdateCounter() !== counter) {
      resolve();
      return;
    }
    const unlisten = fileUpdateCounter.listen((newCounter) => {
      if (newCounter !== counter) {
        unlisten();
        resolve();
      }
    });
  });
}

/**
 * Increment the file update counter when a file changes
 * Uses debouncing to avoid excessive increments
 */
export function incrementFileUpdateCounter(path: string) {
  // Ignore paths we don't want to track
  if (IGNORED_PATHS.some((p) => path.includes(p))) {
    return;
  }

  // If timer is already running, don't start a new one
  if (currentTimer) {
    return;
  }

  const now = Date.now();
  const nextUpdate = lastUpdated + DEBOUNCE_TIME;

  if (now < nextUpdate) {
    currentTimer = setTimeout(update, nextUpdate - now);
    return;
  }

  update();
}

function update() {
  fileUpdateCounter.set(fileUpdateCounter.get() + 1);
  lastUpdated = Date.now();
  currentTimer = null;
}
