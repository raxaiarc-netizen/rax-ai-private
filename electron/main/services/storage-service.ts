import { ipcMain } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

// Type definitions matching the app's data models
interface Chat {
  id: string;
  user_id: string;
  title: string | null;
  messages: any[];
  metadata: Record<string, any>;
  project_id: string | null;
  created_at: string;
  updated_at: string;
}

interface ChatListItem {
  id: string;
  title: string | null;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message: string | null;
}

interface Project {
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
  local_path?: string | null;
  git_remote_url?: string | null;
  cloudflare_subdomain?: string | null;
  cloudflare_pages_project_id?: string | null;
  cloudflare_pages_deployment_id?: string | null;
  backend_handler_key?: string | null;
  deployment_status?: string | null;
  created_at: string;
  updated_at: string;
  last_accessed_at: string;
}

interface ProjectListItem {
  id: string;
  name: string;
  description: string | null;
  framework: string | null;
  template: string | null;
  source_type?: 'template' | 'imported-local' | 'imported-github';
  local_path?: string | null;
  git_remote_url?: string | null;
  status: string;
  file_count: number;
  total_size_bytes: number;
  created_at: string;
  updated_at: string;
  last_accessed_at: string;
}

interface ProjectFile {
  path: string;
  content?: string | Buffer;
  size: number;
  mimeType: string | null;
  isBinary: boolean;
  updatedAt: number;
}

/**
 * Registry entry: maps a projectId to its directory on disk.
 * The registry lives at basePath/registry.json and is the ONLY
 * thing stored centrally.  All actual data (chat, metadata,
 * snapshots, project files) lives inside the project directory
 * under a `.rax/` subdirectory.
 */
interface RegistryEntry {
  projectId: string;
  projectDir: string;      // absolute path to the project root
  name: string;
  status: string;
  created_at: string;
  updated_at: string;
}

// The .rax subfolder name — hidden on macOS/Linux
const RAX_DIR = '.rax';

/**
 * StorageService – Directory-Centric Storage
 *
 * Every project stores ALL its data inside its own directory:
 *   {projectDir}/.rax/metadata.json   – project metadata
 *   {projectDir}/.rax/chat.json       – chat messages
 *   {projectDir}/.rax/snapshots/      – file snapshots
 *
 * A lightweight registry at basePath/registry.json maps
 * projectId → projectDir so we can list/find projects.
 *
 * basePath locations (only used for the registry + cache/logs):
 *   macOS:  ~/Library/Application Support/Rax/
 *   Windows: %APPDATA%/Rax/
 *   Linux:  ~/.config/Rax/
 */
export class StorageService {
  private basePath: string;
  private registry: Map<string, RegistryEntry>;
  private defaultProjectsRoot: string;

  constructor() {
    this.basePath = this.getBasePath();
    this.registry = new Map();
    this.defaultProjectsRoot = path.join(os.homedir(), 'rax-projects');

    this.ensureDirectories();
    this.loadRegistry();

    console.log('[StorageService] Initialized with base path:', this.basePath);
    console.log('[StorageService] Default projects root:', this.defaultProjectsRoot);
  }

  // ==================== Path Helpers ====================

  private getBasePath(): string {
    const platform = process.platform;

    if (platform === 'darwin') {
      return path.join(os.homedir(), 'Library', 'Application Support', 'Rax');
    } else if (platform === 'win32') {
      return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Rax');
    } else {
      return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Rax');
    }
  }

  private ensureDirectories(): void {
    const dirs = [
      this.basePath,
      this.defaultProjectsRoot,
      path.join(this.basePath, 'cache'),
      path.join(this.basePath, 'logs'),
    ];

    for (const dir of dirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log('[StorageService] Created directory:', dir);
      }
    }
  }

  /** Ensure .rax/ subdirectory exists inside a project directory */
  private ensureRaxDir(projectDir: string): void {
    const raxDir = path.join(projectDir, RAX_DIR);
    const snapshotsDir = path.join(raxDir, 'snapshots');

    if (!fs.existsSync(raxDir)) {
      fs.mkdirSync(raxDir, { recursive: true });
    }

    if (!fs.existsSync(snapshotsDir)) {
      fs.mkdirSync(snapshotsDir, { recursive: true });
    }
  }

  /** Get .rax/chat.json path for a project directory */
  private getChatPathForDir(projectDir: string): string {
    return path.join(projectDir, RAX_DIR, 'chat.json');
  }

  /** Get .rax/metadata.json path for a project directory */
  private getMetadataPathForDir(projectDir: string): string {
    return path.join(projectDir, RAX_DIR, 'metadata.json');
  }

  /** Get .rax/snapshots/{chatId}.snapshot.lz4 path */
  private getSnapshotPathForDir(projectDir: string, chatId: string): string {
    return path.join(projectDir, RAX_DIR, 'snapshots', `${chatId}.snapshot.lz4`);
  }

  /** Resolve a projectId to its directory using the registry */
  resolveProjectDir(projectId: string): string | null {
    const entry = this.registry.get(projectId);
    return entry?.projectDir || null;
  }

  // ==================== Registry ====================

  private getRegistryPath(): string {
    return path.join(this.basePath, 'registry.json');
  }

  private loadRegistry(): void {
    try {
      const regPath = this.getRegistryPath();

      if (!fs.existsSync(regPath)) {
        this.registry = new Map();
        console.log('[StorageService] No registry found, starting fresh');
        return;
      }

      const content = fs.readFileSync(regPath, 'utf-8');
      const entries: RegistryEntry[] = JSON.parse(content);

      this.registry = new Map();

      for (const entry of entries) {
        // Only load entries whose directories still exist
        if (fs.existsSync(entry.projectDir)) {
          this.registry.set(entry.projectId, entry);
        } else {
          console.warn('[StorageService] Project directory missing, skipping:', entry.projectDir);
        }
      }

      console.log('[StorageService] Loaded registry with', this.registry.size, 'projects');
    } catch (error) {
      console.error('[StorageService] Failed to load registry:', error);
      this.registry = new Map();
    }
  }

  private saveRegistry(): void {
    try {
      const entries = Array.from(this.registry.values());
      const regPath = this.getRegistryPath();
      fs.writeFileSync(regPath, JSON.stringify(entries, null, 2), 'utf-8');
    } catch (error) {
      console.error('[StorageService] Failed to save registry:', error);
    }
  }

  private addToRegistry(projectId: string, projectDir: string, name: string, status: string): void {
    const now = new Date().toISOString();
    this.registry.set(projectId, {
      projectId,
      projectDir,
      name,
      status,
      created_at: now,
      updated_at: now,
    });
    this.saveRegistry();
  }

  private removeFromRegistry(projectId: string): void {
    this.registry.delete(projectId);
    this.saveRegistry();
  }

  // ==================== Chat Operations ====================

  /**
   * Save a chat. The directory is ALWAYS ~/rax-projects/{chatId}/.
   * This is deterministic — the same chatId always maps to the same directory.
   * No title-based naming, no collision detection needed.
   */
  async saveChat(chat: Chat): Promise<void> {
    try {
      // Step 1: Try to find existing project via project_id or registry scan
      let projectDir = this.resolveDirForChat(chat);

      // Step 2: If no existing project found, use deterministic path: ~/rax-projects/{chatId}
      if (!projectDir) {
        projectDir = path.join(this.defaultProjectsRoot, chat.id);
        console.log('[StorageService] Using deterministic dir for chat:', chat.id, '->', projectDir);

        // Ensure .rax dir exists and write metadata + register (only if not already registered)
        this.ensureRaxDir(projectDir);

        const metadataPath = path.join(projectDir, RAX_DIR, 'metadata.json');
        if (!fs.existsSync(metadataPath)) {
          const projectId = chat.project_id || crypto.randomUUID();
          const metadata = {
            id: projectId,
            name: chat.title || `Chat ${new Date().toLocaleDateString()}`,
            description: 'Auto-created from chat',
            status: 'active',
            chat_id: chat.id,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2), 'utf-8');
          this.addToRegistry(projectId, projectDir, metadata.name, 'active');
          chat.project_id = projectId;
          console.log('[StorageService] Auto-created project:', projectId, 'at:', projectDir);
        } else {
          // Metadata already exists (e.g. created by a previous save), just read the project ID
          try {
            const existing = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));
            if (existing.id && !this.registry.has(existing.id)) {
              this.addToRegistry(existing.id, projectDir, existing.name || 'Chat', existing.status || 'active');
            }
            chat.project_id = existing.id;
          } catch { /* ignore */ }
        }
      }

      // Step 3: Write the chat
      this.ensureRaxDir(projectDir);
      const chatPath = this.getChatPathForDir(projectDir);
      await fs.promises.writeFile(chatPath, JSON.stringify(chat, null, 2), 'utf-8');

      console.log('[StorageService] Saved chat:', chat.id, 'to:', chatPath);
    } catch (error) {
      console.error('[StorageService] Failed to save chat:', error);
      throw error;
    }
  }

  /**
   * Get a chat by ID. Searches all registered project directories.
   */
  async getChat(chatId: string, userId: string): Promise<Chat | null> {
    try {
      // Search through all project directories for the chat
      for (const [, entry] of this.registry) {
        const chatPath = this.getChatPathForDir(entry.projectDir);

        if (!fs.existsSync(chatPath)) {
          continue;
        }

        try {
          const content = await fs.promises.readFile(chatPath, 'utf-8');
          const chat: Chat = JSON.parse(content);

          if (chat.id === chatId) {
            return chat;
          }
        } catch {
          // Skip unreadable chat files
        }
      }

      return null;
    } catch (error) {
      console.error('[StorageService] Failed to get chat:', error);
      return null;
    }
  }

  /**
   * List chats for a user with pagination.
   */
  async listChats(
    userId: string,
    limit: number = 100,
    offset: number = 0
  ): Promise<{ chats: ChatListItem[]; totalCount: number }> {
    try {
      const allChats: ChatListItem[] = [];
      const seenChatIds = new Set<string>();

      for (const [, entry] of this.registry) {
        const chatPath = this.getChatPathForDir(entry.projectDir);

        if (!fs.existsSync(chatPath)) {
          continue;
        }

        try {
          const content = fs.readFileSync(chatPath, 'utf-8');
          const chat: Chat = JSON.parse(content);

          if (chat.user_id === userId && !seenChatIds.has(chat.id)) {
            seenChatIds.add(chat.id);
            allChats.push({
              id: chat.id,
              title: chat.title,
              created_at: chat.created_at,
              updated_at: chat.updated_at,
              message_count: chat.messages.length,
              last_message: chat.messages[chat.messages.length - 1]?.content?.slice(0, 100) || null,
            });
          }
        } catch {
          // Skip unreadable files
        }
      }

      // Sort by updated_at descending
      allChats.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

      return {
        chats: allChats.slice(offset, offset + limit),
        totalCount: allChats.length,
      };
    } catch (error) {
      console.error('[StorageService] Failed to list chats:', error);
      return { chats: [], totalCount: 0 };
    }
  }

  /**
   * Delete a chat (removes chat.json from the project's .rax folder).
   */
  async deleteChat(chatId: string, userId: string): Promise<void> {
    try {
      for (const [, entry] of this.registry) {
        const chatPath = this.getChatPathForDir(entry.projectDir);

        if (!fs.existsSync(chatPath)) {
          continue;
        }

        try {
          const content = await fs.promises.readFile(chatPath, 'utf-8');
          const chat: Chat = JSON.parse(content);

          if (chat.id === chatId && chat.user_id === userId) {
            await fs.promises.unlink(chatPath);

            // Delete associated snapshot
            const snapshotPath = this.getSnapshotPathForDir(entry.projectDir, chatId);

            if (fs.existsSync(snapshotPath)) {
              await fs.promises.unlink(snapshotPath);
            }

            console.log('[StorageService] Deleted chat:', chatId);
            return;
          }
        } catch {
          // Skip
        }
      }

      throw new Error('Chat not found or access denied');
    } catch (error) {
      console.error('[StorageService] Failed to delete chat:', error);
      throw error;
    }
  }

  // ==================== Snapshot Operations ====================

  async saveSnapshot(chatId: string, snapshot: Uint8Array): Promise<void> {
    try {
      // Find the project directory for this chat
      const projectDir = this.findProjectDirForChat(chatId);

      if (!projectDir) {
        console.warn('[StorageService] Cannot find project directory for snapshot, chatId:', chatId);
        return;
      }

      this.ensureRaxDir(projectDir);
      const snapshotPath = this.getSnapshotPathForDir(projectDir, chatId);
      await fs.promises.writeFile(snapshotPath, Buffer.from(snapshot));
      console.log('[StorageService] Saved snapshot for chat:', chatId, 'to:', snapshotPath);
    } catch (error) {
      console.error('[StorageService] Failed to save snapshot:', error);
      throw error;
    }
  }

  async getSnapshot(chatId: string): Promise<Uint8Array | null> {
    try {
      const projectDir = this.findProjectDirForChat(chatId);

      if (!projectDir) {
        return null;
      }

      const snapshotPath = this.getSnapshotPathForDir(projectDir, chatId);

      if (!fs.existsSync(snapshotPath)) {
        return null;
      }

      const buffer = await fs.promises.readFile(snapshotPath);
      return new Uint8Array(buffer);
    } catch (error) {
      console.error('[StorageService] Failed to get snapshot:', error);
      return null;
    }
  }

  // ==================== Project Operations ====================

  /**
   * Create a new project. The projectDir determines where everything is stored.
   * If the project has a chat_id, the dir is ~/rax-projects/{chat_id} (deterministic).
   * If the project has a local_path, that path is used.
   * Otherwise a default location under ~/rax-projects/{name} is used.
   */
  async createProject(project: Project): Promise<Project> {
    try {
      // Determine the project directory
      let projectDir: string;

      if (project.local_path) {
        // User specified a directory (import or explicit selection)
        projectDir = project.local_path;
      } else if ((project as any).chat_id) {
        // Chat-linked project → use deterministic path: ~/rax-projects/{chatId}
        // This ensures saveChat and createProject always use the same directory
        projectDir = path.join(this.defaultProjectsRoot, (project as any).chat_id);
        project.local_path = projectDir;
        console.log('[StorageService] Using chat_id as project dir:', projectDir);
      } else {
        // No chat, no local path → use sanitized name
        const safeName = (project.name || project.id)
          .replace(/[^a-zA-Z0-9-_. ]/g, '')
          .replace(/\s+/g, '-')
          .toLowerCase();
        projectDir = path.join(this.defaultProjectsRoot, safeName);

        // If dir exists, append the id to avoid conflicts
        if (fs.existsSync(projectDir)) {
          projectDir = path.join(this.defaultProjectsRoot, `${safeName}-${project.id.slice(0, 8)}`);
        }

        // Store the resolved path back onto the project
        project.local_path = projectDir;
      }

      // Create the project directory and .rax/ subfolder
      if (!fs.existsSync(projectDir)) {
        await fs.promises.mkdir(projectDir, { recursive: true });
      }

      this.ensureRaxDir(projectDir);

      // Write metadata
      const metadataPath = this.getMetadataPathForDir(projectDir);
      await fs.promises.writeFile(metadataPath, JSON.stringify(project, null, 2), 'utf-8');

      // Register
      this.addToRegistry(project.id, projectDir, project.name, project.status);

      console.log('[StorageService] Created project:', project.id, 'at:', projectDir);
      return project;
    } catch (error) {
      console.error('[StorageService] Failed to create project:', error);
      throw error;
    }
  }

  /**
   * Get a project by ID.
   */
  async getProject(projectId: string, userId: string): Promise<Project | null> {
    try {
      const projectDir = this.resolveProjectDir(projectId);

      if (!projectDir) {
        return null;
      }

      const metadataPath = this.getMetadataPathForDir(projectDir);

      if (!fs.existsSync(metadataPath)) {
        return null;
      }

      const content = await fs.promises.readFile(metadataPath, 'utf-8');
      const project: Project = JSON.parse(content);

      // Update last_accessed_at
      project.last_accessed_at = new Date().toISOString();
      await fs.promises.writeFile(metadataPath, JSON.stringify(project, null, 2), 'utf-8');

      return project;
    } catch (error) {
      console.error('[StorageService] Failed to get project:', error);
      return null;
    }
  }

  /**
   * List projects for a user.
   */
  async listProjects(
    userId: string,
    status: string = 'active',
    limit: number = 100,
    offset: number = 0
  ): Promise<{ projects: ProjectListItem[]; total: number; totalStorage: number }> {
    try {
      const userProjects: ProjectListItem[] = [];

      for (const [, entry] of this.registry) {
        const metadataPath = this.getMetadataPathForDir(entry.projectDir);

        if (!fs.existsSync(metadataPath)) {
          continue;
        }

        try {
          const content = fs.readFileSync(metadataPath, 'utf-8');
          const project: Project = JSON.parse(content);

          if (project.user_id === userId && (status === 'all' || project.status === status)) {
            userProjects.push({
              id: project.id,
              name: project.name,
              description: project.description,
              framework: project.framework,
              template: project.template,
              source_type: project.source_type,
              local_path: project.local_path,
              git_remote_url: project.git_remote_url,
              status: project.status,
              file_count: project.file_count,
              total_size_bytes: project.total_size_bytes,
              created_at: project.created_at,
              updated_at: project.updated_at,
              last_accessed_at: project.last_accessed_at,
            });
          }
        } catch {
          // Skip unreadable projects
        }
      }

      // Sort by last_accessed_at descending
      userProjects.sort((a, b) => new Date(b.last_accessed_at).getTime() - new Date(a.last_accessed_at).getTime());

      const totalStorage = userProjects.reduce((sum, p) => sum + p.total_size_bytes, 0);

      return {
        projects: userProjects.slice(offset, offset + limit),
        total: userProjects.length,
        totalStorage,
      };
    } catch (error) {
      console.error('[StorageService] Failed to list projects:', error);
      return { projects: [], total: 0, totalStorage: 0 };
    }
  }

  /**
   * Update a project's metadata.
   */
  async updateProject(projectId: string, userId: string, updates: Partial<Project>): Promise<void> {
    try {
      const project = await this.getProject(projectId, userId);

      if (!project) {
        throw new Error('Project not found or access denied');
      }

      const projectDir = this.resolveProjectDir(projectId)!;
      const updatedProject = {
        ...project,
        ...updates,
        updated_at: new Date().toISOString(),
      };

      const metadataPath = this.getMetadataPathForDir(projectDir);
      await fs.promises.writeFile(metadataPath, JSON.stringify(updatedProject, null, 2), 'utf-8');

      // Update registry
      const entry = this.registry.get(projectId);

      if (entry) {
        entry.name = updatedProject.name;
        entry.status = updatedProject.status;
        entry.updated_at = updatedProject.updated_at;
        this.saveRegistry();
      }

      console.log('[StorageService] Updated project:', projectId);
    } catch (error) {
      console.error('[StorageService] Failed to update project:', error);
      throw error;
    }
  }

  /**
   * Delete a project. Only removes .rax/ metadata, NOT the project files.
   */
  async deleteProject(projectId: string, userId: string): Promise<void> {
    try {
      const project = await this.getProject(projectId, userId);

      if (!project) {
        throw new Error('Project not found or access denied');
      }

      const projectDir = this.resolveProjectDir(projectId);

      if (projectDir) {
        // Only delete the .rax/ metadata directory, NOT the project files
        const raxDir = path.join(projectDir, RAX_DIR);

        if (fs.existsSync(raxDir)) {
          await fs.promises.rm(raxDir, { recursive: true, force: true });
        }
      }

      // Remove from registry
      this.removeFromRegistry(projectId);

      console.log('[StorageService] Deleted project:', projectId);
    } catch (error) {
      console.error('[StorageService] Failed to delete project:', error);
      throw error;
    }
  }

  // ==================== File Operations ====================

  /**
   * Get the path for a file within a project directory.
   * Files are stored directly in the project directory (not in a subfolder).
   */
  private getFilePath(projectId: string, filePath: string): string | null {
    const projectDir = this.resolveProjectDir(projectId);

    if (!projectDir) {
      return null;
    }

    // Normalize path to prevent traversal attacks
    const normalizedPath = path.normalize(filePath).replace(/^(\.\.([/\\]|$))+/, '');
    return path.join(projectDir, normalizedPath);
  }

  async saveFile(projectId: string, filePath: string, content: string | Buffer): Promise<void> {
    try {
      const fullPath = this.getFilePath(projectId, filePath);

      if (!fullPath) {
        throw new Error('Cannot resolve project directory for projectId: ' + projectId);
      }

      await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.promises.writeFile(fullPath, content);

      console.log('[StorageService] Saved file:', filePath, 'in project:', projectId);
    } catch (error) {
      console.error('[StorageService] Failed to save file:', error);
      throw error;
    }
  }

  async getFile(projectId: string, filePath: string): Promise<string | Buffer | null> {
    try {
      const fullPath = this.getFilePath(projectId, filePath);

      if (!fullPath || !fs.existsSync(fullPath)) {
        return null;
      }

      const isBinary = await this.isBinaryFile(fullPath);

      if (isBinary) {
        return await fs.promises.readFile(fullPath);
      } else {
        return await fs.promises.readFile(fullPath, 'utf-8');
      }
    } catch (error) {
      console.error('[StorageService] Failed to get file:', error);
      return null;
    }
  }

  async deleteFile(projectId: string, filePath: string): Promise<void> {
    try {
      const fullPath = this.getFilePath(projectId, filePath);

      if (fullPath && fs.existsSync(fullPath)) {
        await fs.promises.unlink(fullPath);
      }

      console.log('[StorageService] Deleted file:', filePath, 'from project:', projectId);
    } catch (error) {
      console.error('[StorageService] Failed to delete file:', error);
      throw error;
    }
  }

  async listFiles(projectId: string): Promise<ProjectFile[]> {
    try {
      const projectDir = this.resolveProjectDir(projectId);

      if (!projectDir || !fs.existsSync(projectDir)) {
        return [];
      }

      const files: ProjectFile[] = [];

      const walk = async (dir: string, basePath: string): Promise<void> => {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });

        for (const entry of entries) {
          // Skip .rax directory, node_modules, .git, etc.
          if (entry.name === RAX_DIR || entry.name === 'node_modules' || entry.name === '.git') {
            continue;
          }

          const fullPath = path.join(dir, entry.name);
          const relativePath = path.relative(basePath, fullPath);

          if (entry.isDirectory()) {
            await walk(fullPath, basePath);
          } else {
            const stats = await fs.promises.stat(fullPath);
            const isBinary = await this.isBinaryFile(fullPath);

            files.push({
              path: relativePath.replace(/\\/g, '/'),
              size: stats.size,
              mimeType: this.getMimeType(relativePath),
              isBinary,
              updatedAt: stats.mtimeMs,
            });
          }
        }
      };

      await walk(projectDir, projectDir);
      return files;
    } catch (error) {
      console.error('[StorageService] Failed to list files:', error);
      return [];
    }
  }

  // ==================== Helper Methods ====================

  /**
   * Resolve the project directory for a chat.
   * Uses the chat's project_id to look up the registry.
   * Falls back to searching all registered directories by chat.json and metadata.json.
   */
  private resolveDirForChat(chat: Chat): string | null {
    // First: use project_id if available
    if (chat.project_id) {
      const dir = this.resolveProjectDir(chat.project_id);

      if (dir) {
        return dir;
      }
    }

    // Second: search all project directories for a matching chat.json
    for (const [, entry] of this.registry) {
      const chatPath = this.getChatPathForDir(entry.projectDir);

      if (fs.existsSync(chatPath)) {
        try {
          const content = fs.readFileSync(chatPath, 'utf-8');
          const existingChat: Chat = JSON.parse(content);

          if (existingChat.id === chat.id) {
            return entry.projectDir;
          }
        } catch {
          // Skip
        }
      }

      // Also check metadata.json for chat_id field
      const metadataPath = path.join(entry.projectDir, RAX_DIR, 'metadata.json');

      if (fs.existsSync(metadataPath)) {
        try {
          const content = fs.readFileSync(metadataPath, 'utf-8');
          const metadata = JSON.parse(content);

          if (metadata.chat_id === chat.id) {
            return entry.projectDir;
          }
        } catch {
          // Skip
        }
      }
    }

    return null;
  }

  /**
   * Find which project directory contains a chat.
   */
  private findProjectDirForChat(chatId: string): string | null {
    for (const [, entry] of this.registry) {
      const chatPath = this.getChatPathForDir(entry.projectDir);

      if (fs.existsSync(chatPath)) {
        try {
          const content = fs.readFileSync(chatPath, 'utf-8');
          const chat: Chat = JSON.parse(content);

          if (chat.id === chatId) {
            return entry.projectDir;
          }
        } catch {
          // Skip
        }
      }
    }

    return null;
  }

  private async isBinaryFile(filePath: string): Promise<boolean> {
    try {
      const fd = await fs.promises.open(filePath, 'r');
      const buffer = Buffer.alloc(8192);
      const { bytesRead } = await fd.read(buffer, 0, 8192, 0);
      await fd.close();

      for (let i = 0; i < bytesRead; i++) {
        if (buffer[i] === 0) {
          return true;
        }
      }

      return false;
    } catch {
      return false;
    }
  }

  private getMimeType(filePath: string): string | null {
    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes: Record<string, string> = {
      '.js': 'text/javascript',
      '.jsx': 'text/javascript',
      '.ts': 'text/typescript',
      '.tsx': 'text/typescript',
      '.json': 'application/json',
      '.html': 'text/html',
      '.css': 'text/css',
      '.md': 'text/markdown',
      '.txt': 'text/plain',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.svg': 'image/svg+xml',
      '.pdf': 'application/pdf',
    };

    return mimeTypes[ext] || null;
  }

  // ==================== IPC Handlers ====================

  registerIpcHandlers(): void {
    // Chat operations
    ipcMain.handle('storage:saveChat', async (_event, chat: Chat) => {
      return await this.saveChat(chat);
    });

    ipcMain.handle('storage:getChat', async (_event, chatId: string, userId: string) => {
      return await this.getChat(chatId, userId);
    });

    ipcMain.handle('storage:listChats', async (_event, userId: string, limit: number, offset: number) => {
      return await this.listChats(userId, limit, offset);
    });

    ipcMain.handle('storage:deleteChat', async (_event, chatId: string, userId: string) => {
      return await this.deleteChat(chatId, userId);
    });

    // Snapshot operations
    ipcMain.handle('storage:saveSnapshot', async (_event, chatId: string, snapshot: Uint8Array) => {
      return await this.saveSnapshot(chatId, snapshot);
    });

    ipcMain.handle('storage:getSnapshot', async (_event, chatId: string) => {
      return await this.getSnapshot(chatId);
    });

    // Project operations
    ipcMain.handle('storage:createProject', async (_event, project: Project) => {
      return await this.createProject(project);
    });

    ipcMain.handle('storage:getProject', async (_event, projectId: string, userId: string) => {
      return await this.getProject(projectId, userId);
    });

    ipcMain.handle('storage:listProjects', async (_event, userId: string, status: string, limit: number, offset: number) => {
      return await this.listProjects(userId, status, limit, offset);
    });

    ipcMain.handle('storage:updateProject', async (_event, projectId: string, userId: string, updates: Partial<Project>) => {
      return await this.updateProject(projectId, userId, updates);
    });

    ipcMain.handle('storage:deleteProject', async (_event, projectId: string, userId: string) => {
      return await this.deleteProject(projectId, userId);
    });

    // File operations
    ipcMain.handle('storage:saveFile', async (_event, projectId: string, filePath: string, content: string | Buffer) => {
      return await this.saveFile(projectId, filePath, content);
    });

    ipcMain.handle('storage:getFile', async (_event, projectId: string, filePath: string) => {
      return await this.getFile(projectId, filePath);
    });

    ipcMain.handle('storage:deleteFile', async (_event, projectId: string, filePath: string) => {
      return await this.deleteFile(projectId, filePath);
    });

    ipcMain.handle('storage:listFiles', async (_event, projectId: string) => {
      return await this.listFiles(projectId);
    });

    // New: resolve project directory (so renderer can know where the project lives)
    ipcMain.handle('storage:getProjectDir', async (_event, projectId: string) => {
      return this.resolveProjectDir(projectId);
    });

    console.log('[StorageService] IPC handlers registered');
  }

  cleanup(): void {
    this.registry.clear();
    console.log('[StorageService] Cleaned up');
  }
}
