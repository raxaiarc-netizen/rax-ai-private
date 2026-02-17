/**
 * Terminal Watcher Service
 * 
 * LLM-powered terminal monitoring system that:
 * - Watches terminal output in real-time
 * - Intelligently decides what commands to run
 * - Verifies application health
 * - Auto-recovers from errors
 */

import { atom } from 'nanostores';
import type { RaxShell } from '~/utils/shell';
import { createScopedLogger } from '~/utils/logger';
import type {
  WatcherState,
  WatcherStatus,
  WatcherConfig,
  WatcherEvent,
  WatcherMetrics,
  WatcherLLMRequest,
  WatcherLLMResponse,
} from '~/types/watcher';
import { DEFAULT_WATCHER_CONFIG, WATCHER_TIMING } from '~/types/watcher';
import type { RuntimeAdapter } from '~/lib/runtime/adapter';

const logger = createScopedLogger('TerminalWatcher');

export type WatcherEventCallback = (event: WatcherEvent) => void;

export class TerminalWatcherService {
  #raxShell: RaxShell;
  #config: WatcherConfig;
  #isActive: boolean = false;
  #unregisterCallback?: () => void;
  #watcherInterval?: NodeJS.Timeout;
  #llmCallInProgress: boolean = false;
  #lastLLMCall: number = 0;
  #consecutiveErrors: number = 0;
  #startTime?: number;
  #metrics: WatcherMetrics;
  #previousCommands: string[] = [];
  #eventCallbacks: WatcherEventCallback[] = [];
  #currentCommand?: string;
  #completionPromise?: { resolve: () => void; reject: (error: Error) => void };
  #abortController?: AbortController; // For canceling LLM calls
  #runtime?: RuntimeAdapter; // Reference to runtime for context detection
  #errorCallback?: (error: string, context: any) => void; // Callback to send errors to chat
  #directoryFixed: boolean = false; // Track if we've fixed directory issue

  // Public state atom for UI updates
  status = atom<WatcherStatus>({
    state: 'idle',
    timestamp: Date.now(),
    progress: 0,
  });

  constructor(raxShell: RaxShell, config?: Partial<WatcherConfig>) {
    this.#raxShell = raxShell;
    this.#config = { ...DEFAULT_WATCHER_CONFIG, ...config } as WatcherConfig;
    
    this.#metrics = {
      startTime: 0,
      totalCommands: 0,
      successfulCommands: 0,
      failedCommands: 0,
      llmCalls: 0,
      totalTokensUsed: 0,
      finalState: 'idle',
      errorMessages: [],
    };
  }

  /**
   * Start watching the terminal
   * This method returns a Promise that resolves when the watcher completes
   * @param runtime - Runtime adapter for context detection
   * @param onError - Callback to send errors to chat for AI to fix
   */
  async startWatching(runtime?: RuntimeAdapter, onError?: (error: string, context: any) => void): Promise<void> {
    if (this.#isActive) {
      logger.warn('Watcher already active');
      return;
    }

    logger.info('Starting terminal watcher');

    this.#isActive = true;
    this.#startTime = Date.now();
    this.#metrics.startTime = this.#startTime;
    this.#consecutiveErrors = 0;
    this.#previousCommands = [];
    this.#runtime = runtime;
    this.#errorCallback = onError;
    this.#directoryFixed = false;
    this.#abortController = new AbortController();

    // Check and fix directory on start
    await this.#checkAndFixDirectory();
    
    // Create completion promise
    const completionPromise = new Promise<void>((resolve, reject) => {
      this.#completionPromise = { resolve, reject };
    });
    
    // Clear output buffer for fresh start
    this.#raxShell.clearOutputBuffer();
    
    // Update status
    this.#updateStatus('initializing', 'Starting terminal watcher...');
    
    // Register callback for terminal events
    this.#unregisterCallback = this.#raxShell.registerWatcherCallback(
      (output, event) => this.#handleTerminalEvent(output, event)
    );
    
    // Start the watcher loop
    this.#startWatcherLoop();
    
    this.#emitEvent({
      type: 'state_change',
      timestamp: Date.now(),
      data: { from: 'idle', to: 'watching' },
      state: 'watching',
    });
    
    // Wait for watcher to complete (blocks until success/error/timeout)
    return completionPromise;
  }

  /**
   * Stop watching the terminal
   */
  async stopWatching(reason?: string): Promise<void> {
    if (!this.#isActive) {
      return;
    }

    this.#isActive = false;
    
    // Abort any pending LLM calls
    if (this.#abortController) {
      this.#abortController.abort();
      this.#abortController = undefined;
    }
    
    // Clear interval
    if (this.#watcherInterval) {
      clearTimeout(this.#watcherInterval);
      this.#watcherInterval = undefined;
    }
    
    // Unregister callback
    if (this.#unregisterCallback) {
      this.#unregisterCallback();
      this.#unregisterCallback = undefined;
    }
    
    // Update metrics
    this.#metrics.endTime = Date.now();
    this.#metrics.duration = this.#metrics.endTime - this.#metrics.startTime;
    this.#metrics.finalState = this.status.get().state;
    
    this.#updateStatus('stopped', reason || 'Watcher stopped');
    
    logger.info('Watcher completed', { 
      result: this.#metrics.finalState,
      duration: `${Math.round(this.#metrics.duration / 1000)}s`,
      tokens: this.#metrics.totalTokensUsed,
      llmCalls: this.#metrics.llmCalls,
    });
    
    this.#emitEvent({
      type: 'complete',
      timestamp: Date.now(),
      data: { metrics: this.#metrics },
      state: 'stopped',
    });
    
    // Resolve the completion promise
    if (this.#completionPromise) {
      const currentState = this.status.get().state;
      if (currentState === 'success' || reason === 'complete') {
        this.#completionPromise.resolve();
      } else if (currentState === 'error' || currentState === 'timeout') {
        this.#completionPromise.reject(new Error(`Watcher failed: ${reason}`));
      } else {
        this.#completionPromise.resolve(); // Default to resolve
      }
      this.#completionPromise = undefined;
    }
  }

  /**
   * Execute a command through the watcher
   */
  async executeCommand(command: string): Promise<{ success: boolean; output: string; exitCode: number }> {
    this.#currentCommand = command;
    this.#previousCommands.push(command);
    this.#metrics.totalCommands++;
    
    this.#updateStatus('executing', `Running: ${command}`, command);
    
    // Detect if this is a long-running dev server command
    const isDevServerCommand = this.#isDevServerCommand(command);
    
    if (isDevServerCommand) {
      
      try {
        await this.#raxShell.ready();
        
        // Send command to terminal WITHOUT waiting for it to complete
        this.#raxShell.terminal?.input(command.trim() + '\n');
        
        // Switch to watching immediately
        this.#updateStatus('watching', 'Dev server starting, monitoring output...');
        
        this.#emitEvent({
          type: 'command_executed',
          timestamp: Date.now(),
          data: { command, success: true, background: true },
          state: 'watching',
        });
        
        this.#metrics.successfulCommands++;
        
        return {
          success: true,
          output: 'Dev server started in background',
          exitCode: 0,
        };
      } catch (error) {
        logger.error('Failed to start dev server', { error });
        this.#metrics.failedCommands++;
        this.#consecutiveErrors++;
        
        return {
          success: false,
          output: error instanceof Error ? error.message : String(error),
          exitCode: -1,
        };
      } finally {
        this.#currentCommand = undefined;
        
        // Trigger analysis after a short delay to check if server started
        setTimeout(() => {
          if (this.#isActive && !this.#llmCallInProgress) {
            this.#analyzeTerminalOutput();
          }
        }, WATCHER_TIMING.DEV_SERVER_STARTUP_WAIT);
      }
    }
    
    // Regular command - wait for completion
    try {
      await this.#raxShell.ready();
      
      const result = await this.#raxShell.executeCommand(
        `watcher-${Date.now()}`,
        command,
        () => {
          logger.debug('Command aborted by watcher');
        }
      );
      
      const success = result?.exitCode === 0;
      
      if (success) {
        this.#metrics.successfulCommands++;
        this.#consecutiveErrors = 0;
      } else {
        this.#metrics.failedCommands++;
        this.#consecutiveErrors++;
        this.#metrics.errorMessages.push(`Command failed: ${command} (exit ${result?.exitCode})`);
      }
      
      this.#emitEvent({
        type: 'command_executed',
        timestamp: Date.now(),
        data: { command, success, exitCode: result?.exitCode },
        state: this.status.get().state,
      });
      
      // Switch back to watching immediately after command completes
      this.#updateStatus('watching', 'Command completed, analyzing output...');
      
      return {
        success,
        output: result?.output || '',
        exitCode: result?.exitCode || -1,
      };
    } catch (error) {
      logger.error('Command execution error', { error, command });
      this.#metrics.failedCommands++;
      this.#consecutiveErrors++;
      this.#metrics.errorMessages.push(`Command error: ${error}`);
      
      // Switch back to watching even on error
      this.#updateStatus('watching', 'Command failed, analyzing error...');
      
      return {
        success: false,
        output: error instanceof Error ? error.message : String(error),
        exitCode: -1,
      };
    } finally {
      this.#currentCommand = undefined;
      
      // Check directory again after command (in case command changed it)
      if (!this.#directoryFixed) {
        await this.#checkAndFixDirectory();
      }

      // Trigger immediate analysis after command completes
      setTimeout(() => {
        if (this.#isActive && !this.#llmCallInProgress) {
          this.#analyzeTerminalOutput();
        }
      }, WATCHER_TIMING.COMMAND_COMPLETION_WAIT);
    }
  }

  /**
   * Get current watcher status
   */
  getStatus(): WatcherStatus {
    return this.status.get();
  }

  /**
   * Get watcher metrics
   */
  getMetrics(): WatcherMetrics {
    return { ...this.#metrics };
  }

  /**
   * Register event callback
   */
  onEvent(callback: WatcherEventCallback): () => void {
    this.#eventCallbacks.push(callback);
    return () => {
      const index = this.#eventCallbacks.indexOf(callback);
      if (index > -1) {
        this.#eventCallbacks.splice(index, 1);
      }
    };
  }

  /**
   * Check if watcher is active
   */
  isActive(): boolean {
    return this.#isActive;
  }

  // Private methods

  /**
   * Main watcher loop
   */
  async #startWatcherLoop(): Promise<void> {
    const loop = async () => {
      if (!this.#isActive) {
        return;
      }
      
      // Check for timeout
      if (this.#startTime && Date.now() - this.#startTime > this.#config.maxDuration) {
        logger.warn('Watcher timeout reached');
        this.#updateStatus('timeout', 'Watcher timeout - maximum duration exceeded');
        await this.stopWatching('timeout');
        // Reject the promise on timeout
        if (this.#completionPromise) {
          this.#completionPromise.reject(new Error('Watcher timeout'));
          this.#completionPromise = undefined;
        }
        return;
      }
      
      // Check for too many LLM calls
      if (this.#metrics.llmCalls >= this.#config.maxLLMCalls) {
        logger.error('Max LLM calls reached', { calls: this.#metrics.llmCalls });
        this.#updateStatus('error', 'Too many LLM calls - stopping to prevent runaway costs');
        await this.stopWatching('max_llm_calls');
        if (this.#completionPromise) {
          this.#completionPromise.reject(new Error('Max LLM calls exceeded'));
          this.#completionPromise = undefined;
        }
        return;
      }
      
      // Check for too many consecutive errors
      if (this.#consecutiveErrors >= this.#config.maxConsecutiveErrors) {
        logger.error('Too many consecutive errors', { count: this.#consecutiveErrors });
        this.#updateStatus('error', 'Too many consecutive errors');
        await this.stopWatching('max_errors');
        // Reject the promise on max errors
        if (this.#completionPromise) {
          this.#completionPromise.reject(new Error('Too many consecutive errors'));
          this.#completionPromise = undefined;
        }
        return;
      }
      
      // If we're in executing state but no command is running, switch to watching
      const currentState = this.status.get().state;
      if (currentState === 'executing' && !this.#currentCommand) {
        logger.info('No command running but state is executing - switching to watching');
        this.#updateStatus('watching', 'Monitoring terminal output...');
      }
      
      // Check if we should call LLM
      const timeSinceLastCall = Date.now() - this.#lastLLMCall;
      const shouldCallLLM = timeSinceLastCall >= this.#config.llmCallInterval && !this.#llmCallInProgress;
      
      if (shouldCallLLM) {
        await this.#analyzeTerminalOutput();
      }
      
      // Schedule next check
      const nextCheckDelay = this.#getNextCheckDelay();
      this.#watcherInterval = setTimeout(loop, nextCheckDelay) as any;
    };
    
    // Start the loop
    await loop();
  }

  /**
   * Handle terminal events
   */
  #handleTerminalEvent(output: string, event: 'output' | 'exit' | 'prompt') {
    if (!this.#isActive) {
      return;
    }
    
    logger.debug('Terminal event', { event, outputLength: output.length });
    
    this.#emitEvent({
      type: 'output_captured',
      timestamp: Date.now(),
      data: { event, outputLength: output.length },
      state: this.status.get().state,
    });
    
    // On command exit or prompt, trigger immediate analysis
    if (event === 'exit' || event === 'prompt') {
      // Trigger analysis on next tick
      setTimeout(() => {
        if (this.#isActive && !this.#llmCallInProgress) {
          this.#analyzeTerminalOutput();
        }
      }, WATCHER_TIMING.TERMINAL_EVENT_DELAY);
    }
  }

  /**
   * Analyze terminal output with LLM
   * The LLM reads the raw terminal output and decides what to do
   */
  async #analyzeTerminalOutput(): Promise<void> {
    if (this.#llmCallInProgress) {
      return;
    }
    
    this.#llmCallInProgress = true;
    this.#lastLLMCall = Date.now();
    
    this.#updateStatus('analyzing', 'Analyzing terminal output...');
    
    try {
      // Get what's actually displayed in the terminal (what user sees)
      // Only send last 15 lines to save tokens (most recent output is what matters)
      const terminalOutput = this.#raxShell.getTerminalDisplay(15);
      
      // Get project context for better LLM decisions
      const context = await this.#getProjectContext();
      
      // Prepare LLM request - send everything as plain text
      const request: WatcherLLMRequest = {
        terminalOutput,
        currentState: this.status.get().state,
        previousCommands: this.#previousCommands,
        errorCount: this.#consecutiveErrors,
        context,
      };
      
      this.#metrics.llmCalls++;
      const llmCallStartTime = Date.now();
      
      // Call LLM API - LLM will read terminal and decide action
      const response = await this.#callWatcherLLM(request);
      
      const llmCallDuration = Date.now() - llmCallStartTime;
      
      // Track token usage
      if (response.tokenUsage) {
        this.#metrics.totalTokensUsed += response.tokenUsage.totalTokens;
      }
      
      this.#emitEvent({
        type: 'llm_called',
        timestamp: Date.now(),
        data: { request, response, duration: llmCallDuration },
        state: this.status.get().state,
      });
      
      // Handle LLM response
      await this.#handleLLMResponse(response);
      
    } catch (error) {
      // Don't count aborted calls as errors
      if (error instanceof Error && error.name === 'AbortError') {
        logger.info('LLM call aborted');
        return;
      }
      
      logger.error('LLM analysis error', { error });
      this.#consecutiveErrors++;
      
      this.#emitEvent({
        type: 'error',
        timestamp: Date.now(),
        data: { error: error instanceof Error ? error.message : String(error) },
        state: 'error',
      });
    } finally {
      this.#llmCallInProgress = false;
    }
  }

  /**
   * Handle LLM response
   */
  async #handleLLMResponse(response: WatcherLLMResponse): Promise<void> {
    const confidence = response.confidence || 0.5;
    
    switch (response.action) {
      case 'command':
        if (response.command) {
          // Validate command for security
          if (!this.#isCommandSafe(response.command)) {
            logger.warn('Unsafe command rejected', { command: response.command });
            this.#updateStatus('error', 'Unsafe command detected', undefined, undefined, confidence);
            return;
          }
          
          this.#updateStatus('executing', response.reason || 'Executing command...', response.command, undefined, confidence);
          await this.executeCommand(response.command);
          this.#updateStatus('watching', 'Waiting for command to complete...', undefined, undefined, confidence);
        } else {
          logger.warn('LLM said to run command but no command provided');
        }
        break;
        
      case 'complete':
        this.#updateStatus('success', response.reason || 'Application running successfully!', undefined, 100, confidence);
        await this.stopWatching('complete');
        break;
        
      case 'continue':
        this.#updateStatus('watching', response.reason || 'Monitoring terminal...', undefined, undefined, confidence);
        break;
        
      case 'error':
        this.#consecutiveErrors++;
        this.#updateStatus('error', response.reason || 'Error detected', undefined, undefined, confidence);
        this.#metrics.errorMessages.push(response.reason || 'Unknown error');

        // Send error to chat for AI to fix
        if (this.#errorCallback) {
          const errorContext = {
            error: response.reason || 'Unknown error',
            terminalOutput: this.#raxShell.getTerminalDisplay(20),
            previousCommands: this.#previousCommands,
            projectContext: await this.#getProjectContext(),
          };

          logger.info('📤 Sending error to chat for AI to fix');
          this.#errorCallback(response.reason || 'Unknown error', errorContext);
        }

        // If too many errors, stop the watcher
        if (this.#consecutiveErrors >= this.#config.maxConsecutiveErrors) {
          logger.error('🛑 Too many consecutive errors, stopping watcher');
          await this.stopWatching('max_errors');
        }
        break;
        
      default:
        logger.warn('⚠️ Unknown LLM response action', { action: response.action });
        this.#updateStatus('watching', 'Continuing to monitor...', undefined, undefined, confidence);
    }
  }

  /**
   * Validate command for security
   * Prevents dangerous commands from being executed
   */
  #isCommandSafe(command: string): boolean {
    const dangerousPatterns = [
      /rm\s+-rf\s+\//, // Don't delete root
      /:\(\)\{\s*:\|:&\s*\};:/, // Fork bomb
      />\s*\/dev\/sda/, // Don't write to disk
      /curl.*\|.*sh/, // Don't execute remote scripts
      /wget.*\|.*sh/, // Don't execute remote scripts
      /eval/, // Don't use eval
      /exec/, // Be careful with exec
    ];
    
    for (const pattern of dangerousPatterns) {
      if (pattern.test(command)) {
        logger.error('Dangerous command pattern detected', { command, pattern: pattern.toString() });
        return false;
      }
    }
    
    return true;
  }

  /**
   * Detect if command is a dev server (long-running process)
   */
  #isDevServerCommand(command: string): boolean {
    const devServerPatterns = [
      // npm patterns
      /npm\s+run\s+(dev|start|preview|serve)/i,
      /npm\s+(start|dev)/i,
      // yarn patterns
      /yarn\s+(dev|start|serve)/i,
      // pnpm patterns
      /pnpm\s+(dev|start|run\s+dev)/i,
      // bun patterns
      /bun\s+(dev|start|run\s+dev)/i,
      // direct tool invocations
      /\b(vite|next\s+dev|webpack-dev-server|ng\s+serve|astro\s+dev|remix\s+dev)\b/i,
      // python dev servers
      /python.*manage\.py\s+runserver/i,
      /flask\s+run/i,
      /uvicorn.*--reload/i,
      // other frameworks
      /expo\s+start/i,
      /react-scripts\s+start/i,
      /vue-cli-service\s+serve/i,
      /nuxt\s+dev/i,
      /svelte-kit\s+dev/i,
    ];
    
    return devServerPatterns.some(pattern => pattern.test(command));
  }


  /**
   * Check if we're in the correct directory and navigate if needed
   */
  async #checkAndFixDirectory(): Promise<void> {
    if (!this.#runtime || this.#runtime.type !== 'native' || this.#directoryFixed) {
      return;
    }

    try {
      logger.info('[DirectoryCheck] Checking current directory...');

      // Get current directory from terminal output
      const terminalOutput = this.#raxShell.getTerminalDisplay(5);
      const workingDir = this.#runtime.workingDirectory;

      // Check if we can see "~" or home directory pattern in terminal
      const isInHomeDir = terminalOutput.includes('~') &&
                         !terminalOutput.includes(workingDir) &&
                         terminalOutput.includes('/bin/bash');

      if (isInHomeDir && workingDir) {
        logger.info('[DirectoryCheck] Detected home directory, navigating to project directory:', workingDir);

        // Navigate to correct directory
        const cdCommand = `cd "${workingDir}"`;
        await this.#raxShell.ready();
        this.#raxShell.terminal?.input(cdCommand + '\n');

        this.#directoryFixed = true;

        this.#emitEvent({
          type: 'directory_fixed',
          timestamp: Date.now(),
          data: { from: '~', to: workingDir },
          state: this.status.get().state,
        });

        logger.info('[DirectoryCheck] ✅ Navigated to correct directory');
      } else {
        logger.info('[DirectoryCheck] Already in correct directory or not applicable');
        this.#directoryFixed = true;
      }
    } catch (error) {
      logger.error('[DirectoryCheck] Failed to check/fix directory:', error);
    }
  }

  /**
   * Get project context for LLM
   * Reads package.json to understand project type and available scripts
   */
  async #getProjectContext(): Promise<WatcherLLMRequest['context']> {
    if (!this.#runtime) {
      return {
        projectType: 'unknown',
        packageManager: 'npm',
        hasPackageJson: false,
        hasNodeModules: false,
        scripts: [],
        workingDirectory: undefined,
        isInCorrectDirectory: false,
      };
    }

    try {
      // Check if package.json exists
      let hasPackageJson = false;
      let packageJson: any = null;

      try {
        const packageJsonContent = await this.#runtime.fs.readFile('package.json', 'utf-8');
        packageJson = JSON.parse(packageJsonContent as string);
        hasPackageJson = true;
      } catch {
        hasPackageJson = false;
      }

      // Check if node_modules exists
      let hasNodeModules = false;
      try {
        await this.#runtime.fs.readdir('node_modules');
        hasNodeModules = true;
      } catch {
        hasNodeModules = false;
      }

      // Detect package manager
      let packageManager = 'npm';
      try {
        await this.#runtime.fs.readFile('pnpm-lock.yaml');
        packageManager = 'pnpm';
      } catch {
        try {
          await this.#runtime.fs.readFile('yarn.lock');
          packageManager = 'yarn';
        } catch {
          try {
            await this.#runtime.fs.readFile('bun.lockb');
            packageManager = 'bun';
          } catch {
            packageManager = 'npm';
          }
        }
      }

      // Detect project type from dependencies
      let projectType = 'unknown';
      const scripts: string[] = [];
      
      if (packageJson) {
        const deps = { ...packageJson.dependencies, ...packageJson.devDependencies };
        
        if (deps['next']) projectType = 'next';
        else if (deps['react'] && deps['vite']) projectType = 'vite-react';
        else if (deps['@remix-run/react']) projectType = 'remix';
        else if (deps['vue']) projectType = 'vue';
        else if (deps['svelte']) projectType = 'svelte';
        else if (deps['@angular/core']) projectType = 'angular';
        else if (deps['astro']) projectType = 'astro';
        else if (deps['expo']) projectType = 'expo';
        else if (deps['react']) projectType = 'react';
        else if (deps['express']) projectType = 'express';
        
        // Extract available scripts
        if (packageJson.scripts) {
          scripts.push(...Object.keys(packageJson.scripts));
        }
      }

      // Add directory context
      const workingDirectory = this.#runtime.type === 'native' ? this.#runtime.workingDirectory : undefined;
      const isInCorrectDirectory = hasPackageJson; // If we can read package.json, we're in the right place

      return {
        projectType,
        packageManager,
        hasPackageJson,
        hasNodeModules,
        scripts,
        workingDirectory,
        isInCorrectDirectory,
      };
    } catch (error) {
      logger.error('Failed to get project context', { error });
      return {
        projectType: 'unknown',
        packageManager: 'npm',
        hasPackageJson: false,
        hasNodeModules: false,
        scripts: [],
        workingDirectory: this.#runtime.type === 'native' ? this.#runtime.workingDirectory : undefined,
        isInCorrectDirectory: false,
      };
    }
  }

  /**
   * Call watcher LLM API with timeout and abort support
   */
  async #callWatcherLLM(request: WatcherLLMRequest): Promise<WatcherLLMResponse> {
    logger.debug('Calling watcher LLM API', { request });
    
    try {
      // Create timeout promise
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('LLM call timeout')), this.#config.llmCallTimeout);
      });
      
      // Make fetch call with abort signal
      const fetchPromise = fetch('/api/watcher', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
        signal: this.#abortController?.signal,
      });
      
      // Race between fetch and timeout
      const response = await Promise.race([fetchPromise, timeoutPromise]);
      
      if (!response.ok) {
        throw new Error(`API call failed: ${response.statusText}`);
      }
      
      return await response.json();
    } catch (error) {
      // Check if abort was intentional
      if (error instanceof Error && error.name === 'AbortError') {
        logger.info('LLM call aborted intentionally');
        throw error;
      }
      
      logger.error('Watcher LLM API error', { error });
      
      // Return safe fallback
      return {
        action: 'continue',
        reason: 'API call failed, continuing to monitor',
        nextCheck: WATCHER_TIMING.STATE_CHECK_WATCHING,
        confidence: 0.1,
      };
    }
  }

  /**
   * Get delay for next check based on current state
   */
  #getNextCheckDelay(): number {
    const state = this.status.get().state;
    
    switch (state) {
      case 'executing':
        return WATCHER_TIMING.STATE_CHECK_EXECUTING;
      case 'analyzing':
        return WATCHER_TIMING.STATE_CHECK_ANALYZING;
      case 'watching':
        return WATCHER_TIMING.STATE_CHECK_WATCHING;
      default:
        return WATCHER_TIMING.STATE_CHECK_DEFAULT;
    }
  }

  /**
   * Update watcher status
   */
  #updateStatus(
    state: WatcherState,
    message?: string,
    currentCommand?: string,
    progress?: number,
    confidence?: number
  ): void {
    const terminalPreview = this.#raxShell.getRecentOutput(5);
    
    const newStatus: WatcherStatus = {
      state,
      message,
      currentCommand,
      terminalPreview,
      timestamp: Date.now(),
      progress,
      confidence,
      llmCallsUsed: this.#metrics.llmCalls,
      tokensUsed: this.#metrics.totalTokensUsed,
    };
    
    this.status.set(newStatus);
    
    // Emit state change event for ActionRunner to update UI
    this.#emitEvent({
      type: 'state_change',
      timestamp: Date.now(),
      data: { state, message },
      state,
    });
    
    logger.debug('Status updated', { state, message, llmCalls: this.#metrics.llmCalls });
  }

  /**
   * Emit event to registered callbacks
   */
  #emitEvent(event: WatcherEvent): void {
    for (const callback of this.#eventCallbacks) {
      try {
        callback(event);
      } catch (error) {
        logger.error('Event callback error', { error });
      }
    }
  }
}

// Factory function - creates a new watcher instance per shell
// No more singleton pattern to avoid cross-contamination between projects
export function createTerminalWatcher(raxShell: RaxShell, config?: Partial<WatcherConfig>): TerminalWatcherService {
  return new TerminalWatcherService(raxShell, config);
}
