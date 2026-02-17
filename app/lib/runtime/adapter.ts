/**
 * Runtime Adapter Interface
 *
 * Unified interface for runtime operations supporting both:
 * - WebContainer (browser-based Node.js)
 * - Native Node.js (Electron desktop)
 *
 * This abstraction enables the app to run seamlessly in both web and desktop modes.
 */

/**
 * Core Runtime Adapter Interface
 */
export interface RuntimeAdapter {
  /**
   * Filesystem operations
   */
  fs: {
    readFile(path: string, encoding?: string): Promise<string | Uint8Array>;
    writeFile(path: string, content: string | Uint8Array): Promise<void>;
    readdir(path: string, options?: ReaddirOptions): Promise<Dirent[]>;
    mkdir(path: string, options?: MkdirOptions): Promise<void>;
    unlink(path: string): Promise<void>;
    rm(path: string, options?: RmOptions): Promise<void>;
    stat(path: string): Promise<Stats>;
    watch(path: string, callback: WatchCallback): Watcher;
  };

  /**
   * Terminal/process operations
   */
  terminal: {
    spawn(command: string, args?: string[], options?: SpawnOptions): Promise<RuntimeProcess>;
  };

  /**
   * System information
   */
  system: {
    platform: 'darwin' | 'win32' | 'linux';
    arch: string;
    homeDir: string;
  };

  /**
   * Working directory operations
   * Converts WebContainer-style paths (/home/project/*) to actual paths
   */
  workingDirectory: string;
  setWorkingDirectory(path: string): Promise<void>;
  resolveAbsolutePath(relativePath: string): string;

  /**
   * Runtime type identifier
   */
  type: 'webcontainer' | 'native';
}

/**
 * Runtime Process Interface
 *
 * Represents a spawned process with stream I/O
 */
export interface RuntimeProcess {
  /**
   * Process ID (can be string for WebContainer compatibility)
   */
  pid: number | string;

  /**
   * Input stream writer (stdin)
   */
  input: WritableStreamDefaultWriter<string>;

  /**
   * Output stream (stdout + stderr combined)
   */
  output: ReadableStream<string>;

  /**
   * Promise that resolves with exit code
   */
  exit: Promise<number>;

  /**
   * Kill the process
   */
  kill(): void;

  /**
   * Resize terminal (if supported)
   */
  resize?(dimensions: { cols: number; rows: number }): void;
}

/**
 * Directory Entry
 */
export interface Dirent {
  name: string;
  path?: string;
  isFile(): boolean;
  isDirectory(): boolean;
}

/**
 * File/Directory Statistics
 */
export interface Stats {
  isFile(): boolean;
  isDirectory(): boolean;
  size: number;
  mtime: Date;
}

/**
 * Process Spawn Options
 */
export interface SpawnOptions {
  /**
   * Working directory
   */
  cwd?: string;

  /**
   * Environment variables
   */
  env?: Record<string, string>;

  /**
   * Use shell
   */
  shell?: boolean;

  /**
   * Terminal dimensions (for PTY)
   */
  terminal?: {
    cols: number;
    rows: number;
  };
}

/**
 * File watcher callback
 */
export type WatchCallback = (event: 'change' | 'rename', filename: string) => void;

/**
 * File watcher handle
 */
export interface Watcher {
  close(): void;
}

/**
 * readdir options
 */
export interface ReaddirOptions {
  recursive?: boolean;
  withFileTypes?: boolean;
}

/**
 * mkdir options
 */
export interface MkdirOptions {
  recursive?: boolean;
}

/**
 * rm options
 */
export interface RmOptions {
  recursive?: boolean;
  force?: boolean;
}
