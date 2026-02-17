import { atom, type WritableAtom } from 'nanostores';
import type { ITerminal } from '~/types/terminal';
import { newRaxShellProcess, newShellProcess } from '~/utils/shell';
import { coloredText } from '~/utils/terminal';
import { createScopedLogger } from '~/utils/logger';
import { getRuntime, hasRuntime } from '~/lib/runtime/factory';
import type { RuntimeProcess } from '~/lib/runtime/adapter';

const logger = createScopedLogger('TerminalStore');

export class TerminalStore {
  #terminals: Array<{ terminal: ITerminal; process: RuntimeProcess }> = [];
  #raxTerminal = newRaxShellProcess();

  showTerminal: WritableAtom<boolean> = import.meta.hot?.data.showTerminal ?? atom(true);

  constructor() {
    if (import.meta.hot) {
      import.meta.hot.data.showTerminal = this.showTerminal;
    }

    logger.info('TerminalStore initialized');
  }

  get raxTerminal() {
    return this.#raxTerminal;
  }

  toggleTerminal(value?: boolean) {
    const newValue = value !== undefined ? value : !this.showTerminal.get();
    this.showTerminal.set(newValue);
    logger.debug(`Terminal toggled: ${newValue ? 'shown' : 'hidden'}`);
  }

  async attachRaxTerminal(terminal: ITerminal) {
    try {
      logger.debug('Attaching Rax terminal...');

      if (!hasRuntime()) {
        throw new Error('Runtime not available (SSR or initialization pending)');
      }

      const runtime = getRuntime();

      // Spawn terminal cleanly
      await this.#raxTerminal.init(runtime, terminal);
      logger.info('Rax terminal spawned successfully');

      // For native runtime, navigate to working directory
      if (runtime.type === 'native') {
        // Wait a bit for working directory to be set if it's empty
        let workingDir = runtime.workingDirectory;
        if (!workingDir || workingDir === '') {
          logger.warn('Working directory not set yet, waiting...');
          // Wait up to 2 seconds for working directory to be initialized
          for (let i = 0; i < 20; i++) {
            await new Promise(resolve => setTimeout(resolve, 100));
            workingDir = runtime.workingDirectory;
            if (workingDir && workingDir !== '') {
              logger.info('Working directory now available:', workingDir);
              break;
            }
          }
        }

        if (workingDir && workingDir !== '') {
          // Expand tilde if present
          let resolvedDir = workingDir;
          if (workingDir.startsWith('~')) {
            resolvedDir = workingDir.replace('~', process.env.HOME || '');
          }

          // Navigate to the directory
          if (resolvedDir && resolvedDir.startsWith('/')) {
            logger.info('Navigating terminal to:', resolvedDir);
            const cdCommand = `cd "${resolvedDir}"\n`;
            this.#raxTerminal.process?.input.write(cdCommand);
          }
        } else {
          logger.warn('Working directory not available after wait, terminal will stay in home directory');
        }
      }
    } catch (error: any) {
      logger.error('Failed to spawn rax shell:', error);
      terminal.write(coloredText.red('Failed to spawn rax shell\n\n') + error.message);
      return;
    }
  }

  async attachTerminal(terminal: ITerminal) {
    try {
      logger.debug('Attaching new terminal...');

      if (!hasRuntime()) {
        throw new Error('Runtime not available (SSR or initialization pending)');
      }

      const runtime = getRuntime();

      // Spawn terminal cleanly
      const shellProcess = await newShellProcess(runtime, terminal);
      this.#terminals.push({ terminal, process: shellProcess });
      logger.info(`Terminal spawned successfully (total: ${this.#terminals.length})`);

      // For native runtime, navigate to working directory if set
      if (runtime.type === 'native' && runtime.workingDirectory) {
        const workingDir = runtime.workingDirectory;

        // Expand tilde if present
        let resolvedDir = workingDir;
        if (workingDir.startsWith('~')) {
          resolvedDir = workingDir.replace('~', process.env.HOME || '');
        }

        // Navigate to the directory after a short delay to let terminal initialize
        if (resolvedDir && resolvedDir.startsWith('/')) {
          setTimeout(() => {
            logger.info('Navigating terminal to:', resolvedDir);
            const cdCommand = `cd "${resolvedDir}"\n`;
            const writer = shellProcess.input.getWriter();
            writer.write(cdCommand);
            writer.releaseLock();
          }, 500);
        }
      }
    } catch (error: any) {
      logger.error('Failed to spawn shell:', error);
      terminal.write(coloredText.red('Failed to spawn shell\n\n') + error.message);
      return;
    }
  }

  onTerminalResize(cols: number, rows: number) {
    // Validate dimensions
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
      logger.warn(`Invalid terminal dimensions: cols=${cols}, rows=${rows}. Skipping resize.`);
      return;
    }

    // Validate reasonable maximum dimensions to prevent issues
    if (cols > 500 || rows > 500) {
      logger.warn(`Unusually large terminal dimensions: cols=${cols}, rows=${rows}. Capping values.`);
      cols = Math.min(cols, 500);
      rows = Math.min(rows, 500);
    }

    try {
      // Resize Rax Terminal
      if (this.#raxTerminal.process && this.#raxTerminal.process.resize) {
        this.#raxTerminal.process.resize({ cols, rows });
      }

      // Resize all regular terminals
      for (const { process } of this.#terminals) {
        if (process.resize) {
          process.resize({ cols, rows });
        }
      }

      logger.debug(`Terminals resized to ${cols}x${rows}`);
    } catch (error) {
      logger.error('Terminal resize error:', error);
    }
  }

  async detachTerminal(terminal: ITerminal) {
    const terminalIndex = this.#terminals.findIndex((t) => t.terminal === terminal);

    if (terminalIndex !== -1) {
      const { process } = this.#terminals[terminalIndex];

      try {
        process.kill();
        logger.info(`Terminal process killed (index: ${terminalIndex})`);
      } catch (error) {
        logger.warn('Failed to kill terminal process:', error);
      }

      this.#terminals.splice(terminalIndex, 1);
      logger.info(`Terminal detached (remaining: ${this.#terminals.length})`);
    } else {
      logger.warn('Attempted to detach non-existent terminal');
    }
  }

  // Enhanced cleanup method for proper disposal
  async cleanup() {
    logger.info('Starting terminal store cleanup...');

    try {
      // Kill all regular terminal processes
      for (const { process } of this.#terminals) {
        try {
          process.kill();
        } catch (error) {
          logger.error('Error killing terminal process:', error);
        }
      }

      // Kill Rax terminal process
      if (this.#raxTerminal.process) {
        try {
          this.#raxTerminal.process.kill();
        } catch (error) {
          logger.error('Error killing Rax terminal process:', error);
        }
      }

      this.#terminals = [];
      logger.info('Terminal store cleanup completed');
    } catch (error) {
      logger.error('Error during terminal store cleanup:', error);
    }
  }

  // Get terminal count for debugging
  getTerminalCount() {
    return this.#terminals.length;
  }
}
