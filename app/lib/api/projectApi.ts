/**
 * Client-side API for project operations
 * Uses Supabase cookie-based authentication
 */
import { getSupabaseBrowserClient } from '~/lib/supabase/client';

export interface ProjectListItem {
  id: string;
  name: string;
  description: string | null;
  framework: string | null;
  status: string;
  file_count: number;
  total_size_bytes: number;
  created_at: number;
  updated_at: number;
  last_accessed_at: number | null;
}

export interface Project {
  id: string;
  user_id: string;
  chat_id: string | null;
  name: string;
  description: string | null;
  framework: string | null;
  template: string | null;
  status: 'active' | 'archived' | 'deleted';
  total_size_bytes: number;
  file_count: number;
  source_type?: 'template' | 'imported-local' | 'imported-github';
  git_remote_url?: string | null;
  local_path?: string | null;
  created_at: number;
  updated_at: number;
  last_accessed_at: number | null;
}

export interface ProjectFile {
  path: string;
  content: string;
  mimeType: string | null;
  isBinary: boolean;
  size: number;
  hash: string | null;
  updatedAt: number;
}

export class ProjectAPI {
  /**
   * Detect if running in Electron environment
   */
  private static isElectron(): boolean {
    return typeof window !== 'undefined' && !!(window as any).electronAPI?.storage;
  }

  /**
   * Get current user ID from Supabase session
   */
  private static async getCurrentUserId(): Promise<string> {
    const supabase = getSupabaseBrowserClient();
    const { data: { session } } = await supabase.auth.getSession();

    if (!session?.user?.id) {
      throw new Error('User not authenticated');
    }

    return session.user.id;
  }

  /**
   * Convert ISO timestamp to numeric timestamp
   */
  private static toNumericTimestamp(timestamp: string | number): number {
    return typeof timestamp === 'string' ? new Date(timestamp).getTime() : timestamp;
  }

  /**
   * Make authenticated requests using Supabase cookies
   * Cookies are sent automatically with fetch requests
   */
  private static async fetchWithAuth(url: string, options: RequestInit = {}) {
    const response = await fetch(url, {
      ...options,
      credentials: 'include', // Include cookies in the request
      headers: {
        ...options.headers,
        'Content-Type': 'application/json',
      },
    });

    if (response.status === 401) {
      throw new Error('Authentication required. Please sign in.');
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Request failed' }));
      throw new Error(error.error || 'Request failed');
    }

    return response.json();
  }

  /**
   * Create a new project
   */
  static async createProject(data: {
    name: string;
    description?: string;
    framework?: string;
    template?: string;
    chatId?: string;
    localPath?: string; // Optional: user-selected directory for the project
  }): Promise<Project> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      const now = new Date().toISOString();
      const project = {
        id: crypto.randomUUID(),
        user_id: userId,
        chat_id: data.chatId || null,
        name: data.name,
        description: data.description || null,
        framework: data.framework || null,
        template: data.template || null,
        status: 'active' as const,
        total_size_bytes: 0,
        file_count: 0,
        local_path: data.localPath || null, // Pass directory to StorageService
        created_at: now,
        updated_at: now,
        last_accessed_at: now,
      };

      const created = await (window as any).electronAPI.storage.createProject(project);

      // Return with numeric timestamps
      return {
        ...created,
        created_at: this.toNumericTimestamp(created.created_at),
        updated_at: this.toNumericTimestamp(created.updated_at),
        last_accessed_at: this.toNumericTimestamp(created.last_accessed_at),
      };
    }

    const result = await this.fetchWithAuth('/api/projects/create', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return result.project;
  }

  /**
   * Get project by ID
   */
  static async getProject(projectId: string): Promise<Project> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      const project = await (window as any).electronAPI.storage.getProject(projectId, userId);

      if (!project) {
        throw new Error('Project not found');
      }

      // Return with numeric timestamps
      return {
        ...project,
        created_at: this.toNumericTimestamp(project.created_at),
        updated_at: this.toNumericTimestamp(project.updated_at),
        last_accessed_at: this.toNumericTimestamp(project.last_accessed_at),
      };
    }

    const result = await this.fetchWithAuth(`/api/projects/${projectId}`);
    return result.project;
  }

  /**
   * List all projects for the current user
   */
  static async listProjects(
    status: 'active' | 'archived' | 'all' = 'active',
    limit: number = 100,
    offset: number = 0,
  ): Promise<{
    projects: ProjectListItem[];
    total: number;
    totalStorage: number;
  }> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      const result = await (window as any).electronAPI.storage.listProjects(userId, status, limit, offset);

      // Convert timestamps to numbers
      return {
        projects: result.projects.map((project: any) => ({
          ...project,
          created_at: this.toNumericTimestamp(project.created_at),
          updated_at: this.toNumericTimestamp(project.updated_at),
          last_accessed_at: this.toNumericTimestamp(project.last_accessed_at),
        })),
        total: result.total,
        totalStorage: result.totalStorage,
      };
    }

    return this.fetchWithAuth(`/api/projects/list?status=${status}&limit=${limit}&offset=${offset}`);
  }

  /**
   * Get projects for a specific chat
   */
  static async getProjectsByChatId(chatId: string): Promise<ProjectListItem[]> {
    const result = await this.fetchWithAuth(`/api/projects/list?chatId=${chatId}`);
    return result.projects;
  }

  /**
   * Update project metadata
   */
  static async updateProject(
    projectId: string,
    data: {
      name?: string;
      description?: string;
      framework?: string;
      status?: 'active' | 'archived' | 'deleted';
    },
  ): Promise<void> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      await (window as any).electronAPI.storage.updateProject(projectId, userId, data);
      return;
    }

    await this.fetchWithAuth(`/api/projects/${projectId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  /**
   * Delete project
   */
  static async deleteProject(projectId: string, hard: boolean = false): Promise<void> {
    if (this.isElectron()) {
      const userId = await this.getCurrentUserId();
      await (window as any).electronAPI.storage.deleteProject(projectId, userId);
      return;
    }

    await this.fetchWithAuth(`/api/projects/${projectId}?hard=${hard}`, {
      method: 'DELETE',
    });
  }

  /**
   * Save a file to the project
   */
  static async saveFile(
    projectId: string,
    filePath: string,
    content: string,
    mimeType?: string,
    isBinary?: boolean,
  ): Promise<void> {
    if (this.isElectron()) {
      await (window as any).electronAPI.storage.saveFile(projectId, filePath, content);
      return;
    }

    await this.fetchWithAuth(`/api/projects/${projectId}/files`, {
      method: 'POST',
      body: JSON.stringify({ filePath, content, mimeType, isBinary }),
    });
  }

  /**
   * Delete a file from the project
   */
  static async deleteFile(projectId: string, filePath: string): Promise<void> {
    if (this.isElectron()) {
      await (window as any).electronAPI.storage.deleteFile(projectId, filePath);
      return;
    }

    await this.fetchWithAuth(`/api/projects/${projectId}/files`, {
      method: 'DELETE',
      body: JSON.stringify({ filePath }),
    });
  }

  /**
   * Load all files for a project
   */
  static async loadProjectFiles(projectId: string): Promise<{
    projectId: string;
    files: ProjectFile[];
    totalSize: number;
    fileCount: number;
  }> {
    if (this.isElectron()) {
      const files = await (window as any).electronAPI.storage.listFiles(projectId);

      // Load content for each file
      const filesWithContent = await Promise.all(
        files.map(async (file: any) => {
          const content = await (window as any).electronAPI.storage.getFile(projectId, file.path);
          return {
            path: file.path,
            content: content || '',
            mimeType: file.mimeType,
            isBinary: file.isBinary,
            size: file.size,
            hash: null,
            updatedAt: file.updatedAt,
          };
        })
      );

      return {
        projectId,
        files: filesWithContent,
        totalSize: files.reduce((sum: number, f: any) => sum + f.size, 0),
        fileCount: files.length,
      };
    }

    return this.fetchWithAuth(`/api/projects/${projectId}/files/load`);
  }

  /**
   * Save multiple files at once (batch operation)
   */
  static async saveFiles(
    projectId: string,
    files: Array<{
      filePath: string;
      content: string;
      mimeType?: string;
      isBinary?: boolean;
    }>,
  ): Promise<void> {
    // Save files in parallel with concurrency limit
    const concurrency = 5;
    for (let i = 0; i < files.length; i += concurrency) {
      const batch = files.slice(i, i + concurrency);
      await Promise.all(
        batch.map((file) => this.saveFile(projectId, file.filePath, file.content, file.mimeType, file.isBinary)),
      );
    }
  }

  /**
   * Check if user is authenticated (uses Supabase session)
   */
  static async isAuthenticated(): Promise<boolean> {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: { session } } = await supabase.auth.getSession();
      return !!session;
    } catch {
      return false;
    }
  }

  /**
   * Import a local project (Electron only)
   * Creates a new blank chat for the project
   */
  static async importLocalProject(data: {
    name: string;
    localPath: string;
    description?: string;
    framework?: string;
  }): Promise<{ project: Project; chatId: string }> {
    if (!this.isElectron()) {
      throw new Error('Project import is only available in Electron');
    }

    const userId = await this.getCurrentUserId();

    // Check for duplicate by local path
    const duplicateCheck = await this.checkDuplicateImport(data.localPath);
    if (duplicateCheck.exists) {
      throw new Error(`Project already imported: ${duplicateCheck.project?.name}`);
    }

    // Check if project has Git remote (with error handling)
    let gitRemoteUrl: string | null = null;
    try {
      gitRemoteUrl = await (window as any).electronAPI.projectImport.getGitRemoteUrl(data.localPath);
    } catch (error) {
      console.warn('[ProjectAPI] Failed to get Git remote URL:', error);
      // Continue without Git URL - not critical for import
    }

    // Create imported project first
    const projectId = crypto.randomUUID();
    const chatId = crypto.randomUUID();
    const now = new Date().toISOString();

    const project = {
      id: projectId,
      user_id: userId,
      chat_id: chatId,
      name: data.name,
      description: data.description || null,
      framework: data.framework || null,
      template: null,
      source_type: 'imported-local' as const,
      local_path: data.localPath,
      git_remote_url: gitRemoteUrl,
      status: 'active' as const,
      total_size_bytes: 0,
      file_count: 0,
      created_at: now,
      updated_at: now,
      last_accessed_at: now,
    };

    const created = await (window as any).electronAPI.storage.createProject(project);

    // Create blank chat linked to the project
    const chat = {
      id: chatId,
      user_id: userId,
      title: data.name,
      messages: [],
      metadata: {},
      project_id: projectId, // Link the project to the chat
      created_at: now,
      updated_at: now,
    };

    await (window as any).electronAPI.storage.saveChat(chat);

    return {
      project: {
        ...created,
        created_at: this.toNumericTimestamp(created.created_at),
        updated_at: this.toNumericTimestamp(created.updated_at),
        last_accessed_at: this.toNumericTimestamp(created.last_accessed_at),
      },
      chatId,
    };
  }

  /**
   * Import a GitHub project (Electron only)
   * Clones the repo and creates a new blank chat
   */
  static async importGitHubProject(data: {
    name: string;
    repoUrl: string;
    destinationPath: string;
    branch?: string;
    token?: string;
    description?: string;
  }): Promise<{ project: Project; chatId: string; clonedPath: string }> {
    if (!this.isElectron()) {
      throw new Error('Project import is only available in Electron');
    }

    const userId = await this.getCurrentUserId();

    // Clone repository
    const cloneResult = await (window as any).electronAPI.projectImport.cloneGitRepository(
      data.repoUrl,
      data.destinationPath,
      {
        branch: data.branch,
        token: data.token,
      }
    );

    if (!cloneResult.success || !cloneResult.clonedPath) {
      throw new Error(cloneResult.error || 'Failed to clone repository');
    }

    const localPath = cloneResult.clonedPath;

    // Create imported project first
    const projectId = crypto.randomUUID();
    const chatId = crypto.randomUUID();
    const now = new Date().toISOString();

    const project = {
      id: projectId,
      user_id: userId,
      chat_id: chatId,
      name: data.name,
      description: data.description || null,
      framework: null,
      template: null,
      source_type: 'imported-github' as const,
      local_path: localPath,
      git_remote_url: data.repoUrl,
      status: 'active' as const,
      total_size_bytes: 0,
      file_count: 0,
      created_at: now,
      updated_at: now,
      last_accessed_at: now,
    };

    const created = await (window as any).electronAPI.storage.createProject(project);

    // Create blank chat linked to the project
    const chat = {
      id: chatId,
      user_id: userId,
      title: data.name,
      messages: [],
      metadata: {},
      project_id: projectId, // Link the project to the chat
      created_at: now,
      updated_at: now,
    };

    await (window as any).electronAPI.storage.saveChat(chat);

    return {
      project: {
        ...created,
        created_at: this.toNumericTimestamp(created.created_at),
        updated_at: this.toNumericTimestamp(created.updated_at),
        last_accessed_at: this.toNumericTimestamp(created.last_accessed_at),
      },
      chatId,
      clonedPath: localPath,
    };
  }

  /**
   * Check if project already imported by local path (Electron only)
   */
  static async checkDuplicateImport(localPath: string): Promise<{ exists: boolean; project?: Project }> {
    if (!this.isElectron()) {
      return { exists: false };
    }

    try {
      const userId = await this.getCurrentUserId();

      // Get all projects from local storage
      const result = await (window as any).electronAPI.storage.listProjects(userId, 'active', 1000, 0);
      const projects = result.projects || [];

      // Find project with matching local_path
      const existingProject = projects.find((p: any) => p.local_path === localPath);

      if (existingProject) {
        return {
          exists: true,
          project: {
            ...existingProject,
            created_at: this.toNumericTimestamp(existingProject.created_at),
            updated_at: this.toNumericTimestamp(existingProject.updated_at),
            last_accessed_at: this.toNumericTimestamp(existingProject.last_accessed_at),
          },
        };
      }

      return { exists: false };
    } catch (error) {
      console.error('Error checking duplicate import:', error);
      return { exists: false };
    }
  }
}

