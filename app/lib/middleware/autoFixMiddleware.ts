/**
 * Auto-Fix Middleware
 * Intercepts build/runtime errors and automatically sends them to AI for fixing
 * This makes auto-fix work automatically without manual integration
 */

import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('AutoFixMiddleware');

export interface ErrorContext {
  error: string;
  file?: string;
  line?: number;
  column?: number;
  stack?: string;
}

let autoFixCallback: ((prompt: string) => void) | null = null;
let lastAutoFixTime = 0;
const AUTO_FIX_COOLDOWN = 10000; // 10 seconds between auto-fixes

/**
 * Register the callback function that sends messages to AI
 */
export function registerAutoFixCallback(callback: (prompt: string) => void) {
  autoFixCallback = callback;
  logger.info('Auto-fix callback registered');
}

/**
 * Unregister the callback
 */
export function unregisterAutoFixCallback() {
  autoFixCallback = null;
  logger.info('Auto-fix callback unregistered');
}

/**
 * Parse error message to extract useful information
 */
export function parseError(error: string): ErrorContext | null {
  // Pattern 1: Vite/Babel errors: [plugin:name] /path/file.tsx:line:col: message
  let match = error.match(/\[plugin:[^\]]+\]\s+([^:\s]+\.(?:tsx?|jsx?|css|html)):(\d+):(\d+):\s*(.+)/);
  if (match) {
    return {
      error: match[4],
      file: match[1].replace('/home/project/', '').replace(process.cwd(), ''),
      line: parseInt(match[2]),
      column: parseInt(match[3]),
    };
  }
  
  // Pattern 2: file.tsx: Error message (line:col)
  match = error.match(/([^:\s]+\.(?:tsx?|jsx?)):\s+(.+?)\s*\((\d+):(\d+)\)/);
  if (match) {
    return {
      error: match[2],
      file: match[1],
      line: parseInt(match[3]),
      column: parseInt(match[4]),
    };
  }
  
  // Pattern 3: Standard file:line:col format
  match = error.match(/([^:\s]+\.(?:tsx?|jsx?)):(\d+):(\d+):\s*(.+)/);
  if (match) {
    return {
      error: match[4],
      file: match[1],
      line: parseInt(match[2]),
      column: parseInt(match[3]),
    };
  }
  
  // Pattern 4: Just file and error
  match = error.match(/([^:\s]+\.(?:tsx?|jsx?))[:\s]+(.+)/);
  if (match) {
    return {
      error: match[2],
      file: match[1],
    };
  }
  
  return null;
}

/**
 * Check if error should trigger auto-fix
 */
function shouldAutoFix(error: string): boolean {
  const now = Date.now();
  
  // Check cooldown
  if (now - lastAutoFixTime < AUTO_FIX_COOLDOWN) {
    logger.debug('Auto-fix on cooldown');
    return false;
  }
  
  // Only auto-fix certain error types
  const autoFixableErrors = [
    'unexpected token',
    'syntax error',
    'cannot find name',
    'property .* does not exist',
    'type .* is not assignable',
    'missing semicolon',
    'expected',
    'import .* not found',
    'module not found',
  ];
  
  const errorLower = error.toLowerCase();
  return autoFixableErrors.some(pattern => 
    errorLower.includes(pattern) || new RegExp(pattern, 'i').test(error)
  );
}

/**
 * Create auto-fix prompt from error
 */
function createAutoFixPrompt(errorContext: ErrorContext): string {
  const lines = [
    '🔧 **Auto-Fix Request**',
    '',
    'Your last change introduced an error:',
    '',
    '```',
    errorContext.error,
    '```',
    '',
  ];
  
  if (errorContext.file) {
    lines.push(`**File:** \`${errorContext.file}\``);
    if (errorContext.line) {
      lines.push(`**Line:** ${errorContext.line}`);
    }
    lines.push('');
  }
  
  lines.push('**Instructions:**');
  lines.push(`1. Review the code in \`${errorContext.file || 'the affected file'}\``);
  lines.push('2. Fix the error');
  lines.push('3. Ensure the fix resolves the issue');
  lines.push('4. Do not introduce new errors');
  lines.push('');
  lines.push('Please fix this error now.');
  
  return lines.join('\n');
}

/**
 * Handle error and trigger auto-fix if appropriate
 */
export function handleErrorForAutoFix(error: string): boolean {
  if (!autoFixCallback) {
    logger.debug('No auto-fix callback registered');
    return false;
  }
  
  if (!shouldAutoFix(error)) {
    logger.debug('Error not auto-fixable:', error.substring(0, 100));
    return false;
  }
  
  const errorContext = parseError(error);
  if (!errorContext) {
    logger.warn('Could not parse error for auto-fix');
    return false;
  }
  
  lastAutoFixTime = Date.now();
  
  const fixPrompt = createAutoFixPrompt(errorContext);
  logger.info('Triggering auto-fix for:', errorContext.file);
  
  try {
    autoFixCallback(fixPrompt);
    return true;
  } catch (err) {
    logger.error('Auto-fix callback failed:', err);
    return false;
  }
}

/**
 * Monitor terminal output for errors
 */
export function monitorTerminalForErrors(output: string): void {
  // Check if output contains error
  if (
    output.includes('[plugin:') ||
    output.includes('Error:') ||
    output.includes('error TS') ||
    output.toLowerCase().includes('unexpected token')
  ) {
    handleErrorForAutoFix(output);
  }
}
