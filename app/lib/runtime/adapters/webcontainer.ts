/**
 * WebContainer Runtime Adapter
 *
 * Wraps WebContainer API to match RuntimeAdapter interface.
 * Used when running in web browsers.
 */

import { WebContainer } from '@webcontainer/api';
import { WORK_DIR_NAME } from '~/utils/constants';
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
} from '../adapter';

export class WebContainerAdapter implements RuntimeAdapter {
  #webcontainer: Promise<WebContainer>;
  type = 'webcontainer' as const;

  constructor() {
    console.log('[WebContainerAdapter] Initializing...');

    // Boot WebContainer with existing configuration
    this.#webcontainer = WebContainer.boot({
      coep: 'credentialless',
      workdirName: WORK_DIR_NAME,
      forwardPreviewErrors: true,
    });

    this.#webcontainer.then(() => {
      console.log('[WebContainerAdapter] WebContainer booted successfully');
    });
  }

  /**
   * Get the underlying WebContainer instance
   * Used by legacy code that needs direct access
   */
  async getWebContainer(): Promise<WebContainer> {
    return this.#webcontainer;
  }

  /**
   * Filesystem operations
   */
  fs = {
    readFile: async (path: string, encoding?: string): Promise<string | Uint8Array> => {
      const wc = await this.#webcontainer;
      if (encoding) {
        return wc.fs.readFile(path, encoding);
      }
      return wc.fs.readFile(path, 'utf-8');
    },

    writeFile: async (path: string, content: string | Uint8Array): Promise<void> => {
      const wc = await this.#webcontainer;
      await wc.fs.writeFile(path, content);
    },

    readdir: async (path: string, options?: ReaddirOptions): Promise<Dirent[]> => {
      const wc = await this.#webcontainer;
      const entries = await wc.fs.readdir(path, { withFileTypes: true });

      if (options?.recursive) {
        return this.readdirRecursive(path, entries);
      }

      return entries.map((e: any) => ({
        name: e.name,
        path: `${path}/${e.name}`.replace(/\/+/g, '/'),
        isFile: () => e.isFile(),
        isDirectory: () => e.isDirectory(),
      }));
    },

    mkdir: async (path: string, options?: MkdirOptions): Promise<void> => {
      const wc = await this.#webcontainer;
      await wc.fs.mkdir(path, options || {});
    },

    unlink: async (path: string): Promise<void> => {
      const wc = await this.#webcontainer;
      await wc.fs.rm(path);
    },

    rm: async (path: string, options?: RmOptions): Promise<void> => {
      const wc = await this.#webcontainer;
      await wc.fs.rm(path, options);
    },

    stat: async (path: string): Promise<Stats> => {
      const wc = await this.#webcontainer;

      // WebContainer doesn't have stat, so we emulate it
      try {
        // Try reading as file
        const content = await wc.fs.readFile(path);
        const size = typeof content === 'string' ? content.length : (content as Uint8Array).byteLength;
        return {
          isFile: () => true,
          isDirectory: () => false,
          size,
          mtime: new Date(),
        };
      } catch {
        // Try reading as directory
        try {
          await wc.fs.readdir(path);
          return {
            isFile: () => false,
            isDirectory: () => true,
            size: 0,
            mtime: new Date(),
          };
        } catch (error) {
          throw new Error(`Path not found: ${path}`);
        }
      }
    },

    watch: (path: string, callback: WatchCallback) => {
      // WebContainer doesn't support file watching
      console.warn('[WebContainerAdapter] File watching is not supported in WebContainer');
      return {
        close: () => {},
      };
    },
  };

  /**
   * Terminal operations
   */
  terminal = {
    spawn: async (command: string, args?: string[], options?: SpawnOptions): Promise<RuntimeProcess> => {
      const wc = await this.#webcontainer;

      console.log('[WebContainerAdapter] Spawning process:', { command, args, cwd: options?.cwd });

      // WebContainer uses JSH shell
      const process = await wc.spawn(command, args || [], {
        terminal: options?.terminal,
        env: options?.env,
      });

      return {
        pid: 0, // WebContainer doesn't expose real PIDs
        input: process.input.getWriter(),
        output: process.output,
        exit: process.exit,
        kill: () => process.kill(),
        resize: (dims) => process.resize(dims),
      };
    },
  };

  /**
   * System information
   */
  system = {
    platform: 'linux' as const, // WebContainer is always Linux
    arch: 'x64',
    homeDir: '/home/project',
  };

  /**
   * Working directory (always /home/project for WebContainer)
   */
  get workingDirectory(): string {
    return '/home/project';
  }

  /**
   * Set working directory (no-op for WebContainer, always /home/project)
   */
  async setWorkingDirectory(path: string): Promise<void> {
    console.log('[WebContainerAdapter] setWorkingDirectory called with:', path);
    console.log('[WebContainerAdapter] Working directory is always /home/project in WebContainer');
    // No-op: WebContainer always uses /home/project
  }

  /**
   * Resolve absolute path (no transformation needed for WebContainer)
   */
  resolveAbsolutePath(relativePath: string): string {
    // WebContainer paths are already correct, just ensure they start with /home/project
    if (relativePath.startsWith('/home/project')) {
      return relativePath;
    }
    if (relativePath.startsWith('./')) {
      return `/home/project/${relativePath.slice(2)}`;
    }
    if (!relativePath.startsWith('/')) {
      return `/home/project/${relativePath}`;
    }
    return relativePath;
  }

  /**
   * Recursively read directory contents
   */
  private async readdirRecursive(dirPath: string, entries: any[]): Promise<Dirent[]> {
    const wc = await this.#webcontainer;
    const result: Dirent[] = [];

    for (const entry of entries) {
      const fullPath = `${dirPath}/${entry.name}`.replace(/\/+/g, '/');

      result.push({
        name: entry.name,
        path: fullPath,
        isFile: () => entry.isFile(),
        isDirectory: () => entry.isDirectory(),
      });

      if (entry.isDirectory()) {
        try {
          const subEntries = await wc.fs.readdir(fullPath, { withFileTypes: true });
          const subResults = await this.readdirRecursive(fullPath, subEntries);
          result.push(...subResults);
        } catch (error) {
          // Skip directories we can't read
          console.warn('[WebContainerAdapter] Cannot read subdirectory:', fullPath);
        }
      }
    }

    return result;
  }
}
