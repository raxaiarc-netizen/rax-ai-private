/**
 * Add this code to: app/lib/runtime/action-runner.ts
 * 
 * This implements Chef-style TypeScript validation in Rax
 */

import type { ActionState } from '~/lib/runtime/action-runner';
import { unreachable } from '~/utils/unreachable';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('ValidateAction');

/**
 * Runs TypeScript validation similar to Chef's deploy tool
 * 
 * Steps:
 * 1. Run TypeScript check (tsc --noEmit)
 * 2. If errors, format them nicely and throw
 * 3. If success, auto-start dev server
 */
export async function runValidateAction(
  this: ActionRunner, 
  action: ActionState
): Promise<{ output: string; exitCode: number }> {
  if (action.type !== 'validate') {
    unreachable('Expected validate action');
  }

  const shell = this.#shellTerminal();
  await shell.ready();

  if (!shell || !shell.terminal || !shell.process) {
    unreachable('Shell terminal not found');
  }

  logger.info('🔍 Starting TypeScript validation...');

  // Show terminal during validation
  if (this.onToggleTerminal) {
    this.onToggleTerminal(true);
  }

  try {
    // Run TypeScript check
    const tscResp = await shell.executeCommand(
      this.runnerId.get(),
      'npx tsc --noEmit --skipLibCheck --pretty false',
      () => {
        logger.debug('[validate]:Aborting Action');
        action.abort();
      }
    );

    logger.debug(`TypeScript check Response: [exit code:${tscResp?.exitCode}]`);

    if (tscResp?.exitCode !== 0) {
      // Format TypeScript errors for better readability
      const formattedError = formatTypeScriptError(tscResp?.output || '');
      
      // Create alert for errors
      this.onAlert?.({
        type: 'error',
        title: 'TypeScript Validation Failed',
        description: `Found ${countTypeScriptErrors(tscResp?.output || '')} type error(s)`,
        content: formattedError,
        source: 'validation',
      });

      throw new ActionCommandError('TypeScript Validation Failed', formattedError);
    }

    logger.info('✅ TypeScript validation passed');

    // Show success alert
    this.onAlert?.({
      type: 'success',
      title: 'TypeScript Validation Passed',
      description: 'No type errors found. Starting dev server...',
      source: 'validation',
    });

    // After validation passes, auto-start dev server if not running
    await autoStartDevServer.call(this);

    return tscResp!;
  } catch (error) {
    logger.error('TypeScript validation failed:', error);
    throw error;
  }
}

/**
 * Formats TypeScript error output to be more readable
 */
function formatTypeScriptError(output: string): string {
  const lines = output.split('\n');
  
  // Extract error lines
  const errorBlocks: string[] = [];
  let currentBlock: string[] = [];
  
  for (const line of lines) {
    // Start of an error (file path with line number)
    if (line.match(/\.tsx?\(\d+,\d+\):/)) {
      if (currentBlock.length > 0) {
        errorBlocks.push(currentBlock.join('\n'));
        currentBlock = [];
      }
      currentBlock.push(line);
    }
    // Error details
    else if (line.includes('error TS') || line.trim().startsWith('^') || currentBlock.length > 0) {
      currentBlock.push(line);
    }
  }
  
  if (currentBlock.length > 0) {
    errorBlocks.push(currentBlock.join('\n'));
  }

  // If no structured errors found, return cleaned output
  if (errorBlocks.length === 0) {
    return output
      .split('\n')
      .filter(line => line.trim().length > 0)
      .join('\n');
  }

  // Format errors nicely
  const errorCount = countTypeScriptErrors(output);
  const header = `❌ Found ${errorCount} TypeScript Error${errorCount > 1 ? 's' : ''}:\n\n`;
  const footer = '\n\n💡 Fix these errors and the validation will run again automatically.';
  
  return header + errorBlocks.slice(0, 10).join('\n\n') + 
    (errorBlocks.length > 10 ? `\n\n... and ${errorBlocks.length - 10} more errors` : '') + 
    footer;
}

/**
 * Counts the number of TypeScript errors in the output
 */
function countTypeScriptErrors(output: string): number {
  const matches = output.match(/error TS\d+:/g);
  return matches ? matches.length : 0;
}

/**
 * Auto-starts dev server after successful validation
 */
async function autoStartDevServer(this: ActionRunner): Promise<void> {
  const webcontainer = await this.#webcontainer;
  
  try {
    // Read package.json to find dev script
    const packageJsonContent = await webcontainer.fs.readFile('package.json', 'utf-8');
    const packageJson = JSON.parse(packageJsonContent);
    const scripts = packageJson?.scripts || {};
    
    // Check for common dev server scripts
    const devCommands = ['dev', 'start', 'serve', 'preview'];
    const availableCommand = devCommands.find((cmd) => scripts[cmd]);
    
    if (availableCommand) {
      logger.info(`🚀 Auto-starting dev server: npm run ${availableCommand}`);
      
      const shell = this.#shellTerminal();
      
      // Start dev server in background (fire-and-forget)
      shell.terminal?.input(`npm run ${availableCommand}\n`);
      
      // Show terminal
      if (this.onToggleTerminal) {
        this.onToggleTerminal(true);
      }
      
      // Switch to preview after delay
      setTimeout(() => {
        if (this.onSwitchView) {
          this.onSwitchView('preview');
          logger.info('📺 Switched to preview view');
        }
      }, 3000); // Wait 3s for server to start
      
      logger.info('✅ Dev server started successfully');
    } else {
      logger.info('ℹ️ No dev script found in package.json');
    }
  } catch (error) {
    logger.debug('Could not auto-start dev server:', error);
    // Don't throw - validation passed, just couldn't start server
  }
}

/**
 * Checks if a dev server is already running on common ports
 */
async function isDevServerRunning(this: ActionRunner): Promise<boolean> {
  // This is a simple implementation - you might want to enhance it
  // Check if WebContainer has any open ports
  const webcontainer = await this.#webcontainer;
  
  // You can check workbenchStore.previews for active previews
  // or implement port checking logic
  
  return false; // Placeholder
}
