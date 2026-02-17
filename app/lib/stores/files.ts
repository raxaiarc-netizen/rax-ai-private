import { getEncoding } from 'istextorbinary';
import { map, type MapStore } from 'nanostores';
import { Buffer } from 'node:buffer';
import { path } from '~/utils/path';
import { bufferWatchEvents } from '~/utils/buffer';
import { WORK_DIR } from '~/utils/constants';
import { computeFileModifications } from '~/utils/diff';
import { createScopedLogger } from '~/utils/logger';
import { unreachable } from '~/utils/unreachable';
import { getRuntime, hasRuntime, IS_ELECTRON } from '~/lib/runtime/factory';
import type { RuntimeAdapter, Watcher } from '~/lib/runtime/adapter';
import {
  addLockedFile,
  removeLockedFile,
  addLockedFolder,
  removeLockedFolder,
  getLockedItemsForChat,
  getLockedFilesForChat,
  getLockedFoldersForChat,
  isPathInLockedFolder,
  migrateLegacyLocks,
  clearCache,
} from '~/lib/persistence/lockedFiles';
import { getCurrentChatId } from '~/utils/fileLocks';
import { ProjectAPI } from '~/lib/api/projectApi';
import { incrementFileUpdateCounter } from '~/lib/persistence/fileUpdateCounter';

const logger = createScopedLogger('FilesStore');

const utf8TextDecoder = new TextDecoder('utf8', { fatal: true });

export interface File {
  type: 'file';
  content: string;
  isBinary: boolean;
  isLocked?: boolean;
  lockedByFolder?: string; // Path of the folder that locked this file
}

export interface Folder {
  type: 'folder';
  isLocked?: boolean;
  lockedByFolder?: string; // Path of the folder that locked this folder (for nested folders)
}

type Dirent = File | Folder;

export type FileMap = Record<string, Dirent | undefined>;

export class FilesStore {
  #runtime: RuntimeAdapter | null = null;
  #fileWatcher: Watcher | null = null;
  #previewRefreshTimer: NodeJS.Timeout | null = null;

  /**
   * Tracks the number of files without folders.
   */
  #size = 0;

  /**
   * @note Keeps track all modified files with their original content since the last user message.
   * Needs to be reset when the user sends another message and all changes have to be submitted
   * for the model to be aware of the changes.
   */
  #modifiedFiles: Map<string, string> = import.meta.hot?.data.modifiedFiles ?? new Map();

  /**
   * Keeps track of deleted files and folders to prevent them from reappearing on reload
   */
  #deletedPaths: Set<string> = import.meta.hot?.data.deletedPaths ?? new Set();

  /**
   * Debounce timer for cloud sync
   */
  #syncTimer: NodeJS.Timeout | null = null;

  /**
   * Map of files that matches the state of the runtime.
   */
  files: MapStore<FileMap> = import.meta.hot?.data.files ?? map({});

  get filesCount() {
    return this.#size;
  }

  constructor() {
    // Initialize runtime when available (not during SSR)
    if (hasRuntime()) {
      this.#runtime = getRuntime();
    }

    // Load deleted paths from localStorage if available
    try {
      if (typeof localStorage !== 'undefined') {
        const deletedPathsJson = localStorage.getItem('rax-deleted-paths');

        if (deletedPathsJson) {
          const deletedPaths = JSON.parse(deletedPathsJson);

          if (Array.isArray(deletedPaths)) {
            deletedPaths.forEach((path) => this.#deletedPaths.add(path));
          }
        }
      }
    } catch (error) {
      logger.error('Failed to load deleted paths from localStorage', error);
    }

    // Load locked files from localStorage
    this.#loadLockedFiles();

    if (import.meta.hot) {
      // Persist our state across hot reloads
      import.meta.hot.data.files = this.files;
      import.meta.hot.data.modifiedFiles = this.#modifiedFiles;
      import.meta.hot.data.deletedPaths = this.#deletedPaths;
    }

    // Listen for URL changes to detect chat ID changes
    if (typeof window !== 'undefined') {
      let lastChatId = getCurrentChatId();
      let checkTimer: NodeJS.Timeout | null = null;

      // Use a more efficient approach - check URL on popstate and with debouncing
      const checkChatId = () => {
        // Clear existing timer
        if (checkTimer) {
          clearTimeout(checkTimer);
        }

        // Debounce the check to avoid excessive calls
        checkTimer = setTimeout(() => {
          const currentChatId = getCurrentChatId();

          if (currentChatId !== lastChatId) {
            logger.info(`Chat ID changed from ${lastChatId} to ${currentChatId}, reloading locks`);
            lastChatId = currentChatId;
            this.#loadLockedFiles(currentChatId);
          }
        }, 250); // Debounce by 250ms
      };

      // Listen to popstate (back/forward navigation)
      window.addEventListener('popstate', checkChatId);

      // Listen to pushState and replaceState (for SPA navigation)
      const originalPushState = history.pushState;
      const originalReplaceState = history.replaceState;

      history.pushState = function (...args) {
        originalPushState.apply(history, args);
        checkChatId();
      };

      history.replaceState = function (...args) {
        originalReplaceState.apply(history, args);
        checkChatId();
      };
    }

    this.#init();
  }

  /**
   * Load locked files and folders from localStorage and update the file objects
   * @param chatId Optional chat ID to load locks for (defaults to current chat)
   */
  #loadLockedFiles(chatId?: string) {
    try {
      const currentChatId = chatId || getCurrentChatId();
      const startTime = performance.now();

      // Migrate any legacy locks to the current chat
      migrateLegacyLocks(currentChatId);

      // Get all locked items for this chat (uses optimized cache)
      const lockedItems = getLockedItemsForChat(currentChatId);

      // Split into files and folders
      const lockedFiles = lockedItems.filter((item) => !item.isFolder);
      const lockedFolders = lockedItems.filter((item) => item.isFolder);

      if (lockedItems.length === 0) {
        logger.debug(`No locked items found for chat ID: ${currentChatId}`);
        return;
      }

      logger.info(
        `Found ${lockedFiles.length} locked files and ${lockedFolders.length} locked folders for chat ID: ${currentChatId}`,
      );

      const currentFiles = this.files.get();
      const updates: FileMap = {};

      // Process file locks
      for (const lockedFile of lockedFiles) {
        const file = currentFiles[lockedFile.path];

        if (file?.type === 'file') {
          updates[lockedFile.path] = {
            ...file,
            isLocked: true,
          };
        }
      }

      // Process folder locks
      for (const lockedFolder of lockedFolders) {
        const folder = currentFiles[lockedFolder.path];

        if (folder?.type === 'folder') {
          updates[lockedFolder.path] = {
            ...folder,
            isLocked: true,
          };

          // Also mark all files within the folder as locked
          this.#applyLockToFolderContents(currentFiles, updates, lockedFolder.path);
        }
      }

      if (Object.keys(updates).length > 0) {
        this.files.set({ ...currentFiles, ...updates });
      }

      const endTime = performance.now();
      logger.info(`Loaded locked items in ${Math.round(endTime - startTime)}ms`);
    } catch (error) {
      logger.error('Failed to load locked files from localStorage', error);
    }
  }

  /**
   * Apply a lock to all files within a folder
   * @param currentFiles Current file map
   * @param updates Updates to apply
   * @param folderPath Path of the folder to lock
   */
  #applyLockToFolderContents(currentFiles: FileMap, updates: FileMap, folderPath: string) {
    const folderPrefix = folderPath.endsWith('/') ? folderPath : `${folderPath}/`;

    // Find all files that are within this folder
    Object.entries(currentFiles).forEach(([path, file]) => {
      if (path.startsWith(folderPrefix) && file) {
        if (file.type === 'file') {
          updates[path] = {
            ...file,
            isLocked: true,

            // Add a property to indicate this is locked by a parent folder
            lockedByFolder: folderPath,
          };
        } else if (file.type === 'folder') {
          updates[path] = {
            ...file,
            isLocked: true,

            // Add a property to indicate this is locked by a parent folder
            lockedByFolder: folderPath,
          };
        }
      }
    });
  }

  /**
   * Lock a file
   * @param filePath Path to the file to lock
   * @param chatId Optional chat ID (defaults to current chat)
   * @returns True if the file was successfully locked
   */
  lockFile(filePath: string, chatId?: string) {
    const file = this.getFile(filePath);
    const currentChatId = chatId || getCurrentChatId();

    if (!file) {
      logger.error(`Cannot lock non-existent file: ${filePath}`);
      return false;
    }

    // Update the file in the store
    this.files.setKey(filePath, {
      ...file,
      isLocked: true,
    });

    // Persist to localStorage with chat ID
    addLockedFile(currentChatId, filePath);

    logger.info(`File locked: ${filePath} for chat: ${currentChatId}`);

    return true;
  }

  /**
   * Lock a folder and all its contents
   * @param folderPath Path to the folder to lock
   * @param chatId Optional chat ID (defaults to current chat)
   * @returns True if the folder was successfully locked
   */
  lockFolder(folderPath: string, chatId?: string) {
    const folder = this.getFileOrFolder(folderPath);
    const currentFiles = this.files.get();
    const currentChatId = chatId || getCurrentChatId();

    if (!folder || folder.type !== 'folder') {
      logger.error(`Cannot lock non-existent folder: ${folderPath}`);
      return false;
    }

    const updates: FileMap = {};

    // Update the folder in the store
    updates[folderPath] = {
      type: folder.type,
      isLocked: true,
    };

    // Apply lock to all files within the folder
    this.#applyLockToFolderContents(currentFiles, updates, folderPath);

    // Update the store with all changes
    this.files.set({ ...currentFiles, ...updates });

    // Persist to localStorage with chat ID
    addLockedFolder(currentChatId, folderPath);

    logger.info(`Folder locked: ${folderPath} for chat: ${currentChatId}`);

    return true;
  }

  /**
   * Unlock a file
   * @param filePath Path to the file to unlock
   * @param chatId Optional chat ID (defaults to current chat)
   * @returns True if the file was successfully unlocked
   */
  unlockFile(filePath: string, chatId?: string) {
    const file = this.getFile(filePath);
    const currentChatId = chatId || getCurrentChatId();

    if (!file) {
      logger.error(`Cannot unlock non-existent file: ${filePath}`);
      return false;
    }

    // Update the file in the store
    this.files.setKey(filePath, {
      ...file,
      isLocked: false,
      lockedByFolder: undefined, // Clear the parent folder lock reference if it exists
    });

    // Remove from localStorage with chat ID
    removeLockedFile(currentChatId, filePath);

    logger.info(`File unlocked: ${filePath} for chat: ${currentChatId}`);

    return true;
  }

  /**
   * Unlock a folder and all its contents
   * @param folderPath Path to the folder to unlock
   * @param chatId Optional chat ID (defaults to current chat)
   * @returns True if the folder was successfully unlocked
   */
  unlockFolder(folderPath: string, chatId?: string) {
    const folder = this.getFileOrFolder(folderPath);
    const currentFiles = this.files.get();
    const currentChatId = chatId || getCurrentChatId();

    if (!folder || folder.type !== 'folder') {
      logger.error(`Cannot unlock non-existent folder: ${folderPath}`);
      return false;
    }

    const updates: FileMap = {};

    // Update the folder in the store
    updates[folderPath] = {
      type: folder.type,
      isLocked: false,
    };

    // Find all files that are within this folder and unlock them
    const folderPrefix = folderPath.endsWith('/') ? folderPath : `${folderPath}/`;

    Object.entries(currentFiles).forEach(([path, file]) => {
      if (path.startsWith(folderPrefix) && file) {
        if (file.type === 'file' && file.lockedByFolder === folderPath) {
          updates[path] = {
            ...file,
            isLocked: false,
            lockedByFolder: undefined,
          };
        } else if (file.type === 'folder' && file.lockedByFolder === folderPath) {
          updates[path] = {
            type: file.type,
            isLocked: false,
            lockedByFolder: undefined,
          };
        }
      }
    });

    // Update the store with all changes
    this.files.set({ ...currentFiles, ...updates });

    // Remove from localStorage with chat ID
    removeLockedFolder(currentChatId, folderPath);

    logger.info(`Folder unlocked: ${folderPath} for chat: ${currentChatId}`);

    return true;
  }

  /**
   * Check if a file is locked
   * @param filePath Path to the file to check
   * @param chatId Optional chat ID (defaults to current chat)
   * @returns Object with locked status, lock mode, and what caused the lock
   */
  isFileLocked(filePath: string, chatId?: string): { locked: boolean; lockedBy?: string } {
    const file = this.getFile(filePath);
    const currentChatId = chatId || getCurrentChatId();

    if (!file) {
      return { locked: false };
    }

    // First check the in-memory state
    if (file.isLocked) {
      // If the file is locked by a folder, include that information
      if (file.lockedByFolder) {
        return {
          locked: true,
          lockedBy: file.lockedByFolder as string,
        };
      }

      return {
        locked: true,
        lockedBy: filePath,
      };
    }

    // Then check localStorage for direct file locks
    const lockedFiles = getLockedFilesForChat(currentChatId);
    const lockedFile = lockedFiles.find((item) => item.path === filePath);

    if (lockedFile) {
      // Update the in-memory state to match localStorage
      this.files.setKey(filePath, {
        ...file,
        isLocked: true,
      });

      return { locked: true, lockedBy: filePath };
    }

    // Finally, check if the file is in a locked folder
    const folderLockResult = this.isFileInLockedFolder(filePath, currentChatId);

    if (folderLockResult.locked) {
      // Update the in-memory state to reflect the folder lock
      this.files.setKey(filePath, {
        ...file,
        isLocked: true,
        lockedByFolder: folderLockResult.lockedBy,
      });

      return folderLockResult;
    }

    return { locked: false };
  }

  /**
   * Check if a file is within a locked folder
   * @param filePath Path to the file to check
   * @param chatId Optional chat ID (defaults to current chat)
   * @returns Object with locked status, lock mode, and the folder that caused the lock
   */
  isFileInLockedFolder(filePath: string, chatId?: string): { locked: boolean; lockedBy?: string } {
    const currentChatId = chatId || getCurrentChatId();

    // Use the optimized function from lockedFiles.ts
    return isPathInLockedFolder(currentChatId, filePath);
  }

  /**
   * Check if a folder is locked
   * @param folderPath Path to the folder to check
   * @param chatId Optional chat ID (defaults to current chat)
   * @returns Object with locked status and lock mode
   */
  isFolderLocked(folderPath: string, chatId?: string): { isLocked: boolean; lockedBy?: string } {
    const folder = this.getFileOrFolder(folderPath);
    const currentChatId = chatId || getCurrentChatId();

    if (!folder || folder.type !== 'folder') {
      return { isLocked: false };
    }

    // First check the in-memory state
    if (folder.isLocked) {
      return {
        isLocked: true,
        lockedBy: folderPath,
      };
    }

    // Then check localStorage for this specific chat
    const lockedFolders = getLockedFoldersForChat(currentChatId);
    const lockedFolder = lockedFolders.find((item) => item.path === folderPath);

    if (lockedFolder) {
      // Update the in-memory state to match localStorage
      this.files.setKey(folderPath, {
        type: folder.type,
        isLocked: true,
      });

      return { isLocked: true, lockedBy: folderPath };
    }

    return { isLocked: false };
  }

  getFile(filePath: string) {
    const dirent = this.files.get()[filePath];

    if (!dirent) {
      return undefined;
    }

    // For backward compatibility, only return file type dirents
    if (dirent.type !== 'file') {
      return undefined;
    }

    return dirent;
  }

  /**
   * Get any file or folder from the file system
   * @param path Path to the file or folder
   * @returns The file or folder, or undefined if it doesn't exist
   */
  getFileOrFolder(path: string) {
    return this.files.get()[path];
  }

  getFileModifications() {
    return computeFileModifications(this.files.get(), this.#modifiedFiles);
  }
  getModifiedFiles() {
    let modifiedFiles: { [path: string]: File } | undefined = undefined;

    for (const [filePath, originalContent] of this.#modifiedFiles) {
      const file = this.files.get()[filePath];

      if (file?.type !== 'file') {
        continue;
      }

      if (file.content === originalContent) {
        continue;
      }

      if (!modifiedFiles) {
        modifiedFiles = {};
      }

      modifiedFiles[filePath] = file;
    }

    return modifiedFiles;
  }

  resetFileModifications() {
    this.#modifiedFiles.clear();
  }

  async saveFile(filePath: string, content: string) {
    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    try {
      // For WebContainer, we need relative paths. For native, use absolute paths
      let targetPath = filePath;
      if (this.#runtime.type === 'webcontainer') {
        const wc = await (this.#runtime as any).getWebContainer();
        targetPath = path.relative(wc.workdir, filePath);

        if (!targetPath) {
          throw new Error(`EINVAL: invalid file path, write '${targetPath}'`);
        }
      }

      const oldContent = this.getFile(filePath)?.content;

      if (!oldContent && oldContent !== '') {
        unreachable('Expected content to be defined');
      }

      await this.#runtime.fs.writeFile(targetPath, content);

      if (!this.#modifiedFiles.has(filePath)) {
        this.#modifiedFiles.set(filePath, oldContent);
      }

      // Get the current lock state before updating
      const currentFile = this.files.get()[filePath];
      const isLocked = currentFile?.type === 'file' ? currentFile.isLocked : false;

      // we immediately update the file and don't rely on the `change` event coming from the watcher
      this.files.setKey(filePath, {
        type: 'file',
        content,
        isBinary: false,
        isLocked,
      });

      logger.info('File updated');

      // Trigger debounced cloud sync
      this.#triggerCloudSync();
    } catch (error) {
      logger.error('Failed to update file content\n\n', error);

      throw error;
    }
  }

  async #init() {
    // Clean up any files that were previously deleted
    this.#cleanupDeletedFiles();

    // Set up file watcher (only if runtime is available)
    if (this.#runtime) {
      if (this.#runtime.type === 'webcontainer') {
        // WebContainer-specific file watching
        const wc = await (this.#runtime as any).getWebContainer();
        wc.internal.watchPaths(
          {
            include: [`${WORK_DIR}/**`],
            exclude: ['**/node_modules', '.git'],
            includeContent: true,
          },
          bufferWatchEvents(100, this.#processEventBuffer.bind(this)),
        );
      } else if (this.#runtime.type === 'native' && IS_ELECTRON) {
        // Native filesystem watching (Electron only)
        // File watching will be set up when loadFromNativeFilesystem is called
        logger.info('Native filesystem - file watching will be set up per project');
      }
    }

    // Get the current chat ID
    const currentChatId = getCurrentChatId();

    // Migrate any legacy locks to the current chat
    migrateLegacyLocks(currentChatId);

    // Load locked files immediately for the current chat
    this.#loadLockedFiles(currentChatId);

    /**
     * Also set up a timer to load locked files again after a delay.
     * This ensures that locks are applied even if files are loaded asynchronously.
     */
    setTimeout(() => {
      this.#loadLockedFiles(currentChatId);
    }, 2000);

    /**
     * NOTE: Removed the periodic setInterval that was running every 30 seconds.
     * The storage event listener (in lockedFiles.ts) already handles cross-tab sync.
     * This prevents unnecessary cache clears and reduces 500+ requests to just a few.
     */
  }

  /**
   * Removes any deleted files/folders from the store
   */
  #cleanupDeletedFiles() {
    if (this.#deletedPaths.size === 0) {
      return;
    }

    const currentFiles = this.files.get();
    const pathsToDelete = new Set<string>();

    // Precompute prefixes for efficient checking
    const deletedPrefixes = [...this.#deletedPaths].map((p) => p + '/');

    // Iterate through all current files/folders once
    for (const [path, dirent] of Object.entries(currentFiles)) {
      // Skip if dirent is already undefined (shouldn't happen often but good practice)
      if (!dirent) {
        continue;
      }

      // Check for exact match in deleted paths
      if (this.#deletedPaths.has(path)) {
        pathsToDelete.add(path);
        continue; // No need to check prefixes if it's an exact match
      }

      // Check if the path starts with any of the deleted folder prefixes
      for (const prefix of deletedPrefixes) {
        if (path.startsWith(prefix)) {
          pathsToDelete.add(path);
          break; // Found a match, no need to check other prefixes for this path
        }
      }
    }

    // Perform the deletions and updates based on the collected paths
    if (pathsToDelete.size > 0) {
      const updates: FileMap = {};

      for (const pathToDelete of pathsToDelete) {
        const dirent = currentFiles[pathToDelete];
        updates[pathToDelete] = undefined; // Mark for deletion in the map update

        if (dirent?.type === 'file') {
          this.#size--;

          if (this.#modifiedFiles.has(pathToDelete)) {
            this.#modifiedFiles.delete(pathToDelete);
          }
        }
      }

      // Apply all deletions to the store at once for potential efficiency
      this.files.set({ ...currentFiles, ...updates });
    }
  }

  #processEventBuffer(events: Array<[events: PathWatcherEvent[]]>) {
    const watchEvents = events.flat(2);
    const updates: Record<string, Dirent | undefined> = {};
    const pathsToRemove = new Set<string>();

    // Process all events and batch updates
    for (const { type, path, buffer } of watchEvents) {
      // remove any trailing slashes
      const sanitizedPath = path.replace(/\/+$/g, '');

      // Increment file update counter for file changes (triggers snapshot saves)
      if (type === 'add_file' || type === 'change' || type === 'remove_file') {
        incrementFileUpdateCounter(sanitizedPath);
      }

      switch (type) {
        case 'add_dir': {
          // we intentionally add a trailing slash so we can distinguish files from folders in the file tree
          updates[sanitizedPath] = { type: 'folder' };
          break;
        }
        case 'remove_dir': {
          updates[sanitizedPath] = undefined;
          pathsToRemove.add(sanitizedPath);
          break;
        }
        case 'add_file':
        case 'change': {
          if (type === 'add_file') {
            this.#size++;
          }

          let content = '';

          /**
           * @note This check is purely for the editor. The way we detect this is not
           * bullet-proof and it's a best guess so there might be false-positives.
           * The reason we do this is because we don't want to display binary files
           * in the editor nor allow to edit them.
           */
          const isBinary = isBinaryFile(buffer);

          if (!isBinary) {
            content = this.#decodeFileContent(buffer);
          }

          updates[sanitizedPath] = { type: 'file', content, isBinary };
          break;
        }
        case 'remove_file': {
          this.#size--;
          updates[sanitizedPath] = undefined;
          break;
        }
        case 'update_directory': {
          // we don't care about these events
          break;
        }
      }
    }

    // Handle directory removals - mark all child paths for removal
    if (pathsToRemove.size > 0) {
      const currentFiles = this.files.get();
      for (const [direntPath] of Object.entries(currentFiles)) {
        for (const removedPath of pathsToRemove) {
          if (direntPath.startsWith(removedPath)) {
            updates[direntPath] = undefined;
          }
        }
      }
    }

    // Apply all updates at once for better performance
    if (Object.keys(updates).length > 0) {
      const currentFiles = this.files.get();
      this.files.set({ ...currentFiles, ...updates });
    }
  }

  #decodeFileContent(buffer?: Uint8Array) {
    if (!buffer || buffer.byteLength === 0) {
      return '';
    }

    try {
      return utf8TextDecoder.decode(buffer);
    } catch (error) {
      console.log(error);
      return '';
    }
  }

  async createFile(filePath: string, content: string | Uint8Array = '', skipCloudSync: boolean = false) {
    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    try {
      // For WebContainer, we need relative paths. For native, use absolute paths
      let targetPath = filePath;
      if (this.#runtime.type === 'webcontainer') {
        const wc = await (this.#runtime as any).getWebContainer();
        targetPath = path.relative(wc.workdir, filePath);

        if (!targetPath) {
          throw new Error(`EINVAL: invalid file path, create '${targetPath}'`);
        }
      }

      const dirPath = path.dirname(targetPath);

      if (dirPath !== '.') {
        await this.#runtime.fs.mkdir(dirPath, { recursive: true });
      }

      const isBinary = content instanceof Uint8Array;

      if (isBinary) {
        await this.#runtime.fs.writeFile(targetPath, content);

        const base64Content = Buffer.from(content).toString('base64');
        this.files.setKey(filePath, {
          type: 'file',
          content: base64Content,
          isBinary: true,
          isLocked: false,
        });

        this.#modifiedFiles.set(filePath, base64Content);
      } else {
        const contentToWrite = (content as string).length === 0 ? ' ' : content;
        await this.#runtime.fs.writeFile(targetPath, contentToWrite);

        this.files.setKey(filePath, {
          type: 'file',
          content: content as string,
          isBinary: false,
          isLocked: false,
        });

        this.#modifiedFiles.set(filePath, content as string);
      }

      logger.debug(`File created: ${filePath}`);

      // Trigger debounced cloud sync (unless loading from cloud)
      if (!skipCloudSync) {
        this.#triggerCloudSync();
      }

      return true;
    } catch (error) {
      logger.error('Failed to create file\n\n', error);
      throw error;
    }
  }

  async createFolder(folderPath: string) {
    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    try {
      // For WebContainer, we need relative paths. For native, use absolute paths
      let targetPath = folderPath;
      if (this.#runtime.type === 'webcontainer') {
        const wc = await (this.#runtime as any).getWebContainer();
        targetPath = path.relative(wc.workdir, folderPath);

        if (!targetPath) {
          throw new Error(`EINVAL: invalid folder path, create '${targetPath}'`);
        }
      }

      await this.#runtime.fs.mkdir(targetPath, { recursive: true });

      this.files.setKey(folderPath, { type: 'folder' });

      logger.info(`Folder created: ${folderPath}`);

      return true;
    } catch (error) {
      logger.error('Failed to create folder\n\n', error);
      throw error;
    }
  }

  async deleteFile(filePath: string) {
    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    try {
      // For WebContainer, we need relative paths. For native, use absolute paths
      let targetPath = filePath;
      if (this.#runtime.type === 'webcontainer') {
        const wc = await (this.#runtime as any).getWebContainer();
        targetPath = path.relative(wc.workdir, filePath);

        if (!targetPath) {
          throw new Error(`EINVAL: invalid file path, delete '${targetPath}'`);
        }
      }

      await this.#runtime.fs.rm(targetPath);

      this.#deletedPaths.add(filePath);

      this.files.setKey(filePath, undefined);
      this.#size--;

      if (this.#modifiedFiles.has(filePath)) {
        this.#modifiedFiles.delete(filePath);
      }

      this.#persistDeletedPaths();

      logger.info(`File deleted: ${filePath}`);

      // Trigger debounced cloud sync
      this.#triggerCloudSync();

      return true;
    } catch (error) {
      logger.error('Failed to delete file\n\n', error);
      throw error;
    }
  }

  async deleteFolder(folderPath: string) {
    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    try {
      // For WebContainer, we need relative paths. For native, use absolute paths
      let targetPath = folderPath;
      if (this.#runtime.type === 'webcontainer') {
        const wc = await (this.#runtime as any).getWebContainer();
        targetPath = path.relative(wc.workdir, folderPath);

        if (!targetPath) {
          throw new Error(`EINVAL: invalid folder path, delete '${targetPath}'`);
        }
      }

      await this.#runtime.fs.rm(targetPath, { recursive: true });

      this.#deletedPaths.add(folderPath);

      this.files.setKey(folderPath, undefined);

      const allFiles = this.files.get();

      for (const [path, dirent] of Object.entries(allFiles)) {
        if (path.startsWith(folderPath + '/')) {
          this.files.setKey(path, undefined);

          this.#deletedPaths.add(path);

          if (dirent?.type === 'file') {
            this.#size--;
          }

          if (dirent?.type === 'file' && this.#modifiedFiles.has(path)) {
            this.#modifiedFiles.delete(path);
          }
        }
      }

      this.#persistDeletedPaths();

      logger.info(`Folder deleted: ${folderPath}`);

      return true;
    } catch (error) {
      logger.error('Failed to delete folder\n\n', error);
      throw error;
    }
  }

  // method to persist deleted paths to localStorage
  #persistDeletedPaths() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('rax-deleted-paths', JSON.stringify([...this.#deletedPaths]));
      }
    } catch (error) {
      logger.error('Failed to persist deleted paths to localStorage', error);
    }
  }

  /**
   * Sync all files to cloud storage
   */
  async syncToCloud(projectId: string): Promise<void> {
    if (!ProjectAPI.isAuthenticated()) {
      logger.warn('Cannot sync to cloud: not authenticated');
      return;
    }

    if (!this.#runtime) {
      logger.warn('Cannot sync to cloud: runtime not available');
      return;
    }

    try {

      const filesToSync = await Promise.all(
        Object.entries(this.files.get())
          .filter(([_, dirent]) => dirent?.type === 'file')
          .map(async ([filePath, file]) => {
            // Normalize file path to be relative to workdir
            let relativePath: string;
            if (path.isAbsolute(filePath)) {
              // Absolute path - make it relative to workdir
              if (this.#runtime!.type === 'webcontainer') {
                const wc = await (this.#runtime as any).getWebContainer();
                relativePath = path.relative(wc.workdir, filePath);
              } else {
                // For native, files use virtual paths like /home/project/src/App.tsx
                // Strip the WORK_DIR prefix to get the relative path
                relativePath = filePath.startsWith(WORK_DIR + '/')
                  ? filePath.slice(WORK_DIR.length + 1)
                  : filePath.startsWith(WORK_DIR)
                    ? filePath.slice(WORK_DIR.length)
                    : path.basename(filePath);
              }
            } else {
              // Already relative - use as-is
              relativePath = filePath;
            }

            const fileContent = (file as File).content;
            const contentType = typeof fileContent;
            const contentLength = typeof fileContent === 'string' ? fileContent.length : 'N/A';

            logger.debug(`Syncing file: ${filePath} → ${relativePath} (${contentType}, ${contentLength} chars)`);

            // Validate content is a string
            if (typeof fileContent !== 'string') {
              logger.error(`File content is not a string! ${filePath}: ${contentType}`, fileContent);
              throw new Error(`Invalid file content type for ${filePath}: ${contentType}`);
            }

            return {
              filePath: relativePath,
              content: fileContent,
              mimeType: this.#getMimeType(filePath),
              isBinary: (file as File).isBinary,
            };
          })
      );

      if (filesToSync.length === 0) {
        logger.info('No files to sync');
        return;
      }

      logger.info(`Syncing ${filesToSync.length} files to cloud`);
      await ProjectAPI.saveFiles(projectId, filesToSync);
      logger.info('Files synced successfully');
    } catch (error) {
      logger.error('Failed to sync files to cloud', error);
      throw error;
    }
  }

  /**
   * Load files from cloud storage
   */
  async loadFromCloud(projectId: string): Promise<void> {
    if (!ProjectAPI.isAuthenticated()) {
      logger.warn('Cannot load from cloud: not authenticated');
      return;
    }

    if (!this.#runtime) {
      logger.warn('Cannot load from cloud: runtime not available');
      return;
    }

    try {
      logger.debug(`Loading project ${projectId} from cloud`);
      const { files } = await ProjectAPI.loadProjectFiles(projectId);

      for (const file of files) {
        // Ensure file path is absolute
        let absolutePath: string;
        if (this.#runtime.type === 'webcontainer') {
          const wc = await (this.#runtime as any).getWebContainer();
          absolutePath = file.path.startsWith(wc.workdir)
            ? file.path
            : path.join(wc.workdir, file.path);
        } else {
          // For native, use the file path as-is (should be absolute)
          absolutePath = file.path;
        }

        // Create file in WebContainer and FilesStore
        const content = file.isBinary
          ? new Uint8Array(Buffer.from(file.content, 'base64'))
          : file.content;

        // Skip cloud sync when loading (skipCloudSync = true)
        await this.createFile(absolutePath, content, true);
      }

      // Clear modified files after loading from cloud since these are already in S3
      this.#modifiedFiles.clear();

      logger.debug(`Loaded ${files.length} files from cloud`);
    } catch (error) {
      logger.error('Failed to load files from cloud', error);
      throw error;
    }
  }

  /**
   * Load files from native filesystem (Electron only)
   * Scans the working directory and loads all files into the store
   */
  async loadFromNativeFilesystem(workingDir: string): Promise<void> {
    if (!this.#runtime || this.#runtime.type !== 'native') {
      logger.warn('loadFromNativeFilesystem only works with native runtime');
      return;
    }

    try {
      logger.info(`Loading files from native filesystem: ${workingDir}`);

      // Close existing watcher if any
      if (this.#fileWatcher) {
        this.#fileWatcher.close();
        this.#fileWatcher = null;
      }

      // Recursively scan directory
      const fileMap: FileMap = {};
      await this.#scanDirectory(workingDir, workingDir, fileMap);

      // Update store with loaded files
      this.files.set(fileMap);

      logger.info(`Loaded ${this.#size} files from ${workingDir}`);

      // Set up file watcher for the working directory
      this.#setupNativeFileWatcher(workingDir);
    } catch (error) {
      logger.error('Failed to load files from native filesystem', error);
      throw error;
    }
  }

  /**
   * Recursively scan a directory and populate the file map
   * Uses /home/project/... virtual paths as store keys so they match
   * the WebContainer convention used by the rest of the app (editor, file tree, etc.)
   */
  async #scanDirectory(rootDir: string, dirPath: string, fileMap: FileMap): Promise<void> {
    if (!this.#runtime) return;

    try {
      const entries = await this.#runtime.fs.readdir(dirPath, { recursive: false });

      for (const entry of entries) {
        const entryPath = path.join(dirPath, entry.name);

        // Virtual path: translate real OS path to /home/project/... for store consistency
        const relativePath = path.relative(rootDir, entryPath);
        const virtualPath = path.join(WORK_DIR, relativePath);

        // Skip node_modules, .git, and other common build/dependency directories
        if (
          entry.name === 'node_modules' ||
          entry.name === '.git' ||
          entry.name === 'dist' ||
          entry.name === 'build' ||
          entry.name === '.next' ||
          entry.name === 'out' ||
          entry.name.startsWith('.')
        ) {
          continue;
        }

        // Handle both function and property forms of isDirectory/isFile
        const isDir = typeof entry.isDirectory === 'function' ? entry.isDirectory() : entry.isDirectory;
        const isFile = typeof entry.isFile === 'function' ? entry.isFile() : entry.isFile;

        if (isDir) {
          // Add folder to map using virtual path
          fileMap[virtualPath] = { type: 'folder' };

          // Recursively scan subdirectory
          await this.#scanDirectory(rootDir, entryPath, fileMap);
        } else if (isFile) {
          try {
            // Read file content using real OS path
            const buffer = await this.#runtime.fs.readFile(entryPath) as Uint8Array;
            const isBinary = isBinaryFile(buffer);

            let content = '';
            if (!isBinary) {
              content = this.#decodeFileContent(buffer);
            }

            // Store using virtual path
            fileMap[virtualPath] = {
              type: 'file',
              content,
              isBinary,
            };

            this.#size++;
          } catch (error) {
            logger.error(`Failed to read file ${entryPath}:`, error);
          }
        }
      }
    } catch (error) {
      logger.error(`Failed to scan directory ${dirPath}:`, error);
    }
  }

  /**
   * Debounced preview refresh - waits 1 second after last file change
   * before refreshing to avoid excessive reloads during rapid file changes
   */
  #refreshPreviewDebounced(): void {
    // Clear any existing timer
    if (this.#previewRefreshTimer) {
      clearTimeout(this.#previewRefreshTimer);
    }

    // Set new timer
    this.#previewRefreshTimer = setTimeout(async () => {
      try {
        const { workbenchStore } = await import('~/lib/stores/workbench');
        workbenchStore.refreshAllPreviews();
        logger.debug('Preview refreshed after file change');
      } catch (error) {
        logger.warn('Failed to refresh preview (non-critical):', error);
      }
    }, 1000);
  }

  /**
   * Set up native filesystem watcher
   * Uses /home/project/... virtual paths as store keys for consistency
   */
  #setupNativeFileWatcher(workingDir: string): void {
    if (!this.#runtime || this.#runtime.type !== 'native') {
      return;
    }

    try {
      logger.info(`Setting up file watcher for: ${workingDir}`);

      this.#fileWatcher = this.#runtime.fs.watch(workingDir, async (eventType, filename) => {
        if (!filename) return;

        // Real OS path for disk operations
        const fullPath = path.join(workingDir, filename);
        // Virtual path for store keys (matches WebContainer convention)
        const virtualPath = path.join(WORK_DIR, filename);

        // Skip node_modules, .git, etc.
        if (
          filename.includes('node_modules') ||
          filename.includes('.git') ||
          filename.includes('dist') ||
          filename.includes('build')
        ) {
          return;
        }

        logger.debug(`File event: ${eventType} ${virtualPath} (real: ${fullPath})`);

        try {
          if (eventType === 'rename') {
            // File was added or deleted
            try {
              const stats = await this.#runtime!.fs.stat(fullPath);

              if (stats.isFile()) {
                // File was added or modified - read from real path, store with virtual path
                const buffer = await this.#runtime!.fs.readFile(fullPath) as Uint8Array;
                const isBinary = isBinaryFile(buffer);
                const content = isBinary ? '' : this.#decodeFileContent(buffer);

                const currentFile = this.files.get()[virtualPath];
                if (!currentFile || currentFile.type !== 'file') {
                  this.#size++;
                }

                this.files.setKey(virtualPath, {
                  type: 'file',
                  content,
                  isBinary,
                });
              } else if (stats.isDirectory()) {
                // Directory was added
                this.files.setKey(virtualPath, { type: 'folder' });
              }
            } catch (error) {
              // File/directory was deleted
              const currentEntry = this.files.get()[virtualPath];
              if (currentEntry) {
                if (currentEntry.type === 'file') {
                  this.#size--;
                }
                this.files.setKey(virtualPath, undefined);
              }
            }
          } else if (eventType === 'change') {
            // File was modified - read from real path, store with virtual path
            try {
              const buffer = await this.#runtime!.fs.readFile(fullPath) as Uint8Array;
              const isBinary = isBinaryFile(buffer);
              const content = isBinary ? '' : this.#decodeFileContent(buffer);

              this.files.setKey(virtualPath, {
                type: 'file',
                content,
                isBinary,
              });

              // Trigger debounced preview refresh
              this.#refreshPreviewDebounced();
            } catch (error) {
              logger.error(`Failed to read modified file ${fullPath}:`, error);
            }
          }
        } catch (error) {
          logger.error(`Error handling file event for ${fullPath}:`, error);
        }
      });

      logger.info('File watcher set up successfully');
    } catch (error) {
      logger.error('Failed to set up file watcher:', error);
    }
  }

  /**
   * Auto-sync modified files to cloud
   */
  async autoSyncModifiedFiles(projectId: string): Promise<void> {
    if (!ProjectAPI.isAuthenticated() || this.#modifiedFiles.size === 0) {
      return;
    }

    if (!this.#runtime) {
      logger.warn('Cannot auto-sync: runtime not available');
      return;
    }

    try {

      const filesToSync = await Promise.all(
        Array.from(this.#modifiedFiles.entries()).map(async ([filePath, _oldContent]) => {
          const file = this.files.get()[filePath];
          // Use current file content, not the old content from #modifiedFiles
          const currentContent = (file as File)?.content || '';

          // Normalize file path to be relative to workdir
          let relativePath: string;
          if (path.isAbsolute(filePath)) {
            // Absolute path - make it relative to workdir
            if (this.#runtime!.type === 'webcontainer') {
              const wc = await (this.#runtime as any).getWebContainer();
              relativePath = path.relative(wc.workdir, filePath);
            } else {
              // For native, files use virtual paths like /home/project/src/App.tsx
              // Strip the WORK_DIR prefix to get the relative path
              relativePath = filePath.startsWith(WORK_DIR + '/')
                ? filePath.slice(WORK_DIR.length + 1)
                : filePath.startsWith(WORK_DIR)
                  ? filePath.slice(WORK_DIR.length)
                  : path.basename(filePath);
            }
          } else {
            // Already relative - use as-is
            relativePath = filePath;
          }

          return {
            filePath: relativePath,
            content: currentContent,
            mimeType: this.#getMimeType(filePath),
            isBinary: (file as File)?.isBinary || false,
          };
        })
      );

      if (filesToSync.length > 0) {
        logger.info(`Auto-syncing ${filesToSync.length} modified files`);
        await ProjectAPI.saveFiles(projectId, filesToSync);
        logger.debug('Auto-sync completed');
      }
    } catch (error) {
      logger.error('Auto-sync failed', error);
      // Don't throw - auto-sync failures shouldn't break the app
    }
  }

  /**
   * Trigger debounced cloud sync
   * Waits 5 seconds after last file change before syncing to avoid too many API calls
   */
  #triggerCloudSync() {
    const chatId = getCurrentChatId();

    // Skip if no chat ID (homepage) or not authenticated
    if (!chatId || !ProjectAPI.isAuthenticated()) {
      return;
    }

    // Clear existing timer
    if (this.#syncTimer) {
      clearTimeout(this.#syncTimer);
    }

    // Set new timer - sync after 5 seconds of no file changes
    this.#syncTimer = setTimeout(async () => {
      try {
        // Get the project ID for this chat
        const projectId = localStorage.getItem(`project-for-chat-${chatId}`);

        if (!projectId) {
          logger.warn('No project ID found for chat, skipping cloud sync');
          return;
        }

        // Skip if it's a temporary/local project ID
        if (projectId.startsWith('local-')) {
          logger.debug('Skipping cloud sync for local project');
          return;
        }

        logger.info(`Starting debounced cloud sync for project ${projectId}...`);
        await this.syncToCloud(projectId);
        logger.info('Cloud sync completed');
      } catch (error) {
        logger.error('Failed to sync to cloud', error);
      }
    }, 5000); // 5 second debounce
  }

  /**
   * Get MIME type for a file based on extension
   */
  #getMimeType(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes: Record<string, string> = {
      '.js': 'application/javascript',
      '.jsx': 'application/javascript',
      '.ts': 'application/typescript',
      '.tsx': 'application/typescript',
      '.json': 'application/json',
      '.html': 'text/html',
      '.css': 'text/css',
      '.scss': 'text/css',
      '.md': 'text/markdown',
      '.txt': 'text/plain',
      '.xml': 'application/xml',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.ico': 'image/x-icon',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.ttf': 'font/ttf',
      '.eot': 'application/vnd.ms-fontobject',
    };
    return mimeTypes[ext] || 'application/octet-stream';
  }
}

function isBinaryFile(buffer: Uint8Array | undefined) {
  if (buffer === undefined) {
    return false;
  }

  return getEncoding(convertToBuffer(buffer), { chunkLength: 100 }) === 'binary';
}

/**
 * Converts a `Uint8Array` into a Node.js `Buffer` by copying the prototype.
 * The goal is to  avoid expensive copies. It does create a new typed array
 * but that's generally cheap as long as it uses the same underlying
 * array buffer.
 */
function convertToBuffer(view: Uint8Array): Buffer {
  return Buffer.from(view.buffer, view.byteOffset, view.byteLength);
}
