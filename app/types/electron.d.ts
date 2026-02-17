/**
 * Electron API TypeScript Definitions
 *
 * Defines the electronAPI interface exposed by the preload script.
 */

export interface ElectronAPI {
  /**
   * Filesystem operations
   */
  fs: {
    readFile(path: string, encoding?: string): Promise<string | Uint8Array>;
    writeFile(path: string, content: string | Uint8Array): Promise<void>;
    readdir(path: string, options?: { recursive?: boolean }): Promise<any[]>;
    mkdir(path: string, options?: { recursive?: boolean }): Promise<void>;
    unlink(path: string): Promise<void>;
    rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
    stat(path: string): Promise<any>;
    watch(path: string, callback: (event: string, filename: string) => void): string;
    unwatch(listenerId: string): void;
  };

  /**
   * Terminal operations
   */
  terminal: {
    spawn(cmd: string, args?: string[], options?: any): Promise<{ id: string; pid: number }>;
    write(id: string, data: string): void;
    resize(id: string, cols: number, rows: number): void;
    kill(id: string): void;
    onData(id: string, callback: (data: string) => void): void;
    onExit(id: string, callback: (code: number) => void): void;
  };

  /**
   * Native file dialogs
   */
  dialog: {
    openFile(options?: any): Promise<string | null>;
    openFolder(options?: any): Promise<string | null>;
    saveFile(options?: any): Promise<string | null>;
  };

  /**
   * Directory selection
   */
  selectDirectory(): Promise<{ canceled: boolean; filePaths: string[] }>;

  /**
   * System information
   */
  system: {
    platform: 'darwin' | 'win32' | 'linux';
    arch: string;
    homeDir(): Promise<string>;
  };

  /**
   * App-level operations
   */
  app: {
    resetFirstLaunch(): Promise<boolean>;
    isFirstLaunch(): Promise<boolean>;
    openExternal(url: string): Promise<boolean>;
  };

  /**
   * Port scanning for native preview
   */
  ports: {
    check(port: number): Promise<boolean>;
    scan(ports: number[]): Promise<number[]>;
  };

  /**
   * Project import operations
   */
  projectImport: {
    selectLocalProject(): Promise<string | null>;
    selectDestinationFolder(): Promise<string | null>;
    validatePath(path: string): Promise<boolean>;
    validateProject(path: string): Promise<{ valid: boolean; message?: string }>;
    cloneGitRepository(
      repoUrl: string,
      destinationPath: string,
      options?: { branch?: string; token?: string }
    ): Promise<{ success: boolean; error?: string; clonedPath?: string }>;
    getGitRemoteUrl(projectPath: string): Promise<string | null>;
    getGitStatus(projectPath: string): Promise<{
      currentBranch: string;
      uncommittedChanges: number;
      hasRemote: boolean;
      remoteUrl: string | null;
    } | null>;
    commitChanges(projectPath: string, message: string): Promise<{ success: boolean; error?: string }>;
    pushToGitRemote(
      projectPath: string,
      remoteName?: string,
      branch?: string
    ): Promise<{ success: boolean; error?: string }>;
    getChangedFiles(projectPath: string): Promise<string[]>;
    getGitDiff(projectPath: string): Promise<string>;
    isGitInstalled(): Promise<boolean>;
  };

  /**
   * Event listeners
   */
  on(channel: string, callback: (...args: any[]) => void): void;
  off(channel: string, callback: (...args: any[]) => void): void;
}

/**
 * Extend Window interface with electronAPI
 */
declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export { };
