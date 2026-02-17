import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
import * as os from 'os';
import { dialog, ipcMain, BrowserWindow } from 'electron';

/**
 * Filesystem Service
 *
 * Manages native filesystem operations with security validation.
 * Handles file I/O, directory operations, file watching, and native dialogs.
 */
export class FilesystemService {
  private projectsDir: string;
  private watchers = new Map<string, fsSync.FSWatcher>();
  private mainWindow: BrowserWindow;

  constructor(mainWindow: BrowserWindow) {
    this.mainWindow = mainWindow;
    this.projectsDir = path.join(os.homedir(), 'rax-projects');

    // Ensure projects directory exists
    fs.mkdir(this.projectsDir, { recursive: true }).catch((error) => {
      console.error('[FilesystemService] Failed to create projects directory:', error);
    });

    this.setupIpcHandlers();
    console.log('[FilesystemService] Initialized, projects dir:', this.projectsDir);
  }

  /**
   * Set up IPC handlers for filesystem operations
   */
  private setupIpcHandlers() {
    // File operations
    ipcMain.handle('fs:read', async (event, filePath, encoding) => {
      return this.readFile(filePath, encoding);
    });

    ipcMain.handle('fs:write', async (event, filePath, content) => {
      return this.writeFile(filePath, content);
    });

    ipcMain.handle('fs:readdir', async (event, dirPath, options) => {
      return this.readdir(dirPath, options);
    });

    ipcMain.handle('fs:mkdir', async (event, dirPath, options) => {
      return this.mkdir(dirPath, options);
    });

    ipcMain.handle('fs:unlink', async (event, filePath) => {
      return this.unlink(filePath);
    });

    ipcMain.handle('fs:rm', async (event, targetPath, options) => {
      return this.rm(targetPath, options);
    });

    ipcMain.handle('fs:stat', async (event, targetPath) => {
      return this.stat(targetPath);
    });

    // File watching
    ipcMain.handle('fs:watch', async (event, targetPath) => {
      return this.watch(targetPath);
    });

    ipcMain.handle('fs:unwatch', async (event, listenerId) => {
      return this.unwatch(listenerId);
    });

    // Native dialogs
    ipcMain.handle('dialog:open-file', async (event, options) => {
      return this.openFileDialog(options);
    });

    ipcMain.handle('dialog:open-folder', async (event, options) => {
      return this.openFolderDialog(options);
    });

    ipcMain.handle('dialog:save-file', async (event, options) => {
      return this.saveFileDialog(options);
    });

    ipcMain.handle('dialog:select-directory', async (event) => {
      return this.selectDirectory();
    });

    // System information
    ipcMain.handle('system:home-dir', async () => {
      return os.homedir();
    });
  }

  /**
   * Read file contents
   */
  private async readFile(filePath: string, encoding?: string): Promise<string | Uint8Array> {
    try {
      this.validatePath(filePath);

      const content = await fs.readFile(filePath, encoding ? { encoding: encoding as BufferEncoding } : undefined);
      return content;
    } catch (error: any) {
      console.error('[FilesystemService] Read error:', error);
      throw new Error(`Failed to read file: ${error.message}`);
    }
  }

  /**
   * Write file contents
   */
  private async writeFile(filePath: string, content: string | Uint8Array): Promise<void> {
    try {
      this.validatePath(filePath);

      // Ensure directory exists
      await fs.mkdir(path.dirname(filePath), { recursive: true });

      await fs.writeFile(filePath, content);
      console.log('[FilesystemService] File written:', filePath);
    } catch (error: any) {
      console.error('[FilesystemService] Write error:', error);
      throw new Error(`Failed to write file: ${error.message}`);
    }
  }

  /**
   * Read directory contents
   */
  private async readdir(dirPath: string, options?: { recursive?: boolean }): Promise<any[]> {
    try {
      this.validatePath(dirPath);

      const entries = await fs.readdir(dirPath, { withFileTypes: true });

      if (options?.recursive) {
        return this.readdirRecursive(dirPath, entries);
      }

      return entries.map((e) => ({
        name: e.name,
        path: path.join(dirPath, e.name),
        isFile: e.isFile(),
        isDirectory: e.isDirectory(),
      }));
    } catch (error: any) {
      console.error('[FilesystemService] Readdir error:', error);
      throw new Error(`Failed to read directory: ${error.message}`);
    }
  }

  /**
   * Recursively read directory contents
   */
  private async readdirRecursive(dirPath: string, entries: any[]): Promise<any[]> {
    const result: any[] = [];

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      result.push({
        name: entry.name,
        path: fullPath,
        isFile: entry.isFile(),
        isDirectory: entry.isDirectory(),
      });

      if (entry.isDirectory()) {
        try {
          const subEntries = await fs.readdir(fullPath, { withFileTypes: true });
          const subResults = await this.readdirRecursive(fullPath, subEntries);
          result.push(...subResults);
        } catch (error) {
          // Skip directories we can't read (permissions, etc.)
          console.warn('[FilesystemService] Cannot read subdirectory:', fullPath);
        }
      }
    }

    return result;
  }

  /**
   * Create directory
   */
  private async mkdir(dirPath: string, options?: { recursive?: boolean }): Promise<void> {
    try {
      this.validatePath(dirPath);
      await fs.mkdir(dirPath, options);
      console.log('[FilesystemService] Directory created:', dirPath);
    } catch (error: any) {
      console.error('[FilesystemService] Mkdir error:', error);
      throw new Error(`Failed to create directory: ${error.message}`);
    }
  }

  /**
   * Delete file
   */
  private async unlink(filePath: string): Promise<void> {
    try {
      this.validatePath(filePath);
      await fs.unlink(filePath);
      console.log('[FilesystemService] File deleted:', filePath);
    } catch (error: any) {
      console.error('[FilesystemService] Unlink error:', error);
      throw new Error(`Failed to delete file: ${error.message}`);
    }
  }

  /**
   * Remove file or directory
   */
  private async rm(targetPath: string, options?: { recursive?: boolean; force?: boolean }): Promise<void> {
    try {
      this.validatePath(targetPath);
      await fs.rm(targetPath, options);
      console.log('[FilesystemService] Removed:', targetPath);
    } catch (error: any) {
      console.error('[FilesystemService] Remove error:', error);
      throw new Error(`Failed to remove: ${error.message}`);
    }
  }

  /**
   * Get file/directory stats
   */
  private async stat(targetPath: string): Promise<any> {
    try {
      this.validatePath(targetPath);

      const stats = await fs.stat(targetPath);

      return {
        isFile: stats.isFile(),
        isDirectory: stats.isDirectory(),
        size: stats.size,
        mtime: stats.mtime.toISOString(),
      };
    } catch (error: any) {
      console.error('[FilesystemService] Stat error:', error);
      throw new Error(`Failed to stat: ${error.message}`);
    }
  }

  /**
   * Watch file or directory for changes
   */
  private watch(targetPath: string): string {
    try {
      this.validatePath(targetPath);

      const listenerId = `watcher-${Date.now()}-${Math.random().toString(36).slice(2)}`;

      const watcher = fsSync.watch(
        targetPath,
        { recursive: true },
        (eventType, filename) => {
          this.mainWindow.webContents.send('fs:watch-event', {
            listenerId,
            eventType,
            filename,
          });
        }
      );

      this.watchers.set(listenerId, watcher);
      console.log('[FilesystemService] Watching:', targetPath, 'ID:', listenerId);

      return listenerId;
    } catch (error: any) {
      console.error('[FilesystemService] Watch error:', error);
      throw new Error(`Failed to watch: ${error.message}`);
    }
  }

  /**
   * Stop watching
   */
  private unwatch(listenerId: string): void {
    const watcher = this.watchers.get(listenerId);

    if (watcher) {
      watcher.close();
      this.watchers.delete(listenerId);
      console.log('[FilesystemService] Stopped watching:', listenerId);
    }
  }

  /**
   * Open file dialog
   */
  private async openFileDialog(options?: any): Promise<string | null> {
    try {
      const result = await dialog.showOpenDialog(this.mainWindow, {
        properties: ['openFile'],
        defaultPath: this.projectsDir,
        ...options,
      });

      return result.canceled ? null : result.filePaths[0];
    } catch (error: any) {
      console.error('[FilesystemService] Open file dialog error:', error);
      throw new Error(`Failed to open file dialog: ${error.message}`);
    }
  }

  /**
   * Open folder dialog
   */
  private async openFolderDialog(options?: any): Promise<string | null> {
    try {
      const result = await dialog.showOpenDialog(this.mainWindow, {
        properties: ['openDirectory', 'createDirectory'],
        title: 'Select Project Folder',
        defaultPath: this.projectsDir,
        ...options,
      });

      return result.canceled ? null : result.filePaths[0];
    } catch (error: any) {
      console.error('[FilesystemService] Open folder dialog error:', error);
      throw new Error(`Failed to open folder dialog: ${error.message}`);
    }
  }

  /**
   * Save file dialog
   */
  private async saveFileDialog(options?: any): Promise<string | null> {
    try {
      const result = await dialog.showSaveDialog(this.mainWindow, {
        defaultPath: this.projectsDir,
        ...options,
      });

      return result.canceled ? null : result.filePath || null;
    } catch (error: any) {
      console.error('[FilesystemService] Save file dialog error:', error);
      throw new Error(`Failed to save file dialog: ${error.message}`);
    }
  }

  /**
   * Select directory for working directory
   */
  private async selectDirectory(): Promise<{ canceled: boolean; filePaths: string[] }> {
    try {
      const result = await dialog.showOpenDialog(this.mainWindow, {
        properties: ['openDirectory', 'createDirectory'],
        title: 'Select Working Directory',
        message: 'Choose where your project files will be saved',
        defaultPath: this.projectsDir,
      });

      return {
        canceled: result.canceled,
        filePaths: result.filePaths,
      };
    } catch (error: any) {
      console.error('[FilesystemService] Select directory error:', error);
      throw new Error(`Failed to select directory: ${error.message}`);
    }
  }

  /**
   * Validate path for security
   */
  private validatePath(filePath: string): void {
    // Basic validation to prevent path traversal attacks
    const normalized = path.normalize(filePath);

    // Don't allow paths that escape via ".."
    if (normalized.includes('..')) {
      throw new Error('Invalid path: path traversal detected');
    }

    // Don't allow absolute paths to system directories
    const systemDirs = ['/System', '/usr', '/bin', '/sbin', '/etc', 'C:\\Windows', 'C:\\Program Files'];
    const isSystemPath = systemDirs.some((dir) => normalized.startsWith(dir));

    if (isSystemPath) {
      console.warn('[FilesystemService] Blocked access to system directory:', normalized);
      throw new Error('Invalid path: access to system directories is restricted');
    }
  }

  /**
   * Cleanup watchers
   */
  cleanup() {
    console.log('[FilesystemService] Cleaning up watchers...');

    for (const [id, watcher] of this.watchers) {
      try {
        watcher.close();
      } catch (error) {
        console.error(`[FilesystemService] Failed to close watcher ${id}:`, error);
      }
    }

    this.watchers.clear();
    console.log('[FilesystemService] Cleanup complete');
  }

  /**
   * Update window reference (for when window is recreated)
   */
  updateWindow(newWindow: BrowserWindow) {
    this.mainWindow = newWindow;
    console.log('[FilesystemService] Window reference updated');
  }
}
