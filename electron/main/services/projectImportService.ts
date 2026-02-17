import { dialog, type BrowserWindow } from 'electron';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';

const execAsync = promisify(exec);

export interface GitStatus {
  currentBranch: string;
  uncommittedChanges: number;
  hasRemote: boolean;
  remoteUrl: string | null;
}

export interface CloneProgress {
  status: 'cloning' | 'completed' | 'error';
  message: string;
  progress?: number;
}

export class ProjectImportService {
  /**
   * Opens native folder picker dialog for selecting a local project
   */
  static async selectLocalProject(mainWindow: BrowserWindow): Promise<string | null> {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Select Project Folder',
      buttonLabel: 'Select Project',
    });

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    return result.filePaths[0];
  }

  /**
   * Opens folder picker for selecting destination directory
   */
  static async selectDestinationFolder(mainWindow: BrowserWindow): Promise<string | null> {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory', 'createDirectory'],
      title: 'Select Destination Folder',
      buttonLabel: 'Select Destination',
    });

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    return result.filePaths[0];
  }

  /**
   * Validates that a path exists and is accessible
   */
  static async validatePath(projectPath: string): Promise<boolean> {
    try {
      const stats = await fs.stat(projectPath);
      return stats.isDirectory();
    } catch {
      return false;
    }
  }

  /**
   * Checks if a directory is a valid project (has typical project files)
   */
  static async validateProject(projectPath: string): Promise<{ valid: boolean; message?: string }> {
    try {
      const files = await fs.readdir(projectPath);

      // Check for common project files
      const hasPackageJson = files.includes('package.json');
      const hasGitFolder = files.includes('.git');
      const hasSrcFolder = files.includes('src');
      const hasAnyCode = files.some((file) =>
        ['.js', '.ts', '.jsx', '.tsx', '.py', '.go', '.java', '.cpp', '.c'].some((ext) => file.endsWith(ext)),
      );

      if (hasPackageJson || hasSrcFolder || hasAnyCode || hasGitFolder) {
        return { valid: true };
      }

      // Still allow import but with warning
      return {
        valid: true,
        message: 'No common project files detected. This may not be a standard project.',
      };
    } catch (error) {
      return {
        valid: false,
        message: `Cannot access directory: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  /**
   * Clones a Git repository to the specified destination
   */
  static async cloneGitRepository(
    repoUrl: string,
    destinationPath: string,
    options: {
      branch?: string;
      token?: string;
      onProgress?: (progress: CloneProgress) => void;
    } = {},
  ): Promise<{ success: boolean; error?: string; clonedPath?: string }> {
    const { branch, token, onProgress } = options;

    try {
      // Extract repo name from URL for folder name
      const repoName = repoUrl.split('/').pop()?.replace('.git', '') || 'cloned-repo';
      const clonedPath = path.join(destinationPath, repoName);

      // Check if destination already exists
      try {
        await fs.access(clonedPath);
        return {
          success: false,
          error: `Directory "${repoName}" already exists in destination folder`,
        };
      } catch {
        // Directory doesn't exist, proceed with clone
      }

      // Build Git clone command
      let cloneUrl = repoUrl;

      // Inject token for authentication if provided
      if (token) {
        // Convert https://github.com/user/repo to https://token@github.com/user/repo
        cloneUrl = repoUrl.replace('https://', `https://${token}@`);
      }

      const branchFlag = branch ? `-b ${branch}` : '';
      const command = `git clone ${branchFlag} "${cloneUrl}" "${clonedPath}"`;

      onProgress?.({
        status: 'cloning',
        message: `Cloning ${repoName}...`,
        progress: 0,
      });

      // Execute Git clone
      const { stdout, stderr } = await execAsync(command, {
        maxBuffer: 10 * 1024 * 1024, // 10MB buffer for large repos
      });

      console.log('[ProjectImport] Clone stdout:', stdout);

      if (stderr && stderr.includes('fatal')) {
        throw new Error(stderr);
      }

      onProgress?.({
        status: 'completed',
        message: 'Clone completed successfully',
        progress: 100,
      });

      return { success: true, clonedPath };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error during clone';

      onProgress?.({
        status: 'error',
        message: errorMessage,
      });

      // Check for specific error types
      if (errorMessage.includes('Authentication failed') || errorMessage.includes('403')) {
        return {
          success: false,
          error: 'Authentication failed. Please check your GitHub connection.',
        };
      }

      if (errorMessage.includes('Repository not found') || errorMessage.includes('404')) {
        return {
          success: false,
          error: 'Repository not found. Please check the URL.',
        };
      }

      return { success: false, error: errorMessage };
    }
  }

  /**
   * Gets the Git remote URL from a project directory
   */
  static async getGitRemoteUrl(projectPath: string): Promise<string | null> {
    try {
      const { stdout } = await execAsync('git config --get remote.origin.url', {
        cwd: projectPath,
      });

      return stdout.trim() || null;
    } catch (error) {
      // Not a Git repo or no remote configured
      return null;
    }
  }

  /**
   * Gets the current Git status of a project
   */
  static async getGitStatus(projectPath: string): Promise<GitStatus | null> {
    try {
      // Check if it's a Git repository
      await execAsync('git rev-parse --git-dir', { cwd: projectPath });

      // Get current branch
      const { stdout: branchOut } = await execAsync('git rev-parse --abbrev-ref HEAD', {
        cwd: projectPath,
      });
      const currentBranch = branchOut.trim();

      // Get uncommitted changes count
      const { stdout: statusOut } = await execAsync('git status --porcelain', {
        cwd: projectPath,
      });
      const uncommittedChanges = statusOut.split('\n').filter((line) => line.trim()).length;

      // Get remote URL
      const remoteUrl = await this.getGitRemoteUrl(projectPath);

      return {
        currentBranch,
        uncommittedChanges,
        hasRemote: remoteUrl !== null,
        remoteUrl,
      };
    } catch (error) {
      // Not a Git repo or Git not installed
      return null;
    }
  }

  /**
   * Commits changes in a Git repository
   */
  static async commitChanges(
    projectPath: string,
    commitMessage: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      // Stage all changes
      await execAsync('git add .', { cwd: projectPath });

      // Commit with message
      await execAsync(`git commit -m "${commitMessage.replace(/"/g, '\\"')}"`, {
        cwd: projectPath,
      });

      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to commit changes',
      };
    }
  }

  /**
   * Pushes changes to remote Git repository
   */
  static async pushToGitRemote(
    projectPath: string,
    remoteName: string = 'origin',
    branch?: string,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      // Get current branch if not specified
      if (!branch) {
        const { stdout } = await execAsync('git rev-parse --abbrev-ref HEAD', {
          cwd: projectPath,
        });
        branch = stdout.trim();
      }

      // Push to remote
      const command = `git push ${remoteName} ${branch}`;
      const { stdout, stderr } = await execAsync(command, { cwd: projectPath });

      console.log('[ProjectImport] Push stdout:', stdout);
      console.log('[ProjectImport] Push stderr:', stderr);

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      // Check for specific error types
      if (errorMessage.includes('non-fast-forward')) {
        return {
          success: false,
          error: 'Push rejected: Remote has changes. Pull first or force push.',
        };
      }

      if (errorMessage.includes('Authentication failed') || errorMessage.includes('403')) {
        return {
          success: false,
          error: 'Authentication failed. Please check your GitHub connection.',
        };
      }

      return { success: false, error: errorMessage };
    }
  }

  /**
   * Gets the list of changed files in a Git repository
   */
  static async getChangedFiles(projectPath: string): Promise<string[]> {
    try {
      const { stdout } = await execAsync('git status --porcelain', {
        cwd: projectPath,
      });

      return stdout
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => {
          // Git status format: "XY filename"
          // X = index status, Y = working tree status
          return line.substring(3).trim();
        });
    } catch (error) {
      return [];
    }
  }

  /**
   * Gets a detailed diff of changed files
   */
  static async getGitDiff(projectPath: string): Promise<string> {
    try {
      const { stdout } = await execAsync('git diff HEAD', {
        cwd: projectPath,
        maxBuffer: 5 * 1024 * 1024, // 5MB buffer
      });

      return stdout;
    } catch (error) {
      return '';
    }
  }

  /**
   * Checks if Git is installed on the system
   */
  static async isGitInstalled(): Promise<boolean> {
    try {
      await execAsync('git --version');
      return true;
    } catch {
      return false;
    }
  }
}
