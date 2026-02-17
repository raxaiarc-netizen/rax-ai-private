import { contextBridge, ipcRenderer } from 'electron';

/**
 * Secure IPC Bridge
 *
 * This file runs in an isolated context with access to both Node.js and DOM APIs.
 * It exposes a limited, secure API to the renderer process via contextBridge.
 *
 * Security principles:
 * - No direct Node.js access in renderer
 * - All operations validated in main process
 * - No eval() or unsafe code execution
 * - Input validation and sanitization
 */

// Type-safe API definition
export interface ElectronAPI {
  // Filesystem operations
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

  // Terminal operations
  terminal: {
    spawn(cmd: string, args?: string[], options?: any): Promise<{ id: string; pid: number }>;
    write(id: string, data: string): void;
    resize(id: string, cols: number, rows: number): void;
    kill(id: string): void;
    onData(id: string, callback: (data: string) => void): void;
    onExit(id: string, callback: (code: number) => void): void;
  };

  // File dialogs
  dialog: {
    openFile(options?: any): Promise<string | null>;
    openFolder(options?: any): Promise<string | null>;
    saveFile(options?: any): Promise<string | null>;
  };

  // Directory selection
  selectDirectory(): Promise<{ canceled: boolean; filePaths: string[] }>;

  // System information
  system: {
    platform: 'darwin' | 'win32' | 'linux';
    arch: string;
    homeDir(): Promise<string>;
  };

  // Port scanning for native preview
  ports: {
    check(port: number): Promise<boolean>;
    scan(ports: number[]): Promise<number[]>;
  };

  // App operations
  app: {
    resetFirstLaunch(): Promise<boolean>;
    isFirstLaunch(): Promise<boolean>;
    openExternal(url: string): Promise<boolean>;
  };

  // Storage operations
  storage: {
    // Chats
    saveChat(chat: any): Promise<void>;
    getChat(chatId: string, userId: string): Promise<any>;
    listChats(userId: string, limit: number, offset: number): Promise<any>;
    deleteChat(chatId: string, userId: string): Promise<void>;

    // Projects
    createProject(project: any): Promise<any>;
    getProject(projectId: string, userId: string): Promise<any>;
    listProjects(userId: string, status: string, limit: number, offset: number): Promise<any>;
    updateProject(projectId: string, userId: string, updates: any): Promise<void>;
    deleteProject(projectId: string, userId: string): Promise<void>;

    // Files
    saveFile(projectId: string, filePath: string, content: string | Uint8Array): Promise<void>;
    getFile(projectId: string, filePath: string): Promise<string | Uint8Array>;
    deleteFile(projectId: string, filePath: string): Promise<void>;
    listFiles(projectId: string): Promise<any[]>;

    // Snapshots
    saveSnapshot(chatId: string, snapshot: Uint8Array): Promise<void>;
    getSnapshot(chatId: string): Promise<Uint8Array | null>;

    // Project directory resolution
    getProjectDir(projectId: string): Promise<string | null>;
  };

  // Project import operations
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

  // Vercel deployment operations
  vercel: {
    saveToken(params: { token: string }): Promise<void>;
    getToken(): Promise<{ hasToken: boolean }>;
    removeToken(): Promise<void>;
    listProjects(): Promise<Array<{ id: string; name: string; framework: string | null }>>;
    isProjectAvailable(params: { name: string }): Promise<{ available: boolean; error?: string }>;
    createProject(params: { name: string; chatId: string; framework?: string }): Promise<{
      projectId: string;
      projectName: string;
      deploymentUrl: string | null;
    }>;
    deploy(params: {
      projectName: string;
      chatId: string;
      files: Record<string, string>;
      framework?: string;
    }): Promise<{ url: string; deploymentId: string; projectId: string }>;
    getDeployments(params: { projectId: string }): Promise<Array<{
      uid: string;
      url: string;
      state: string;
      createdAt: number;
      target: string;
      readyState: string;
    }>>;
    disconnect(params: { chatId: string }): Promise<void>;
  };

  // Event listeners
  on(channel: string, callback: (...args: any[]) => void): void;
  off(channel: string, callback: (...args: any[]) => void): void;
}

// Expose API to renderer via contextBridge
const electronAPI: ElectronAPI = {
  // Filesystem operations
  fs: {
    readFile: (path: string, encoding?: string) =>
      ipcRenderer.invoke('fs:read', path, encoding),

    writeFile: (path: string, content: string | Uint8Array) =>
      ipcRenderer.invoke('fs:write', path, content),

    readdir: (path: string, options?: { recursive?: boolean }) =>
      ipcRenderer.invoke('fs:readdir', path, options),

    mkdir: (path: string, options?: { recursive?: boolean }) =>
      ipcRenderer.invoke('fs:mkdir', path, options),

    unlink: (path: string) =>
      ipcRenderer.invoke('fs:unlink', path),

    rm: (path: string, options?: { recursive?: boolean; force?: boolean }) =>
      ipcRenderer.invoke('fs:rm', path, options),

    stat: (path: string) =>
      ipcRenderer.invoke('fs:stat', path),

    watch: (path: string, callback: (event: string, filename: string) => void) => {
      const listenerId = Math.random().toString(36).slice(2);

      // Forward watch events to callback
      const handler = (_: any, data: { listenerId: string; eventType: string; filename: string }) => {
        if (data.listenerId === listenerId) {
          callback(data.eventType, data.filename);
        }
      };

      ipcRenderer.on('fs:watch-event', handler);

      // Start watching
      ipcRenderer.invoke('fs:watch', path).then((id) => {
        // Store the actual watcher ID from main process
        (callback as any).__listenerId = id;
      });

      return listenerId;
    },

    unwatch: (listenerId: string) => {
      ipcRenderer.invoke('fs:unwatch', listenerId);
      ipcRenderer.removeAllListeners('fs:watch-event');
    },
  },

  // Terminal operations
  terminal: {
    spawn: (cmd: string, args?: string[], options?: any) =>
      ipcRenderer.invoke('terminal:spawn', cmd, args, options),

    write: (id: string, data: string) =>
      ipcRenderer.invoke('terminal:write', id, data),

    resize: (id: string, cols: number, rows: number) =>
      ipcRenderer.invoke('terminal:resize', id, cols, rows),

    kill: (id: string) =>
      ipcRenderer.invoke('terminal:kill', id),

    onData: (id: string, callback: (data: string) => void) => {
      const channel = `terminal:${id}:data`;
      const handler = (_: any, data: string) => callback(data);
      ipcRenderer.on(channel, handler);
    },

    onExit: (id: string, callback: (code: number) => void) => {
      const channel = `terminal:${id}:exit`;
      const handler = (_: any, code: number) => callback(code);
      ipcRenderer.on(channel, handler);
    },
  },

  // File dialogs
  dialog: {
    openFile: (options?: any) =>
      ipcRenderer.invoke('dialog:open-file', options),

    openFolder: (options?: any) =>
      ipcRenderer.invoke('dialog:open-folder', options),

    saveFile: (options?: any) =>
      ipcRenderer.invoke('dialog:save-file', options),
  },

  // Directory selection
  selectDirectory: () =>
    ipcRenderer.invoke('dialog:select-directory'),

  // System information
  system: {
    platform: process.platform as 'darwin' | 'win32' | 'linux',
    arch: process.arch,
    homeDir: () => ipcRenderer.invoke('system:home-dir'),
  },

  // Port scanning for native preview
  ports: {
    check: (port: number) => ipcRenderer.invoke('ports:check', port),
    scan: (ports: number[]) => ipcRenderer.invoke('ports:scan', ports),
  },

  // App operations
  app: {
    resetFirstLaunch: () => ipcRenderer.invoke('app:resetFirstLaunch'),
    isFirstLaunch: () => ipcRenderer.invoke('app:isFirstLaunch'),
    openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url),
  },

  // Storage operations
  storage: {
    // Chats
    saveChat: (chat: any) => ipcRenderer.invoke('storage:saveChat', chat),
    getChat: (chatId: string, userId: string) => ipcRenderer.invoke('storage:getChat', chatId, userId),
    listChats: (userId: string, limit: number, offset: number) =>
      ipcRenderer.invoke('storage:listChats', userId, limit, offset),
    deleteChat: (chatId: string, userId: string) => ipcRenderer.invoke('storage:deleteChat', chatId, userId),

    // Projects
    createProject: (project: any) => ipcRenderer.invoke('storage:createProject', project),
    getProject: (projectId: string, userId: string) =>
      ipcRenderer.invoke('storage:getProject', projectId, userId),
    listProjects: (userId: string, status: string, limit: number, offset: number) =>
      ipcRenderer.invoke('storage:listProjects', userId, status, limit, offset),
    updateProject: (projectId: string, userId: string, updates: any) =>
      ipcRenderer.invoke('storage:updateProject', projectId, userId, updates),
    deleteProject: (projectId: string, userId: string) =>
      ipcRenderer.invoke('storage:deleteProject', projectId, userId),

    // Files
    saveFile: (projectId: string, filePath: string, content: string | Uint8Array) =>
      ipcRenderer.invoke('storage:saveFile', projectId, filePath, content),
    getFile: (projectId: string, filePath: string) =>
      ipcRenderer.invoke('storage:getFile', projectId, filePath),
    deleteFile: (projectId: string, filePath: string) =>
      ipcRenderer.invoke('storage:deleteFile', projectId, filePath),
    listFiles: (projectId: string) => ipcRenderer.invoke('storage:listFiles', projectId),

    // Snapshots
    saveSnapshot: (chatId: string, snapshot: Uint8Array) =>
      ipcRenderer.invoke('storage:saveSnapshot', chatId, snapshot),
    getSnapshot: (chatId: string) => ipcRenderer.invoke('storage:getSnapshot', chatId),

    // Project directory resolution
    getProjectDir: (projectId: string) => ipcRenderer.invoke('storage:getProjectDir', projectId),
  },

  // Project import operations
  projectImport: {
    selectLocalProject: () =>
      ipcRenderer.invoke('projectImport:selectLocalProject'),

    selectDestinationFolder: () =>
      ipcRenderer.invoke('projectImport:selectDestinationFolder'),

    validatePath: (path: string) =>
      ipcRenderer.invoke('projectImport:validatePath', path),

    validateProject: (path: string) =>
      ipcRenderer.invoke('projectImport:validateProject', path),

    cloneGitRepository: (
      repoUrl: string,
      destinationPath: string,
      options?: { branch?: string; token?: string }
    ) =>
      ipcRenderer.invoke('projectImport:cloneGitRepository', repoUrl, destinationPath, options),

    getGitRemoteUrl: (projectPath: string) =>
      ipcRenderer.invoke('projectImport:getGitRemoteUrl', projectPath),

    getGitStatus: (projectPath: string) =>
      ipcRenderer.invoke('projectImport:getGitStatus', projectPath),

    commitChanges: (projectPath: string, message: string) =>
      ipcRenderer.invoke('projectImport:commitChanges', projectPath, message),

    pushToGitRemote: (projectPath: string, remoteName?: string, branch?: string) =>
      ipcRenderer.invoke('projectImport:pushToGitRemote', projectPath, remoteName, branch),

    getChangedFiles: (projectPath: string) =>
      ipcRenderer.invoke('projectImport:getChangedFiles', projectPath),

    getGitDiff: (projectPath: string) =>
      ipcRenderer.invoke('projectImport:getGitDiff', projectPath),

    isGitInstalled: () =>
      ipcRenderer.invoke('projectImport:isGitInstalled'),
  },

  // Vercel deployment operations
  vercel: {
    saveToken: (params: { token: string }) =>
      ipcRenderer.invoke('vercel:save-token', params),

    getToken: () =>
      ipcRenderer.invoke('vercel:get-token'),

    removeToken: () =>
      ipcRenderer.invoke('vercel:remove-token'),

    listProjects: () =>
      ipcRenderer.invoke('vercel:list-projects'),

    isProjectAvailable: (params: { name: string }) =>
      ipcRenderer.invoke('vercel:is-project-available', params),

    createProject: (params: { name: string; chatId: string; framework?: string }) =>
      ipcRenderer.invoke('vercel:create-project', params),

    deploy: (params: {
      projectName: string;
      chatId: string;
      files: Record<string, string>;
      framework?: string;
    }) =>
      ipcRenderer.invoke('vercel:deploy', params),

    getDeployments: (params: { projectId: string }) =>
      ipcRenderer.invoke('vercel:get-deployments', params),

    disconnect: (params: { chatId: string }) =>
      ipcRenderer.invoke('vercel:disconnect', params),
  },

  // Event listeners
  on: (channel: string, callback: (...args: any[]) => void) => {
    ipcRenderer.on(channel, (_, ...args) => callback(...args));
  },

  off: (channel: string, callback: (...args: any[]) => void) => {
    ipcRenderer.removeListener(channel, callback);
  },
};

// Expose to renderer
contextBridge.exposeInMainWorld('electronAPI', electronAPI);

console.log('[Preload] ElectronAPI exposed to renderer');
