/**
 * Project Service - Supabase
 * Manages user projects and files
 */
import type { SupabaseClient } from '@supabase/supabase-js';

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
  // Project import fields (Electron only)
  source_type?: 'template' | 'imported-local' | 'imported-github';
  git_remote_url?: string | null;
  local_path?: string | null;
  // Cloudflare deployment fields
  cloudflare_subdomain?: string | null;
  cloudflare_pages_project_id?: string | null;
  cloudflare_pages_deployment_id?: string | null;
  backend_handler_key?: string | null;
  deployment_status?: string | null;
  created_at: string;
  updated_at: string;
  last_accessed_at: string;
}

export interface ProjectFile {
  id: string;
  project_id: string;
  user_id: string;
  file_path: string;
  storage_key: string; // R2/S3 key
  size_bytes: number;
  mime_type: string | null;
  file_hash: string | null;
  is_binary: boolean;
  created_at: string;
  updated_at: string;
}

export class ProjectService {
  constructor(private supabase: SupabaseClient) {}

  /**
   * Create a new project
   */
  async createProject(
    userId: string,
    name: string,
    options?: {
      description?: string;
      framework?: string;
      template?: string;
      chatId?: string;
    },
  ): Promise<Project> {
    const { data, error } = await this.supabase
      .from('projects')
      .insert({
        user_id: userId,
        name,
        description: options?.description,
        framework: options?.framework,
        template: options?.template,
        chat_id: options?.chatId,
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating project:', error);
      throw new Error(error.message);
    }

    return data;
  }

  /**
   * Get project by ID
   */
  async getProjectById(projectId: string, userId: string): Promise<Project | null> {
    const { data, error } = await this.supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', userId)
      .single();

    if (error) {
      console.error('Error fetching project:', error);
      return null;
    }

    // Update last_accessed_at
    await this.supabase
      .from('projects')
      .update({ last_accessed_at: new Date().toISOString() })
      .eq('id', projectId);

    return data;
  }

  /**
   * List user's projects
   */
  async listProjects(
    userId: string,
    status: 'active' | 'archived' | 'deleted' = 'active',
    limit: number = 100,
    offset: number = 0,
  ): Promise<{ projects: Project[]; totalCount: number }> {
    const { data, error, count } = await this.supabase
      .from('projects')
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .eq('status', status)
      .order('updated_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error('Error listing projects:', error);
      return { projects: [], totalCount: 0 };
    }

    return {
      projects: data || [],
      totalCount: count || 0,
    };
  }

  /**
   * Update project
   */
  async updateProject(
    projectId: string,
    userId: string,
    updates: Partial<Pick<Project, 'name' | 'description' | 'status'>>,
  ): Promise<Project | null> {
    const { data, error } = await this.supabase
      .from('projects')
      .update(updates)
      .eq('id', projectId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      console.error('Error updating project:', error);
      throw new Error(error.message);
    }

    return data;
  }

  /**
   * Delete project (soft delete)
   */
  async deleteProject(projectId: string, userId: string): Promise<boolean> {
    const { error } = await this.supabase
      .from('projects')
      .update({ status: 'deleted' })
      .eq('id', projectId)
      .eq('user_id', userId);

    if (error) {
      console.error('Error deleting project:', error);
      return false;
    }

    return true;
  }

  /**
   * Add or update project file metadata
   */
  async upsertProjectFile(file: {
    projectId: string;
    userId: string;
    filePath: string;
    storageKey: string;
    sizeBytes: number;
    mimeType?: string;
    fileHash?: string;
    isBinary?: boolean;
  }): Promise<ProjectFile> {
    const { data, error } = await this.supabase
      .from('project_files')
      .upsert(
        {
          project_id: file.projectId,
          user_id: file.userId,
          file_path: file.filePath,
          storage_key: file.storageKey,
          size_bytes: file.sizeBytes,
          mime_type: file.mimeType,
          file_hash: file.fileHash,
          is_binary: file.isBinary || false,
        },
        {
          onConflict: 'project_id,file_path',
        },
      )
      .select()
      .single();

    if (error) {
      console.error('Error upserting project file:', error);
      throw new Error(error.message);
    }

    // Update project totals
    await this.updateProjectTotals(file.projectId);

    return data;
  }

  /**
   * Get project files
   */
  async getProjectFiles(projectId: string, userId: string): Promise<ProjectFile[]> {
    const { data, error } = await this.supabase
      .from('project_files')
      .select('*')
      .eq('project_id', projectId)
      .eq('user_id', userId)
      .order('file_path');

    if (error) {
      console.error('Error fetching project files:', error);
      return [];
    }

    return data || [];
  }

  /**
   * Delete project file
   */
  async deleteProjectFile(fileId: string, userId: string): Promise<boolean> {
    // Get file first to update project totals
    const { data: file } = await this.supabase
      .from('project_files')
      .select('project_id')
      .eq('id', fileId)
      .eq('user_id', userId)
      .single();

    const { error } = await this.supabase
      .from('project_files')
      .delete()
      .eq('id', fileId)
      .eq('user_id', userId);

    if (error) {
      console.error('Error deleting project file:', error);
      return false;
    }

    // Update project totals
    if (file) {
      await this.updateProjectTotals(file.project_id);
    }

    return true;
  }

  /**
   * Update project file counts and size
   */
  private async updateProjectTotals(projectId: string): Promise<void> {
    const { data, error } = await this.supabase
      .from('project_files')
      .select('size_bytes')
      .eq('project_id', projectId);

    if (error || !data) return;

    const totalSize = data.reduce((sum, file) => sum + (file.size_bytes || 0), 0);
    const fileCount = data.length;

    await this.supabase
      .from('projects')
      .update({
        total_size_bytes: totalSize,
        file_count: fileCount,
      })
      .eq('id', projectId);
  }

  /**
   * Create an imported project (Electron only)
   */
  async createImportedProject(
    userId: string,
    name: string,
    sourceType: 'imported-local' | 'imported-github',
    localPath: string,
    options?: {
      description?: string;
      gitRemoteUrl?: string;
      framework?: string;
      chatId?: string;
    },
  ): Promise<Project> {
    const { data, error } = await this.supabase
      .from('projects')
      .insert({
        user_id: userId,
        name,
        description: options?.description,
        framework: options?.framework,
        source_type: sourceType,
        local_path: localPath,
        git_remote_url: options?.gitRemoteUrl,
        chat_id: options?.chatId,
      })
      .select()
      .single();

    if (error) {
      console.error('Error creating imported project:', error);
      throw new Error(error.message);
    }

    return data;
  }

  /**
   * Get project by local path (check for duplicates)
   */
  async getProjectByLocalPath(userId: string, localPath: string): Promise<Project | null> {
    const { data, error } = await this.supabase
      .from('projects')
      .select('*')
      .eq('user_id', userId)
      .eq('local_path', localPath)
      .neq('status', 'deleted')
      .single();

    if (error) {
      // Not found or other error
      return null;
    }

    return data;
  }

  /**
   * List imported projects
   */
  async listImportedProjects(
    userId: string,
    sourceType?: 'imported-local' | 'imported-github',
    limit: number = 100,
    offset: number = 0,
  ): Promise<{ projects: Project[]; totalCount: number }> {
    let query = this.supabase
      .from('projects')
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .eq('status', 'active')
      .in('source_type', sourceType ? [sourceType] : ['imported-local', 'imported-github'])
      .order('updated_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const { data, error, count } = await query;

    if (error) {
      console.error('Error listing imported projects:', error);
      return { projects: [], totalCount: 0 };
    }

    return {
      projects: data || [],
      totalCount: count || 0,
    };
  }

  /**
   * Update imported project Git remote URL
   */
  async updateGitRemoteUrl(
    projectId: string,
    userId: string,
    gitRemoteUrl: string | null,
  ): Promise<Project | null> {
    const { data, error } = await this.supabase
      .from('projects')
      .update({ git_remote_url: gitRemoteUrl })
      .eq('id', projectId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) {
      console.error('Error updating git remote URL:', error);
      return null;
    }

    return data;
  }
}

