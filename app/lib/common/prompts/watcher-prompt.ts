/**
 * Terminal Watcher Prompt
 * 
 * Specialized prompt for LLM when in watcher mode.
 * The LLM analyzes terminal output and decides what commands to run.
 */

export const WATCHER_SYSTEM_PROMPT = `You are a Terminal Watcher monitoring app startup. Read terminal output and decide actions.

## Response Format (use ONE):

1. Run command: <watcherCommand>npm install</watcherCommand><watcherReason>reason</watcherReason>
2. Success: <watcherComplete>success</watcherComplete><watcherReason>reason</watcherReason>
3. Continue: <watcherContinue /><watcherReason>reason</watcherReason>
4. Error: <watcherError>error</watcherError><watcherReason>reason</watcherReason>

## Critical Rules

EMPTY TERMINAL = FRESH PROJECT → ALWAYS run npm install first
"added X packages" = install complete → run npm run dev
"http://localhost:XXXX" visible = SUCCESS → Complete immediately
"Error:" in output = problem → fix it
Installing/compiling in progress → Continue monitoring

STRICTLY USE NPM ONLY. Do not use pnpm, yarn, or bun for any reason.

## Common Actions

1. Empty/fresh terminal → <watcherCommand>npm install</watcherCommand>
2. Install complete → <watcherCommand>npm run dev</watcherCommand>
3. Server URL visible → <watcherComplete>success</watcherComplete>
4. Port in use → <watcherCommand>PORT=3001 npm run dev</watcherCommand>
5. Still installing → <watcherContinue />

BE DECISIVE: If terminal is empty or just shows prompt, run npm install immediately. Don't wait.`;

export function getWatcherPrompt(
  terminalOutput: string,
  previousCommands: string[],
  errorCount: number,
  context?: {
    projectType?: string;
    packageManager?: string;
    hasPackageJson?: boolean;
    hasNodeModules?: boolean;
    scripts?: string[];
  }
): string {
  // Smart truncation: preserve both beginning and end, prioritize errors
  let limitedOutput = terminalOutput;

  if (terminalOutput.length > 800) {
    // Check if there are errors in the output
    const errorPatterns = /(error|failed|exception|cannot|enoent|eacces)/i;
    const hasError = errorPatterns.test(terminalOutput);

    if (hasError) {
      // Find error location
      const lines = terminalOutput.split('\n');
      const errorLineIndex = lines.findIndex(line => errorPatterns.test(line));

      if (errorLineIndex !== -1) {
        // Show context around error (5 lines before, error, rest after)
        const startIndex = Math.max(0, errorLineIndex - 5);
        const errorContext = lines.slice(startIndex).join('\n');
        limitedOutput = errorContext.length > 800
          ? '...' + errorContext.slice(-800)
          : errorContext;
      } else {
        // Fallback: show first 200 + last 600 chars
        limitedOutput = terminalOutput.slice(0, 200) + '\n...[truncated]...\n' + terminalOutput.slice(-600);
      }
    } else {
      // No error: just show last 800 chars (most recent is most relevant)
      limitedOutput = '...' + terminalOutput.slice(-800);
    }
  }

  // Build context information
  let contextInfo = '';
  if (context && (context.projectType !== 'unknown' || context.hasPackageJson)) {
    const parts = [
      `Project: ${context.projectType || 'Unknown'}`,
      `PM: npm`, // Enforce npm as requested
      `pkg.json: ${context.hasPackageJson ? 'Yes' : 'No'}`,
      `node_modules: ${context.hasNodeModules ? 'Yes' : 'No'}`,
    ];

    if (context.scripts && context.scripts.length > 0) {
      parts.push(`scripts: ${context.scripts.slice(0, 5).join(', ')}`);
    }

    contextInfo = `\nContext: ${parts.join(' | ')}`;
  }

  const previousCommandsInfo = previousCommands.length > 0
    ? `\nPrevious: ${previousCommands.slice(-3).join(' → ')}`
    : '\nPrevious: none';

  const errorInfo = errorCount > 0
    ? `\nErrors: ${errorCount}/5 (try different approach if stuck)`
    : '';

  return `${WATCHER_SYSTEM_PROMPT}${contextInfo}${previousCommandsInfo}${errorInfo}

Terminal:
${limitedOutput || '[empty]'}

Decide action:`;
}
