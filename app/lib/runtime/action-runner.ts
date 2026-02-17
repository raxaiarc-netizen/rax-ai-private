import { path as nodePath } from '~/utils/path';
import { atom, map, type MapStore } from 'nanostores';
import type { ActionAlert, RaxAction, DeployAlert, FileHistory, SupabaseAction, SupabaseAlert, WatcherAction, WatcherAlert } from '~/types/actions';
import type { WatcherStatus } from '~/types/watcher';
import { createScopedLogger } from '~/utils/logger';
import { unreachable } from '~/utils/unreachable';
import { WORK_DIR } from '~/utils/constants';
import type { ActionCallbackData } from './message-parser';
import type { RaxShell } from '~/utils/shell';
import { cleanTerminalOutput } from '~/utils/shell';
import { createTerminalWatcher } from '~/lib/services/terminalWatcher';
import type { TerminalWatcherService } from '~/lib/services/terminalWatcher';
import { getRuntime, hasRuntime } from '~/lib/runtime/factory';
import type { RuntimeAdapter } from '~/lib/runtime/adapter';

const logger = createScopedLogger('ActionRunner');

export type ActionStatus = 'pending' | 'running' | 'complete' | 'aborted' | 'failed';

export type BaseActionState = RaxAction & {
  status: Exclude<ActionStatus, 'failed'>;
  abort: () => void;
  executed: boolean;
  abortSignal: AbortSignal;
};

export type FailedActionState = RaxAction &
  Omit<BaseActionState, 'status'> & {
    status: Extract<ActionStatus, 'failed'>;
    error: string;
  };

export type ActionState = BaseActionState | FailedActionState;

type BaseActionUpdate = Partial<Pick<BaseActionState, 'status' | 'abort' | 'executed'>>;

export type ActionStateUpdate =
  | BaseActionUpdate
  | (Omit<BaseActionUpdate, 'status'> & { status: 'failed'; error: string });

type ActionsMap = MapStore<Record<string, ActionState>>;

class ActionCommandError extends Error {
  readonly _output: string;
  readonly _header: string;

  constructor(message: string, output: string) {
    // Create a formatted message that includes both the error message and output
    const formattedMessage = `Failed To Execute Shell Command: ${message}\n\nOutput:\n${output}`;
    super(formattedMessage);

    // Set the output separately so it can be accessed programmatically
    this._header = message;
    this._output = output;

    // Maintain proper prototype chain
    Object.setPrototypeOf(this, ActionCommandError.prototype);

    // Set the name of the error for better debugging
    this.name = 'ActionCommandError';
  }

  // Optional: Add a method to get just the terminal output
  get output() {
    return this._output;
  }
  get header() {
    return this._header;
  }
}

export class ActionRunner {
  #runtime: RuntimeAdapter | null = null;
  #currentExecutionPromise: Promise<void> = Promise.resolve();
  #shellTerminal: () => RaxShell;
  #terminalWatcher?: TerminalWatcherService;
  runnerId = atom<string>(`${Date.now()}`);
  actions: ActionsMap = map({});
  onAlert?: (alert: ActionAlert) => void;
  onSupabaseAlert?: (alert: SupabaseAlert) => void;
  onDeployAlert?: (alert: DeployAlert) => void;
  onWatcherAlert?: (alert: WatcherAlert) => void;
  onWatcherStatusUpdate?: (status: WatcherStatus) => void;
  onToggleTerminal?: (show: boolean) => void;
  onSwitchView?: (view: 'code' | 'preview' | 'diff') => void;
  onSendMessage?: (message: string) => void; // Callback to send errors to chat
  buildOutput?: { path: string; exitCode: number; output: string };

  constructor(
    getShellTerminal: () => RaxShell,
    onAlert?: (alert: ActionAlert) => void,
    onSupabaseAlert?: (alert: SupabaseAlert) => void,
    onDeployAlert?: (alert: DeployAlert) => void,
    onWatcherAlert?: (alert: WatcherAlert) => void,
    onWatcherStatusUpdate?: (status: WatcherStatus) => void,
    onToggleTerminal?: (show: boolean) => void,
    onSwitchView?: (view: 'code' | 'preview' | 'diff') => void,
    onSendMessage?: (message: string) => void,
  ) {
    this.#shellTerminal = getShellTerminal;
    this.onAlert = onAlert;
    this.onSupabaseAlert = onSupabaseAlert;
    this.onDeployAlert = onDeployAlert;
    this.onWatcherAlert = onWatcherAlert;
    this.onWatcherStatusUpdate = onWatcherStatusUpdate;
    this.onToggleTerminal = onToggleTerminal;
    this.onSwitchView = onSwitchView;
    this.onSendMessage = onSendMessage;

    // Initialize runtime adapter
    if (hasRuntime()) {
      this.#runtime = getRuntime();
    }
  }

  /**
   * Cleanup method - call when component unmounts or chat is closed
   * Ensures watcher is properly stopped to prevent background LLM calls
   */
  async dispose() {
    logger.info('Disposing ActionRunner - cleaning up resources');

    // Stop any active watcher to prevent zombie processes
    if (this.#terminalWatcher && this.#terminalWatcher.isActive()) {
      logger.info('Stopping active watcher on dispose');
      await this.#terminalWatcher.stopWatching('component_unmount');
      this.#terminalWatcher = undefined;
    }
  }

  /**
   * Normalize file paths from LLM to ensure consistent format
   * LLM can return either relative paths (src/App.tsx) or absolute paths (/home/project/src/App.tsx)
   * This method ensures all paths start with WORK_DIR for consistent processing
   */
  private normalizeFilePath(filePath: string): string {
    // Already has correct prefix
    if (filePath.startsWith(WORK_DIR)) {
      return filePath;
    }

    // Absolute path with wrong prefix - remove leading slashes and prepend WORK_DIR
    if (filePath.startsWith('/')) {
      logger.warn(`Unexpected absolute path: ${filePath}, normalizing to WORK_DIR`);
      return nodePath.join(WORK_DIR, filePath.replace(/^\/+/, ''));
    }

    // Relative path - prepend WORK_DIR
    return nodePath.join(WORK_DIR, filePath);
  }

  addAction(data: ActionCallbackData) {
    const { actionId } = data;

    const actions = this.actions.get();
    const action = actions[actionId];

    if (action) {
      // action already added
      return;
    }

    const abortController = new AbortController();

    this.actions.setKey(actionId, {
      ...data.action,
      status: 'pending',
      executed: false,
      abort: () => {
        abortController.abort();
        this.#updateAction(actionId, { status: 'aborted' });
      },
      abortSignal: abortController.signal,
    });

    // REMOVED: Don't wait for execution queue to show 'running' status
    // Status will be set to 'running' immediately when runAction is called
  }

  async runAction(data: ActionCallbackData, isStreaming: boolean = false) {
    const { actionId } = data;
    const action = this.actions.get()[actionId];

    if (!action) {
      unreachable(`Action ${actionId} not found`);
    }

    if (action.executed) {
      return; // No return value here
    }

    if (isStreaming && action.type !== 'file') {
      return; // No return value here
    }

    // FIXED: Only set status to 'running' once (not on every streaming update)
    // This prevents the CSS animation from restarting on every word/line change
    const updateData: any = {
      ...action,
      ...data.action,
      executed: !isStreaming,
    };

    // Only set status to 'running' if not already running
    // This prevents animation restart on streaming updates
    if (action.status !== 'running') {
      updateData.status = 'running';
    }
    // If already running, status stays 'running' - no animation restart!

    this.#updateAction(actionId, updateData);

    this.#currentExecutionPromise = this.#currentExecutionPromise
      .then(() => {
        return this.#executeAction(actionId, isStreaming);
      })
      .catch((error) => {
        logger.error('Action execution promise failed:', error);
      });

    await this.#currentExecutionPromise;

    return;
  }

  async #executeAction(actionId: string, isStreaming: boolean = false) {
    const action = this.actions.get()[actionId];

    // Status already set to 'running' in runAction, no need to set again
    // this.#updateAction(actionId, { status: 'running' });

    try {
      switch (action.type) {
        case 'watcher': {
          await this.#runWatcherAction(action as WatcherAction);
          break;
        }
        case 'shell': {
          // Shell actions are deprecated - watcher handles all commands now
          logger.warn('Shell action ignored - use watcher instead', { action });
          this.#updateAction(actionId, { 
            status: 'aborted',
            error: 'Shell actions are deprecated. Use terminal watcher instead.',
          });
          break;
        }
        case 'file': {
          await this.#runFileAction(action);
          break;
        }
        case 'supabase': {
          try {
            await this.handleSupabaseAction(action as SupabaseAction);
          } catch (error: any) {
            // Update action status
            this.#updateAction(actionId, {
              status: 'failed',
              error: error instanceof Error ? error.message : 'Supabase action failed',
            });

            // Return early without re-throwing
            return;
          }
          break;
        }
        case 'build': {
          const buildOutput = await this.#runBuildAction(action);

          // Store build output for deployment
          this.buildOutput = buildOutput;
          break;
        }
        case 'start': {
          // Start actions are deprecated - watcher handles dev server startup now
          logger.warn('Start action ignored - use watcher instead', { action });
          this.#updateAction(actionId, { 
            status: 'aborted',
            error: 'Start actions are deprecated. Use terminal watcher instead.',
          });
          break;
        }
      }

      // FIXED: Don't mark as complete during streaming to prevent flickering
      // During streaming, status stays 'running' for continuous blue glow
      // Only mark complete when streaming finishes (isStreaming: false)
      if (!isStreaming) {
        this.#updateAction(actionId, {
          status: action.abortSignal.aborted ? 'aborted' : 'complete',
        });
      }
    } catch (error) {
      if (action.abortSignal.aborted) {
        return;
      }

      this.#updateAction(actionId, { status: 'failed', error: 'Action failed' });
      logger.error(`[${action.type}]:Action failed\n\n`, error);

      if (!(error instanceof ActionCommandError)) {
        return;
      }

      this.onAlert?.({
        type: 'error',
        title: 'Dev Server Failed',
        description: error.header,
        content: error.output,
      });

      // re-throw the error to be caught in the promise chain
      throw error;
    }
  }

  async #runShellAction(action: ActionState) {
    if (action.type !== 'shell') {
      unreachable('Expected shell action');
    }

    const shell = this.#shellTerminal();
    await shell.ready();

    if (!shell || !shell.terminal || !shell.process) {
      unreachable('Shell terminal not found');
    }

    // Pre-validate command for common issues
    const validationResult = await this.#validateShellCommand(action.content);

    if (validationResult.shouldModify && validationResult.modifiedCommand) {
      logger.debug(`Modified command: ${action.content} -> ${validationResult.modifiedCommand}`);
      action.content = validationResult.modifiedCommand;
    }

    const resp = await shell.executeCommand(this.runnerId.get(), action.content, () => {
      logger.debug(`[${action.type}]:Aborting Action\n\n`, action);
      action.abort();
    });
    logger.debug(`${action.type} Shell Response: [exit code:${resp?.exitCode}]`);

    if (resp?.exitCode != 0) {
      const enhancedError = this.#createEnhancedShellError(action.content, resp?.exitCode, resp?.output);
      throw new ActionCommandError(enhancedError.title, enhancedError.details);
    }
  }

  async #runStartAction(action: ActionState) {
    if (action.type !== 'start') {
      unreachable('Expected shell action');
    }

    if (!this.#shellTerminal) {
      unreachable('Shell terminal not found');
    }

    const shell = this.#shellTerminal();
    await shell.ready();

    if (!shell || !shell.terminal || !shell.process) {
      unreachable('Shell terminal not found');
    }

    // Show terminal when starting the dev server
    if (this.onToggleTerminal) {
      this.onToggleTerminal(true);
    }

    // Auto-detect if npm install is needed
    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    let needsInstall = false;
    let hasPackageJson = false;

    try {
      // Check if package.json exists
      await this.#runtime.fs.readFile('package.json', 'utf-8');
      hasPackageJson = true;

      // Check if node_modules exists
      try {
        await this.#runtime.fs.readdir('node_modules');
        logger.debug('node_modules already exists, skipping install');
      } catch {
        // node_modules doesn't exist
        needsInstall = true;
        logger.debug('node_modules not found, will run npm install');
      }
    } catch {
      // package.json doesn't exist, no need to install
      logger.debug('No package.json found, skipping install');
    }

    // If we need to install dependencies, do it first
    if (needsInstall && hasPackageJson) {
      logger.info('Running npm install before starting dev server...');

      // Run npm install
      const installResp = await shell.executeCommand(this.runnerId.get(), 'npm install', () => {
        logger.debug('[install]:Aborting Action\n\n');
        action.abort();
      });

      logger.debug(`npm install Response: [exit code:${installResp?.exitCode}]`);

      if (installResp?.exitCode != 0) {
        throw new ActionCommandError('Failed To Install Dependencies', installResp?.output || 'No Output Available');
      }

      logger.info('Dependencies installed successfully');
    }

    // Now run the dev command
    const resp = await shell.executeCommand(this.runnerId.get(), action.content, () => {
      logger.debug(`[${action.type}]:Aborting Action\n\n`, action);
      action.abort();
    });
    logger.debug(`${action.type} Shell Response: [exit code:${resp?.exitCode}]`);

    if (resp?.exitCode != 0) {
      throw new ActionCommandError('Failed To Start Application', resp?.output || 'No Output Available');
    }

    // After dev server starts successfully, switch to preview view
    // Add a small delay to let the server fully initialize
    setTimeout(() => {
      if (this.onSwitchView) {
        this.onSwitchView('preview');
        logger.info('Switched to preview view after dev server started');
      }
    }, 2000);

    return resp;
  }

  async #runFileAction(action: ActionState) {
    if (action.type !== 'file') {
      unreachable('Expected file action');
    }

    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    // Normalize path to ensure consistent format (always starts with WORK_DIR)
    const normalizedPath = this.normalizeFilePath(action.filePath);

    // Handle path based on runtime type
    let targetPath: string;
    if (this.#runtime.type === 'webcontainer') {
      // For WebContainer, convert absolute virtual path to relative path
      if (!normalizedPath.startsWith('/')) {
        // Already relative - use as-is
        targetPath = normalizedPath;
      } else if (normalizedPath.startsWith(WORK_DIR)) {
        // Absolute with correct prefix - make relative to WORK_DIR
        targetPath = normalizedPath.slice(WORK_DIR.length + 1);
      } else {
        // Absolute with wrong prefix - error
        throw new Error(`Invalid file path outside workspace: ${normalizedPath}`);
      }

      // Validate result
      if (!targetPath || targetPath.startsWith('..')) {
        throw new Error(`EINVAL: invalid file path '${action.filePath}' (normalized: ${normalizedPath})`);
      }
    } else {
      // For native/Electron, use the normalized absolute path
      targetPath = normalizedPath;
    }

    let folder = nodePath.dirname(targetPath);

    // remove trailing slashes
    folder = folder.replace(/\/+$/g, '');

    if (folder !== '.') {
      try {
        await this.#runtime.fs.mkdir(folder, { recursive: true });
        logger.debug('Created folder', folder);
      } catch (error) {
        logger.error('Failed to create folder\n\n', error);
      }
    }

    try {
      // Validate action.content is a string
      if (typeof action.content !== 'string') {
        logger.error(`Invalid action.content type for ${targetPath}:`, typeof action.content);
        logger.error('Content value:', action.content);
        throw new Error(`File action content must be a string, got ${typeof action.content}`);
      }
      
      // CRITICAL FIX: Clean corrupted content
      // Remove D1 database responses, API logs, and other stdout pollution
      let cleanContent = action.content;
      
      // Detect if content is corrupted (contains database responses or API logs)
      const corruptionPatterns = [
        /\[?\{"success":\d+,"meta":\d+,"results":\d+\}/g,  // D1 responses
        /\[?\{"filePath":"[^"]+","content":"/g,             // API request data
        /"miniflare\.db"/g,                                 // Miniflare logs
        /\[\["Native",\d+\],/g,                             // Native bindings
        /"D1PreparedStatement"/g,                           // D1 statements
        /"HeadResult"/g,                                    // R2 head results
      ];
      
      let hasCorruption = false;
      for (const pattern of corruptionPatterns) {
        if (pattern.test(cleanContent)) {
          hasCorruption = true;
          break;
        }
      }
      
      if (hasCorruption) {
        logger.warn(`Detected corrupted content in ${targetPath}, attempting to clean...`);
        
        // Try to extract the actual file content from the corrupted data
        // Look for JSON content pattern: {"filePath":"...","content":"ACTUAL_CONTENT",...}
        const contentMatch = cleanContent.match(/"content":"((?:[^"\\]|\\.)*)"/);
        if (contentMatch && contentMatch[1]) {
          // Unescape the JSON string
          try {
            cleanContent = JSON.parse(`"${contentMatch[1]}"`);
            logger.info(`Successfully extracted clean content for ${targetPath} (${cleanContent.length} chars)`);
          } catch (e) {
            logger.error(`Failed to parse extracted content for ${targetPath}:`, e);
          }
        }
        
        // If that didn't work, try to find content between markers
        if (hasCorruption && cleanContent === action.content) {
          // Remove everything before and after the actual file content
          // Look for patterns like: ...}some_actual_content[{"id":...
          cleanContent = cleanContent
            .replace(/^\[?\{[^}]*\}[^\n]*/g, '')  // Remove leading JSON objects
            .replace(/\[?\{[^}]*\}[^\n]*$/g, '')  // Remove trailing JSON objects
            .trim();
        }
      }
      
      // Final validation - ensure content looks reasonable
      if (cleanContent.length === 0 && action.content.length > 0) {
        logger.error(`Cleaning resulted in empty content for ${targetPath}!`);
        logger.error(`Original length: ${action.content.length}, tried to extract from: ${action.content.substring(0, 500)}`);
        throw new Error(`Failed to extract clean content from corrupted data for ${targetPath}`);
      }

      logger.debug(`Writing file ${targetPath} (${cleanContent.length} chars)`);

      await this.#runtime.fs.writeFile(targetPath, cleanContent);
      logger.debug(`File written ${targetPath}`);

      // In native/Electron mode, there's no file watcher to update the store,
      // so we need to explicitly update the files store after writing.
      if (this.#runtime.type === 'native') {
        try {
          const { workbenchStore } = await import('~/lib/stores/workbench');

          // Use normalized path as store key (already has /home/project/... prefix)
          // This matches the convention used by WebContainer and the rest of the app
          const storeKey = normalizedPath;

          workbenchStore.files.setKey(storeKey, {
            type: 'file',
            content: cleanContent,
            isBinary: false,
          });

          // Ensure parent directories exist in the store (only within WORK_DIR)
          // Extract the relative path under /home/project/ and create intermediate dirs
          const relativeToWorkDir = storeKey.startsWith(WORK_DIR + '/')
            ? storeKey.slice(WORK_DIR.length + 1)
            : storeKey;
          const relativeParts = relativeToWorkDir.split('/');

          for (let i = 1; i < relativeParts.length; i++) {
            const dirPath = WORK_DIR + '/' + relativeParts.slice(0, i).join('/');

            if (!workbenchStore.files.get()[dirPath]) {
              workbenchStore.files.setKey(dirPath, { type: 'folder' });
            }
          }

          logger.debug(`Files store updated for: ${storeKey}`);
        } catch (storeError) {
          logger.warn('Failed to update files store (non-critical):', storeError);
        }
      }

      // Trigger preview refresh after file write
      // Use setTimeout to allow dev server time to recompile
      setTimeout(async () => {
        try {
          const { workbenchStore } = await import('~/lib/stores/workbench');
          workbenchStore.refreshAllPreviews();
          logger.debug(`Preview refresh triggered for: ${targetPath}`);
        } catch (refreshError) {
          logger.warn('Failed to refresh preview (non-critical):', refreshError);
        }
      }, 500);
    } catch (error) {
      logger.error('Failed to write file\n\n', error);
      throw error;
    }
  }

  #updateAction(id: string, newState: ActionStateUpdate) {
    const actions = this.actions.get();

    this.actions.setKey(id, { ...actions[id], ...newState });
  }

  async getFileHistory(filePath: string): Promise<FileHistory | null> {
    try {
      if (!this.#runtime) {
        throw new Error('Runtime not available');
      }

      const historyPath = this.#getHistoryPath(filePath);
      const content = await this.#runtime.fs.readFile(historyPath, 'utf-8');

      return JSON.parse(content as string);
    } catch (error) {
      logger.error('Failed to get file history:', error);
      return null;
    }
  }

  async saveFileHistory(filePath: string, history: FileHistory) {
    // const webcontainer = await this.#webcontainer;
    const historyPath = this.#getHistoryPath(filePath);

    await this.#runFileAction({
      type: 'file',
      filePath: historyPath,
      content: JSON.stringify(history),
      changeSource: 'auto-save',
    } as any);
  }

  #getHistoryPath(filePath: string) {
    return nodePath.join('.history', filePath);
  }

  async #runBuildAction(action: ActionState) {
    if (action.type !== 'build') {
      unreachable('Expected build action');
    }

    // Trigger build started alert
    this.onDeployAlert?.({
      type: 'info',
      title: 'Building Application',
      description: 'Building your application...',
      stage: 'building',
      buildStatus: 'running',
      deployStatus: 'pending',
      source: 'netlify',
    });

    if (!this.#runtime) {
      throw new Error('Runtime not available');
    }

    // Create a new terminal specifically for the build
    const buildProcess = await this.#runtime.terminal.spawn('npm', ['run', 'build'], {});

    let output = '';
    const reader = buildProcess.output.getReader();

    // Read output
    (async () => {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        output += value;
      }
    })();

    const exitCode = await buildProcess.exit;

    if (exitCode !== 0) {
      // Trigger build failed alert
      this.onDeployAlert?.({
        type: 'error',
        title: 'Build Failed',
        description: 'Your application build failed',
        content: output || 'No build output available',
        stage: 'building',
        buildStatus: 'failed',
        deployStatus: 'pending',
        source: 'netlify',
      });

      throw new ActionCommandError('Build Failed', output || 'No Output Available');
    }

    // Trigger build success alert
    this.onDeployAlert?.({
      type: 'success',
      title: 'Build Completed',
      description: 'Your application was built successfully',
      stage: 'deploying',
      buildStatus: 'complete',
      deployStatus: 'running',
      source: 'netlify',
    });

    // Check for common build directories
    const commonBuildDirs = ['dist', 'build', 'out', 'output', '.next', 'public'];

    let buildDir = '';

    // Get workdir based on runtime type
    let workdir = this.#runtime.workingDirectory || WORK_DIR;
    if (this.#runtime.type === 'webcontainer') {
      const { WebContainerAdapter } = await import('~/lib/runtime/adapters/webcontainer');
      const adapter = this.#runtime as unknown as InstanceType<typeof WebContainerAdapter>;
      const wc = await adapter.getWebContainer();
      workdir = wc.workdir;
    }

    // Try to find the first existing build directory
    for (const dir of commonBuildDirs) {
      const dirPath = nodePath.join(workdir, dir);

      try {
        await this.#runtime.fs.readdir(dirPath);
        buildDir = dirPath;
        break;
      } catch {
        continue;
      }
    }

    // If no build directory was found, use the default (dist)
    if (!buildDir) {
      buildDir = nodePath.join(workdir, 'dist');
    }

    return {
      path: buildDir,
      exitCode,
      output,
    };
  }
  async handleSupabaseAction(action: SupabaseAction) {
    const { operation, content, filePath } = action;
    logger.debug('[Supabase Action]:', { operation, filePath, content });

    switch (operation) {
      case 'migration':
        if (!filePath) {
          throw new Error('Migration requires a filePath');
        }

        // Show alert for migration action
        this.onSupabaseAlert?.({
          type: 'info',
          title: 'Supabase Migration',
          description: `Create migration file: ${filePath}`,
          content,
          source: 'supabase',
        });

        // Only create the migration file
        await this.#runFileAction({
          type: 'file',
          filePath,
          content,
          changeSource: 'supabase',
        } as any);
        return { success: true };

      case 'query': {
        // Always show the alert and let the SupabaseAlert component handle connection state
        this.onSupabaseAlert?.({
          type: 'info',
          title: 'Supabase Query',
          description: 'Execute database query',
          content,
          source: 'supabase',
        });

        // The actual execution will be triggered from SupabaseChatAlert
        return { pending: true };
      }

      default:
        throw new Error(`Unknown operation: ${operation}`);
    }
  }

  // Add this method declaration to the class
  handleDeployAction(
    stage: 'building' | 'deploying' | 'complete',
    status: ActionStatus,
    details?: {
      url?: string;
      error?: string;
      source?: 'netlify' | 'vercel' | 'github' | 'gitlab';
    },
  ): void {
    if (!this.onDeployAlert) {
      logger.debug('No deploy alert handler registered');
      return;
    }

    const alertType = status === 'failed' ? 'error' : status === 'complete' ? 'success' : 'info';

    const title =
      stage === 'building'
        ? 'Building Application'
        : stage === 'deploying'
          ? 'Deploying Application'
          : 'Deployment Complete';

    const description =
      status === 'failed'
        ? `${stage === 'building' ? 'Build' : 'Deployment'} failed`
        : status === 'running'
          ? `${stage === 'building' ? 'Building' : 'Deploying'} your application...`
          : status === 'complete'
            ? `${stage === 'building' ? 'Build' : 'Deployment'} completed successfully`
            : `Preparing to ${stage === 'building' ? 'build' : 'deploy'} your application`;

    const buildStatus =
      stage === 'building' ? status : stage === 'deploying' || stage === 'complete' ? 'complete' : 'pending';

    const deployStatus = stage === 'building' ? 'pending' : status;

    this.onDeployAlert({
      type: alertType,
      title,
      description,
      content: details?.error || '',
      url: details?.url,
      stage,
      buildStatus: buildStatus as any,
      deployStatus: deployStatus as any,
      source: details?.source || 'netlify',
    });
  }

  async #validateShellCommand(command: string): Promise<{
    shouldModify: boolean;
    modifiedCommand?: string;
    warning?: string;
  }> {
    const trimmedCommand = command.trim();

    // Handle rm commands that might fail due to missing files
    if (trimmedCommand.startsWith('rm ') && !trimmedCommand.includes(' -f')) {
      const rmMatch = trimmedCommand.match(/^rm\s+(.+)$/);

      if (rmMatch) {
        const filePaths = rmMatch[1].split(/\s+/);

        // Check if any of the files exist using runtime
        try {
          if (!this.#runtime) {
            return { shouldModify: false };
          }

          const existingFiles = [];

          for (const filePath of filePaths) {
            if (filePath.startsWith('-')) {
              continue;
            } // Skip flags

            try {
              await this.#runtime.fs.readFile(filePath);
              existingFiles.push(filePath);
            } catch {
              // File doesn't exist, skip it
            }
          }

          if (existingFiles.length === 0) {
            // No files exist, modify command to use -f flag to avoid error
            return {
              shouldModify: true,
              modifiedCommand: `rm -f ${filePaths.join(' ')}`,
              warning: 'Added -f flag to rm command as target files do not exist',
            };
          } else if (existingFiles.length < filePaths.length) {
            // Some files don't exist, modify to only remove existing ones with -f for safety
            return {
              shouldModify: true,
              modifiedCommand: `rm -f ${filePaths.join(' ')}`,
              warning: 'Added -f flag to rm command as some target files do not exist',
            };
          }
        } catch (error) {
          logger.debug('Could not validate rm command files:', error);
        }
      }
    }

    // Handle cd commands to non-existent directories
    if (trimmedCommand.startsWith('cd ')) {
      const cdMatch = trimmedCommand.match(/^cd\s+(.+)$/);

      if (cdMatch) {
        const targetDir = cdMatch[1].trim();

        try {
          if (!this.#runtime) {
            return { shouldModify: false };
          }

          await this.#runtime.fs.readdir(targetDir);
        } catch {
          return {
            shouldModify: true,
            modifiedCommand: `mkdir -p ${targetDir} && cd ${targetDir}`,
            warning: 'Directory does not exist, created it first',
          };
        }
      }
    }

    // Handle cp/mv commands with missing source files
    if (trimmedCommand.match(/^(cp|mv)\s+/)) {
      const parts = trimmedCommand.split(/\s+/);

      if (parts.length >= 3) {
        const sourceFile = parts[1];

        try {
          if (!this.#runtime) {
            return { shouldModify: false };
          }

          await this.#runtime.fs.readFile(sourceFile);
        } catch {
          return {
            shouldModify: false,
            warning: `Source file '${sourceFile}' does not exist`,
          };
        }
      }
    }

    return { shouldModify: false };
  }

  async #runWatcherAction(action: WatcherAction) {
    if (action.type !== 'watcher') {
      unreachable('Expected watcher action');
    }

    logger.info('Running watcher action', { action: action.action, command: action.command });

    const shell = this.#shellTerminal();
    await shell.ready();

    // Create a new terminal watcher instance per action
    // This prevents cross-contamination between different projects/sessions
    if (!this.#terminalWatcher || !this.#terminalWatcher.isActive()) {
      this.#terminalWatcher = createTerminalWatcher(shell);
      
      // Subscribe to watcher events
      this.#terminalWatcher.onEvent((event) => {
        logger.debug('Watcher event', { type: event.type, state: event.state });
        
        // Update workbench store with watcher status for UI
        const currentStatus = this.#terminalWatcher?.getStatus();
        if (currentStatus && this.onWatcherStatusUpdate) {
          this.onWatcherStatusUpdate(currentStatus);
        }
        
        // Emit watcher alerts based on events
        if (event.type === 'error' && this.onWatcherAlert) {
          this.onWatcherAlert({
            type: 'error',
            title: 'Watcher Error',
            description: 'Terminal watcher encountered an error',
            content: event.data?.error || 'Unknown error',
            source: 'watcher',
            canRetry: true,
          });
        }
        
        if (event.type === 'complete' && this.onWatcherAlert) {
          const finalState = event.data?.metrics?.finalState;
          if (finalState === 'success') {
            this.onWatcherAlert({
              type: 'success',
              title: 'Application Ready',
              description: 'Your application is running successfully!',
              source: 'watcher',
            });
          }
        }
      });
    }

    switch (action.action) {
      case 'start': {
        // Start watching terminal - THIS BLOCKS UNTIL WATCHER COMPLETES
        logger.info('Starting terminal watcher - will block until complete');
        
        // Show terminal
        if (this.onToggleTerminal) {
          this.onToggleTerminal(true);
        }
        
        // Immediately update UI with initializing status
        if (this.onWatcherStatusUpdate) {
          this.onWatcherStatusUpdate({
            state: 'initializing',
            message: 'Preparing terminal watcher...',
            timestamp: Date.now(),
            progress: 0,
          });
        }
        
        try {
          if (!this.#runtime) {
            throw new Error('Runtime not available');
          }

          // Create error callback to send errors to chat
          const handleError = (error: string, context: any) => {
            logger.info('📤 Error detected by watcher, sending to chat for AI to fix');

            // Format error message for chat
            const errorMessage = `🚨 **Terminal Error Detected**

**Error:** ${error}

**Terminal Output:**
\`\`\`
${context.terminalOutput}
\`\`\`

**Previous Commands:**
${context.previousCommands.map((cmd: string) => `- ${cmd}`).join('\n')}

**Project Context:**
- Type: ${context.projectContext.projectType}
- Package Manager: ${context.projectContext.packageManager}
- Has package.json: ${context.projectContext.hasPackageJson ? 'Yes' : 'No'}
- Has node_modules: ${context.projectContext.hasNodeModules ? 'Yes' : 'No'}
${context.projectContext.workingDirectory ? `- Working Directory: ${context.projectContext.workingDirectory}` : ''}

Please analyze this error and provide a fix.`;

            // Send to chat
            if (this.onSendMessage) {
              this.onSendMessage(errorMessage);
            }
          };

          // Start watcher with runtime for context and error callback
          // This Promise only resolves when watcher finishes (success/error/timeout)
          await this.#terminalWatcher.startWatching(this.#runtime, handleError);
          
          logger.info('Watcher completed successfully, continuing with response');
          
          // Update UI with final success status
          const finalStatus = this.#terminalWatcher.getStatus();
          if (finalStatus && this.onWatcherStatusUpdate) {
            this.onWatcherStatusUpdate(finalStatus);
          }
          
          // Switch to preview view after successful completion
          if (this.onSwitchView) {
            this.onSwitchView('preview');
          }
        } catch (error) {
          logger.error('Watcher failed', { error });
          
          // Emit error alert
          if (this.onWatcherAlert) {
            this.onWatcherAlert({
              type: 'error',
              title: 'Terminal Watcher Failed',
              description: error instanceof Error ? error.message : 'Watcher encountered an error',
              source: 'watcher',
              canRetry: true,
            });
          }
          
          // Don't throw - allow LLM to continue with explanation
        }
        break;
      }
      
      case 'stop': {
        // Stop watching terminal
        logger.info('Stopping terminal watcher');
        if (this.#terminalWatcher) {
          await this.#terminalWatcher.stopWatching(action.reason);
        }
        break;
      }
      
      case 'command': {
        // Execute a command through watcher
        if (action.command && this.#terminalWatcher) {
          logger.info('Executing watcher command', { command: action.command });
          await this.#terminalWatcher.executeCommand(action.command);
        }
        break;
      }
      
      case 'complete': {
        // Watcher completed successfully
        logger.info('Watcher completed', { status: action.status });
        if (this.#terminalWatcher) {
          await this.#terminalWatcher.stopWatching('complete');
        }
        
        // Switch to preview view
        if (this.onSwitchView) {
          this.onSwitchView('preview');
        }
        break;
      }
      
      case 'error': {
        // Watcher encountered error
        logger.error('Watcher error', { reason: action.reason });
        if (this.#terminalWatcher) {
          await this.#terminalWatcher.stopWatching('error');
        }
        
        // Emit error alert
        if (this.onWatcherAlert) {
          this.onWatcherAlert({
            type: 'error',
            title: 'Terminal Watcher Error',
            description: action.reason || 'An error occurred',
            content: action.content,
            source: 'watcher',
            canRetry: true,
          });
        }
        break;
      }
    }
  }

  #createEnhancedShellError(
    command: string,
    exitCode: number | undefined,
    output: string | undefined,
  ): {
    title: string;
    details: string;
  } {
    const trimmedCommand = command.trim();
    const firstWord = trimmedCommand.split(/\s+/)[0];

    // Common error patterns and their explanations
    const errorPatterns = [
      {
        pattern: /cannot remove.*No such file or directory/,
        title: 'File Not Found',
        getMessage: () => {
          const fileMatch = output?.match(/'([^']+)'/);
          const fileName = fileMatch ? fileMatch[1] : 'file';

          return `The file '${fileName}' does not exist and cannot be removed.\n\nSuggestion: Use 'ls' to check what files exist, or use 'rm -f' to ignore missing files.`;
        },
      },
      {
        pattern: /No such file or directory/,
        title: 'File or Directory Not Found',
        getMessage: () => {
          if (trimmedCommand.startsWith('cd ')) {
            const dirMatch = trimmedCommand.match(/cd\s+(.+)/);
            const dirName = dirMatch ? dirMatch[1] : 'directory';

            return `The directory '${dirName}' does not exist.\n\nSuggestion: Use 'mkdir -p ${dirName}' to create it first, or check available directories with 'ls'.`;
          }

          return `The specified file or directory does not exist.\n\nSuggestion: Check the path and use 'ls' to see available files.`;
        },
      },
      {
        pattern: /Permission denied/,
        title: 'Permission Denied',
        getMessage: () =>
          `Permission denied for '${firstWord}'.\n\nSuggestion: The file may not be executable. Try 'chmod +x filename' first.`,
      },
      {
        pattern: /command not found/,
        title: 'Command Not Found',
        getMessage: () =>
          `The command '${firstWord}' is not available in WebContainer.\n\nSuggestion: Check available commands or use a package manager to install it.`,
      },
      {
        pattern: /Is a directory/,
        title: 'Target is a Directory',
        getMessage: () =>
          `Cannot perform this operation - target is a directory.\n\nSuggestion: Use 'ls' to list directory contents or add appropriate flags.`,
      },
      {
        pattern: /File exists/,
        title: 'File Already Exists',
        getMessage: () => `File already exists.\n\nSuggestion: Use a different name or add '-f' flag to overwrite.`,
      },
    ];

    // Try to match known error patterns
    for (const errorPattern of errorPatterns) {
      if (output && errorPattern.pattern.test(output)) {
        return {
          title: errorPattern.title,
          details: errorPattern.getMessage(),
        };
      }
    }

    // Generic error with suggestions based on command type
    let suggestion = '';

    if (trimmedCommand.startsWith('npm ')) {
      suggestion = '\n\nSuggestion: Try running "npm install" first or check package.json.';
    } else if (trimmedCommand.startsWith('git ')) {
      suggestion = "\n\nSuggestion: Check if you're in a git repository or if remote is configured.";
    } else if (trimmedCommand.match(/^(ls|cat|rm|cp|mv)/)) {
      suggestion = '\n\nSuggestion: Check file paths and use "ls" to see available files.';
    }

    return {
      title: `Command Failed (exit code: ${exitCode})`,
      details: `Command: ${trimmedCommand}\n\nOutput: ${output || 'No output available'}${suggestion}`,
    };
  }

}
