/**
 * Native Runtime Adapter
 *
 * Native Node.js implementation via Electron IPC.
 * Used when running in Electron desktop app.
 */

import type {
  RuntimeAdapter,
  RuntimeProcess,
  Dirent,
  Stats,
  SpawnOptions,
  ReaddirOptions,
  MkdirOptions,
  RmOptions,
  WatchCallback,
  Watcher,
} from '../adapter';

export class NativeAdapter implements RuntimeAdapter {
  type = 'native' as const;
  private _workingDirectory: string;
  private _homeDir: string = '';
  private _isInitialized: boolean = false;

  constructor() {
    console.log('[NativeAdapter] Initializing...');

    if (!window.electronAPI) {
      throw new Error('ElectronAPI not found. Are you running in Electron?');
    }

    // Don't create a temp directory in constructor - wait for proper initialization
    // This prevents creating hundreds of unused temp directories
    this._workingDirectory = '';

    // Load home directory asynchronously
    this.initializeHomeDir();

    console.log('[NativeAdapter] Successfully initialized (working directory will be set on first use)');
  }

  private async initializeHomeDir() {
    try {
      this._homeDir = await window.electronAPI!.system.homeDir();
      console.log('[NativeAdapter] Home directory loaded:', this._homeDir);
      // Note: Don't set a default working directory here
      // Wait for initializeWorkingDirectory() to set the chat-specific path
    } catch (error) {
      console.error('[NativeAdapter] Failed to load home directory:', error);
    }
  }

  /**
   * Filesystem operations (with automatic path translation)
   */
  fs = {
    readFile: async (path: string, encoding?: string): Promise<string | Uint8Array> => {
      const absolutePath = this.resolveAbsolutePath(path);
      return window.electronAPI!.fs.readFile(absolutePath, encoding);
    },

    writeFile: async (path: string, content: string | Uint8Array): Promise<void> => {
      const absolutePath = this.resolveAbsolutePath(path);
      console.log('[NativeAdapter] Writing file:', { original: path, resolved: absolutePath });
      return window.electronAPI!.fs.writeFile(absolutePath, content);
    },

    readdir: async (path: string, options?: ReaddirOptions): Promise<Dirent[]> => {
      const absolutePath = this.resolveAbsolutePath(path);
      return window.electronAPI!.fs.readdir(absolutePath, options);
    },

    mkdir: async (path: string, options?: MkdirOptions): Promise<void> => {
      const absolutePath = this.resolveAbsolutePath(path);
      console.log('[NativeAdapter] Creating directory:', { original: path, resolved: absolutePath });
      return window.electronAPI!.fs.mkdir(absolutePath, options);
    },

    unlink: async (path: string): Promise<void> => {
      const absolutePath = this.resolveAbsolutePath(path);
      return window.electronAPI!.fs.unlink(absolutePath);
    },

    rm: async (path: string, options?: RmOptions): Promise<void> => {
      const absolutePath = this.resolveAbsolutePath(path);
      return window.electronAPI!.fs.rm(absolutePath, options);
    },

    stat: async (path: string): Promise<Stats> => {
      const absolutePath = this.resolveAbsolutePath(path);
      return window.electronAPI!.fs.stat(absolutePath);
    },

    watch: (path: string, callback: WatchCallback): Watcher => {
      const absolutePath = this.resolveAbsolutePath(path);
      const listenerId = window.electronAPI!.fs.watch(absolutePath, (event: string, filename: string) => {
        callback(event as 'change' | 'rename', filename);
      });

      return {
        close: () => window.electronAPI!.fs.unwatch(listenerId),
      };
    },
  };

  /**
   * Terminal operations
   */
  terminal = {
    spawn: async (command: string, args?: string[], options?: SpawnOptions): Promise<RuntimeProcess> => {
      console.log('[NativeAdapter] Spawning process:', { command, args, cwd: options?.cwd });

      const { id, pid } = await window.electronAPI!.terminal.spawn(command, args, options);

      // Create stream bridges for terminal I/O
      const inputWriter = this.createInputWriter(id);
      const outputStream = this.createOutputStream(id);
      const exitPromise = this.waitForExit(id);

      return {
        pid,
        input: inputWriter,
        output: outputStream,
        exit: exitPromise,
        kill: () => window.electronAPI!.terminal.kill(id),
        resize: (dims) => window.electronAPI!.terminal.resize(id, dims.cols, dims.rows),
      };
    },
  };

  /**
   * System information
   */
  system = {
    get platform(): 'darwin' | 'win32' | 'linux' {
      return window.electronAPI!.system.platform;
    },
    get arch(): string {
      return window.electronAPI!.system.arch;
    },
    get homeDir(): string {
      // Return synchronously - will be populated by preload
      // For async calls, use window.electronAPI.system.homeDir()
      return '~'; // Placeholder, actual value loaded async
    },
  };

  /**
   * Get current working directory
   */
  get workingDirectory(): string {
    return this._workingDirectory;
  }

  /**
   * Set working directory for file operations
   * Creates the directory if it doesn't exist
   */
  async setWorkingDirectory(path: string): Promise<void> {
    console.log('[NativeAdapter] Setting working directory:', path);

    // Resolve tilde to home directory
    let resolvedPath = path;
    if (path.startsWith('~')) {
      if (!this._homeDir) {
        this._homeDir = await window.electronAPI!.system.homeDir();
      }
      resolvedPath = path.replace('~', this._homeDir);
    }

    this._workingDirectory = resolvedPath;

    // Ensure directory exists
    try {
      await window.electronAPI!.fs.mkdir(resolvedPath, { recursive: true });
      this._isInitialized = true;
      console.log('[NativeAdapter] Working directory set and initialized:', resolvedPath);
    } catch (error) {
      console.error('[NativeAdapter] Failed to create working directory:', error);
      throw error;
    }
  }

  /**
   * Resolve WebContainer-style paths to actual filesystem paths
   * Converts paths like:
   * - /home/project/file.js -> {workingDir}/file.js
   * - ./file.js -> {workingDir}/file.js
   * - file.js -> {workingDir}/file.js
   * - /absolute/path -> /absolute/path (unchanged)
   */
  resolveAbsolutePath(relativePath: string): string {
    // If working directory not set yet, throw error
    if (!this._workingDirectory) {
      throw new Error(
        '[NativeAdapter] Working directory not initialized. Call setWorkingDirectory() before file operations.'
      );
    }

    // Already an absolute path outside of WebContainer format
    if (relativePath.startsWith('/') && !relativePath.startsWith('/home/project')) {
      return relativePath;
    }

    // WebContainer-style path: /home/project/* -> convert to working directory
    if (relativePath.startsWith('/home/project/')) {
      const pathWithoutPrefix = relativePath.replace('/home/project/', '');
      return `${this._workingDirectory}/${pathWithoutPrefix}`;
    }

    // WebContainer root: /home/project -> convert to working directory
    if (relativePath === '/home/project') {
      return this._workingDirectory;
    }

    // Relative paths (./ or just filename) -> resolve relative to working directory
    if (relativePath.startsWith('./')) {
      return `${this._workingDirectory}/${relativePath.slice(2)}`;
    }

    // Plain filename -> resolve relative to working directory
    if (!relativePath.startsWith('/')) {
      return `${this._workingDirectory}/${relativePath}`;
    }

    // Fallback: return as-is
    return relativePath;
  }

  /**
   * Create writable stream for terminal input
   */
  private createInputWriter(processId: string): WritableStreamDefaultWriter<string> {
    return new WritableStreamDefaultWriter(
      new WritableStream({
        write(chunk: string) {
          window.electronAPI!.terminal.write(processId, chunk);
        },
      })
    );
  }

  /**
   * Create readable stream for terminal output
   */
  private createOutputStream(processId: string): ReadableStream<string> {
    return new ReadableStream({
      start(controller) {
        // Listen for data events
        window.electronAPI!.terminal.onData(processId, (data: string) => {
          controller.enqueue(data);
        });

        // Listen for exit event to close stream
        window.electronAPI!.terminal.onExit(processId, () => {
          controller.close();
        });
      },
    });
  }

  /**
   * Wait for process exit
   */
  private waitForExit(processId: string): Promise<number> {
    return new Promise((resolve) => {
      window.electronAPI!.terminal.onExit(processId, (exitCode: number) => {
        resolve(exitCode);
      });
    });
  }

  /**
   * Open native file dialog
   */
  async openFileDialog(options?: any): Promise<string | null> {
    return window.electronAPI!.dialog.openFile(options);
  }

  /**
   * Open native folder dialog
   */
  async openFolderDialog(options?: any): Promise<string | null> {
    return window.electronAPI!.dialog.openFolder(options);
  }

  /**
   * Open native save file dialog
   */
  async saveFileDialog(options?: any): Promise<string | null> {
    return window.electronAPI!.dialog.saveFile(options);
  }

  /**
   * Get home directory path (async)
   */
  async getHomeDir(): Promise<string> {
    return window.electronAPI!.system.homeDir();
  }
}
