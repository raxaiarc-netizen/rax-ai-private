/**
 * Terminal Watcher Types
 * 
 * The terminal watcher is an LLM-powered system that monitors terminal output,
 * intelligently decides what commands to run, and verifies application health.
 */

export type WatcherState = 
  | 'idle'           // Not active
  | 'initializing'   // Starting up watcher
  | 'watching'       // Monitoring terminal output
  | 'analyzing'      // LLM is analyzing output
  | 'executing'      // Running a command
  | 'success'        // App running successfully
  | 'error'          // Error detected
  | 'timeout'        // Watcher timeout
  | 'stopped';       // Manually stopped

export type WatcherActionType = 'start' | 'stop' | 'command' | 'complete' | 'error';

export interface WatcherAction {
  type: 'watcher';
  action: WatcherActionType;
  content: string;
  command?: string;
  reason?: string;
  status?: 'success' | 'error' | 'warning';
}

export interface WatcherStatus {
  state: WatcherState;
  currentCommand?: string;
  terminalPreview?: string;
  timestamp: number;
  message?: string;
  progress?: number; // 0-100
  error?: string;
  confidence?: number; // 0-1 confidence from LLM
  llmCallsUsed?: number; // Track LLM usage
  tokensUsed?: number; // Track token usage
}

export interface WatcherAlert {
  type: 'info' | 'success' | 'error' | 'warning';
  title: string;
  description: string;
  content?: string;
  terminalOutput?: string;
  canRetry?: boolean;
  source: 'watcher';
}

export interface TerminalOutputBuffer {
  lines: string[];
  maxLines: number;
  lastUpdate: number;
}

export interface WatcherEvent {
  type: 'state_change' | 'command_executed' | 'output_captured' | 'llm_called' | 'error' | 'complete' | 'directory_fixed';
  timestamp: number;
  data: any;
  state: WatcherState;
}

export interface WatcherConfig {
  maxDuration: number;          // Max watcher duration in ms (default: 10 minutes)
  maxConsecutiveErrors: number; // Max errors before giving up (default: 5)
  maxLLMCalls: number;          // Max total LLM calls to prevent runaway costs (default: 50)
  llmCallInterval: number;      // Min time between LLM calls in ms (default: 2000)
  llmCallTimeout: number;       // Timeout for LLM API calls in ms (default: 30000)
  outputBufferSize: number;     // Max lines to keep in buffer (default: 200)
  healthCheckInterval: number;  // How often to check app health in ms (default: 5000)
}

export interface WatcherLLMRequest {
  terminalOutput: string;
  currentState: WatcherState;
  previousCommands: string[];
  errorCount: number;
  context?: {
    projectType?: string;
    packageManager?: string;
    hasPackageJson?: boolean;
    hasNodeModules?: boolean;
    scripts?: string[];
    workingDirectory?: string;
    isInCorrectDirectory?: boolean;
  };
}

export interface WatcherLLMResponse {
  action: 'command' | 'complete' | 'continue' | 'error';
  command?: string;
  reason?: string;
  analysis?: string;
  nextCheck?: number; // How long to wait before next check (ms)
  confidence?: number; // 0-1 how confident LLM is
  tokenUsage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface WatcherMetrics {
  startTime: number;
  endTime?: number;
  duration?: number;
  totalCommands: number;
  successfulCommands: number;
  failedCommands: number;
  llmCalls: number;
  totalTokensUsed: number;
  finalState: WatcherState;
  errorMessages: string[];
}

// Default configuration
export const DEFAULT_WATCHER_CONFIG: WatcherConfig = {
  maxDuration: 10 * 60 * 1000,      // 10 minutes
  maxConsecutiveErrors: 5,
  maxLLMCalls: 50,                   // Prevent runaway costs
  llmCallInterval: 2000,             // 2 seconds
  llmCallTimeout: 30000,             // 30 seconds timeout for LLM calls
  outputBufferSize: 200,
  healthCheckInterval: 5000,         // 5 seconds
};

// Named constants for timing
export const WATCHER_TIMING = {
  DEV_SERVER_STARTUP_WAIT: 3000,     // Wait 3s after starting dev server
  COMMAND_COMPLETION_WAIT: 1500,     // Wait 1.5s after command completes
  TERMINAL_EVENT_DELAY: 500,         // Wait 0.5s after terminal event
  STATE_CHECK_EXECUTING: 1000,       // Check every 1s during execution
  STATE_CHECK_ANALYZING: 3000,       // Check every 3s during analysis
  STATE_CHECK_WATCHING: 5000,        // Check every 5s during watching
  STATE_CHECK_DEFAULT: 2000,         // Default check interval
};
