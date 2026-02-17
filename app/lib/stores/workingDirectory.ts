import { atom, type WritableAtom } from 'nanostores';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('WorkingDirectoryStore');

/**
 * Store for managing user-selected working directory
 */
export class WorkingDirectoryStore {
  // The custom path selected by the user (null means use default)
  customPath: WritableAtom<string | null> = import.meta.hot?.data.customPath ?? atom<string | null>(null);

  // Whether the path has been initialized
  isInitialized: WritableAtom<boolean> = import.meta.hot?.data.isInitialized ?? atom(false);

  // Listeners for path changes
  private listeners: Set<(path: string) => void> = new Set();

  constructor() {
    if (import.meta.hot) {
      import.meta.hot.data.customPath = this.customPath;
      import.meta.hot.data.isInitialized = this.isInitialized;
    }

    logger.info('WorkingDirectoryStore initialized');
  }

  /**
   * Subscribe to working directory changes
   * Returns an unsubscribe function
   */
  subscribe(listener: (path: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Notify all listeners of path change
   */
  private notifyListeners(path: string) {
    this.listeners.forEach(fn => {
      try {
        fn(path);
      } catch (error) {
        logger.error('Error in working directory change listener:', error);
      }
    });
  }

  /**
   * Set a custom working directory path
   */
  setCustomPath(path: string | null) {
    logger.info('Setting custom working directory:', path);
    this.customPath.set(path);
    this.isInitialized.set(false); // Reset initialization when path changes

    // Notify listeners of the change
    if (path) {
      this.notifyListeners(path);
    }
  }

  /**
   * Get the current custom path
   */
  getCustomPath(): string | null {
    return this.customPath.get();
  }

  /**
   * Mark the working directory as initialized
   */
  markAsInitialized() {
    this.isInitialized.set(true);
  }

  /**
   * Check if working directory is initialized
   */
  isPathInitialized(): boolean {
    return this.isInitialized.get();
  }

  /**
   * Reset to default (no custom path)
   */
  reset() {
    logger.info('Resetting to default working directory');
    this.customPath.set(null);
    this.isInitialized.set(false);
  }

  /**
   * Get the working directory path to use (custom or default)
   */
  getWorkingDirectoryPath(chatId?: string): string {
    const custom = this.customPath.get();
    if (custom) {
      return custom;
    }

    // Default path — matches StorageService.defaultProjectsRoot
    const projectName = chatId || `project-${Date.now()}`;
    return `~/rax-projects/${projectName}`;
  }
}

export const workingDirectoryStore = new WorkingDirectoryStore();
