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
import { DEFAULT_WATCHER_CONFIG } from '~/types/watcher';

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
    
    logger.info('TerminalWatcherService initialized', { config: this.#config });
  }

  /**
   * Start watching the terminal
   * This method returns a Promise that resolves when the watcher completes
   */
  async startWatching(chatId: string, messageId: string): Promise<void> {
    if (this.#isActive) {
      logger.warn('Watcher already active');
      return;
    }

    logger.info('Starting terminal watcher', { chatId, messageId });
    
    this.#isActive = true;
    this.#startTime = Date.now();
    this.#metrics.startTime = this.#startTime;
    this.#consecutiveErrors = 0;
    this.#previousCommands = [];
    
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
      (output, event) => this.#handleTerminalEvent(output, event, chatId, messageId)
    );
    
    // Start the watcher loop
    this.#startWatcherLoop(chatId, messageId);
    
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

    logger.info('Stopping terminal watcher', { reason });
    
    this.#isActive = false;
    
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
    
    logger.info('🏁 Watcher stopped', { 
      state: this.#metrics.finalState,
      duration: `${this.#metrics.duration}ms`,
      cmds: this.#metrics.totalCommands,
      llmCalls: this.#metrics.llmCalls,
      tokens: this.#metrics.totalTokensUsed,
    });
    
    logger.info('📊 FINAL TOKEN SUMMARY', {
      total: this.#metrics.totalTokensUsed,
      calls: this.#metrics.llmCalls,
      avgPerCall: this.#metrics.llmCalls > 0 
        ? Math.round(this.#metrics.totalTokensUsed / this.#metrics.llmCalls) 
        : 0,
      seconds: Math.round(this.#metrics.duration / 1000),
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
    logger.info('Executing watcher command', { command });
    
    this.#currentCommand = command;
    this.#previousCommands.push(command);
    this.#metrics.totalCommands++;
    
    this.#updateStatus('executing', `Running: ${command}`, command);
    
    // Detect if this is a long-running dev server command
    const isDevServerCommand = /npm\s+run\s+(dev|start|preview)|npm\s+(start|dev)|yarn\s+(dev|start)|pnpm\s+(dev|start)/i.test(command);
    
    if (isDevServerCommand) {
      logger.info('Detected dev server command - running in background', { command });
      
      try {
        await this.#raxShell.ready();
        
        // Send command to terminal WITHOUT waiting for it to complete
        this.#raxShell.terminal?.input(command.trim() + '\n');
        
        logger.info('Dev server command sent, switching to watching mode');
        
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
            this.#analyzeTerminalOutput('current-chat', 'current-message');
          }
        }, 3000); // Wait 3 seconds for server to start up
      }
    }
    
    // Regular command - wait for completion
    try {
      await this.#raxShell.ready();
      
      logger.info('Shell ready, executing command', { command });
      
      const result = await this.#raxShell.executeCommand(
        `watcher-${Date.now()}`,
        command,
        () => {
          logger.debug('Command aborted by watcher');
        }
      );
      
      logger.info('Command execution result', { 
        command, 
        exitCode: result?.exitCode, 
        outputLength: result?.output?.length,
        success: result?.exitCode === 0
      });
      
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
      
      // Trigger immediate analysis after command completes
      setTimeout(() => {
        if (this.#isActive && !this.#llmCallInProgress) {
          const chatId = 'current-chat';
          const messageId = 'current-message';
          this.#analyzeTerminalOutput(chatId, messageId);
        }
      }, 1500); // Wait 1.5 seconds for output to settle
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
  async #startWatcherLoop(chatId: string, messageId: string): Promise<void> {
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
        await this.#analyzeTerminalOutput(chatId, messageId);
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
  #handleTerminalEvent(output: string, event: 'output' | 'exit' | 'prompt', chatId: string, messageId: string) {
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
          this.#analyzeTerminalOutput(chatId, messageId);
        }
      }, 500);
    }
  }

  /**
   * Analyze terminal output with LLM
   * The LLM reads the raw terminal output and decides what to do
   */
  async #analyzeTerminalOutput(chatId: string, messageId: string): Promise<void> {
    if (this.#llmCallInProgress) {
      return;
    }
    
    this.#llmCallInProgress = true;
    this.#lastLLMCall = Date.now();
    
    this.#updateStatus('analyzing', 'Analyzing terminal output...');
    
    try {
      // Get what's actually displayed in the terminal (what user sees)
      // Limit to last 200 lines to reduce token usage
      const terminalOutput = this.#raxShell.getTerminalDisplay(200);
      
      logger.debug('Sending terminal output to LLM', {
        outputLength: terminalOutput.length,
        outputPreview: terminalOutput.slice(-500) // Log last 500 chars
      });
      
      // Prepare LLM request - send everything as plain text
      const request: WatcherLLMRequest = {
        terminalOutput, // Send full terminal output
        currentState: this.status.get().state,
        chatId,
        messageId,
        previousCommands: this.#previousCommands,
        errorCount: this.#consecutiveErrors,
        context: await this.#getProjectContext(),
      };
      
      logger.info('📤 Calling LLM to analyze terminal output', {
        outputLen: terminalOutput.length,
        prevCmds: this.#previousCommands.length,
        state: this.status.get().state,
        llmCall: this.#metrics.llmCalls + 1,
      });
      
      this.#metrics.llmCalls++;
      const llmCallStartTime = Date.now();
      
      // Call LLM API - LLM will read terminal and decide action
      const response = await this.#callWatcherLLM(request);
      
      const llmCallDuration = Date.now() - llmCallStartTime;
      
      // Track token usage
      if (response.tokenUsage) {
        this.#metrics.totalTokensUsed += response.tokenUsage.totalTokens;
        logger.info('📥 LLM Response received', {
          duration: `${llmCallDuration}ms`,
          action: response.action,
          totalCalls: this.#metrics.llmCalls,
          thisTokens: response.tokenUsage.totalTokens,
          totalTokens: this.#metrics.totalTokensUsed,
          prompt: response.tokenUsage.promptTokens,
          completion: response.tokenUsage.completionTokens,
        });
      } else {
        logger.info('📥 LLM Response received', {
          duration: `${llmCallDuration}ms`,
          action: response.action,
          totalCalls: this.#metrics.llmCalls,
        });
      }
      
      this.#emitEvent({
        type: 'llm_called',
        timestamp: Date.now(),
        data: { request, response },
        state: this.status.get().state,
      });
      
      // Handle LLM response
      await this.#handleLLMResponse(response);
      
    } catch (error) {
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
    logger.info('🤖 LLM watcher decision', { 
      action: response.action, 
      command: response.command,
      reason: response.reason,
      confidence: response.confidence 
    });
    
    switch (response.action) {
      case 'command':
        if (response.command) {
          logger.info('📤 Watcher executing command from LLM', { command: response.command, reason: response.reason });
          this.#updateStatus('executing', response.reason || 'Executing command...', response.command);
          await this.executeCommand(response.command);
          this.#updateStatus('watching', 'Waiting for command to complete...');
        } else {
          logger.warn('⚠️ LLM said to run command but no command provided');
        }
        break;
        
      case 'complete':
        logger.info('✅ Watcher detected success!', { reason: response.reason });
        this.#updateStatus('success', response.reason || 'Application running successfully!', undefined, 100);
        await this.stopWatching('complete');
        break;
        
      case 'continue':
        logger.info('⏳ Watcher continuing to monitor', { reason: response.reason });
        this.#updateStatus('watching', response.reason || 'Monitoring terminal...');
        break;
        
      case 'error':
        logger.error('❌ Watcher detected error', { reason: response.reason });
        this.#consecutiveErrors++;
        this.#updateStatus('error', response.reason || 'Error detected');
        this.#metrics.errorMessages.push(response.reason || 'Unknown error');
        
        // If too many errors, stop the watcher
        if (this.#consecutiveErrors >= this.#config.maxConsecutiveErrors) {
          logger.error('🛑 Too many consecutive errors, stopping watcher');
          await this.stopWatching('max_errors');
        }
        break;
        
      default:
        logger.warn('⚠️ Unknown LLM response action', { action: response.action });
        this.#updateStatus('watching', 'Continuing to monitor...');
    }
  }


  /**
   * Get project context for LLM
   */
  async #getProjectContext(): Promise<WatcherLLMRequest['context']> {
    // This would check the WebContainer filesystem
    // For now, return basic context
    return {
      projectType: 'unknown',
      packageManager: 'npm',
      hasPackageJson: true,
      hasNodeModules: false,
    };
  }

  /**
   * Call watcher LLM API
   */
  async #callWatcherLLM(request: WatcherLLMRequest): Promise<WatcherLLMResponse> {
    // This will call the /api/watcher endpoint
    // For now, return a mock response
    logger.debug('Calling watcher LLM API', { request });
    
    try {
      const response = await fetch('/api/watcher', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });
      
      if (!response.ok) {
        throw new Error(`API call failed: ${response.statusText}`);
      }
      
      return await response.json();
    } catch (error) {
      logger.error('Watcher LLM API error', { error });
      // Return safe fallback
      return {
        action: 'continue',
        reason: 'API call failed, continuing to monitor',
        nextCheck: 5000,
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
        return 1000; // Check frequently during execution
      case 'analyzing':
        return 3000; // Wait a bit during analysis
      case 'watching':
        return 5000; // Normal monitoring interval
      default:
        return 2000;
    }
  }

  /**
   * Update watcher status
   */
  #updateStatus(
    state: WatcherState,
    message?: string,
    currentCommand?: string,
    progress?: number
  ): void {
    const terminalPreview = this.#raxShell.getRecentOutput(5);
    
    const newStatus = {
      state,
      message,
      currentCommand,
      terminalPreview,
      timestamp: Date.now(),
      progress,
    };
    
    this.status.set(newStatus);
    
    // Emit state change event for ActionRunner to update UI
    this.#emitEvent({
      type: 'state_change',
      timestamp: Date.now(),
      data: { state, message },
      state,
    });
    
    logger.debug('Status updated', { state, message });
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

// Export singleton factory
let watcherInstance: TerminalWatcherService | null = null;

export function getTerminalWatcher(raxShell: RaxShell, config?: Partial<WatcherConfig>): TerminalWatcherService {
  if (!watcherInstance) {
    watcherInstance = new TerminalWatcherService(raxShell, config);
  }
  return watcherInstance;
}

export function resetTerminalWatcher(): void {
  watcherInstance = null;
}
