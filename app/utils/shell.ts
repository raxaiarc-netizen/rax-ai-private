import type { ITerminal } from '~/types/terminal';
import type { RuntimeAdapter, RuntimeProcess } from '~/lib/runtime/adapter';
import { withResolvers } from './promises';
import { atom } from 'nanostores';
import { expoUrlAtom } from '~/lib/stores/qrCodeStore';

export async function newShellProcess(runtime: RuntimeAdapter, terminal: ITerminal): Promise<RuntimeProcess> {
  const args: string[] = [];

  // Determine shell based on runtime type
  const shellCommand = runtime.type === 'webcontainer' ? '/bin/jsh' : getSystemShell(runtime);
  const shellArgs = runtime.type === 'webcontainer' ? ['--osc', ...args] : [];

  // Spawn options with cwd for native runtime
  const spawnOptions: any = {
    terminal: {
      cols: terminal.cols ?? 80,
      rows: terminal.rows ?? 15,
    },
  };

  // Set cwd for native runtime - use working directory if available
  if (runtime.type === 'native') {
    spawnOptions.cwd = runtime.workingDirectory || process.env.HOME || '~';
  }

  // Spawn shell process
  const process = await runtime.terminal.spawn(shellCommand, shellArgs, spawnOptions);

  const input = process.input;
  const output = process.output;

  const shellReady = withResolvers<void>();

  let isInteractive = runtime.type === 'native'; // Native shells are immediately interactive

  // Connect output to terminal
  const reader = output.getReader();
  (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // For WebContainer, wait for interactive OSC code
        if (runtime.type === 'webcontainer' && !isInteractive) {
          const [, osc] = value.match(/\x1b\]654;([^\x07]+)\x07/) || [];
          if (osc === 'interactive') {
            isInteractive = true;
            shellReady.resolve();
          }
        }

        terminal.write(value);

        // Capture terminal output for debugging
        try {
          import('~/utils/debugLogger')
            .then(({ captureTerminalLog }) => {
              const cleanData = value.replace(/\x1b\[[0-9;]*[mG]/g, '').trim();
              if (cleanData) {
                captureTerminalLog(cleanData, 'output');
              }
            })
            .catch(() => {});
        } catch {}
      }
    } catch (error) {
      console.error('[Shell] Output stream error:', error);
    }
  })();

  // Native shells are ready immediately
  if (runtime.type === 'native') {
    shellReady.resolve();
  }

  // Connect terminal input to process
  terminal.onData((data) => {
    if (isInteractive) {
      input.write(data);

      // Capture terminal input for debugging
      try {
        import('~/utils/debugLogger')
          .then(({ captureTerminalLog }) => {
            const cleanData = data.replace(/\x1b\[[0-9;]*[A-Z]/g, '').trim();
            if (cleanData && cleanData !== '\r' && cleanData !== '\n') {
              captureTerminalLog(cleanData, 'input');
            }
          })
          .catch(() => {});
      } catch {}
    }
  });

  await shellReady.promise;

  return process;
}

/**
 * Get system shell command based on platform
 */
function getSystemShell(runtime: RuntimeAdapter): string {
  const platform = runtime.system.platform;

  if (platform === 'win32') {
    return 'powershell.exe';
  }

  // macOS/Linux: use bash or zsh
  return '/bin/bash';
}

export type ExecutionResult = { output: string; exitCode: number } | undefined;

export type TerminalOutputCallback = (output: string, event: 'output' | 'exit' | 'prompt') => void;

export class RaxShell {
  #initialized: (() => void) | undefined;
  #readyPromise: Promise<void>;
  #runtime: RuntimeAdapter | undefined;
  #terminal: ITerminal | undefined;
  #process: RuntimeProcess | undefined;
  executionState = atom<
    { sessionId: string; active: boolean; executionPrms?: Promise<any>; abort?: () => void } | undefined
  >();
  #outputStream: ReadableStreamDefaultReader<string> | undefined;
  #shellInputStream: WritableStreamDefaultWriter<string> | undefined;

  // Watcher support: Output buffer and callbacks
  #outputBuffer: string[] = [];
  #maxBufferSize: number = 200;
  #watcherCallbacks: TerminalOutputCallback[] = [];

  constructor() {
    this.#readyPromise = new Promise((resolve) => {
      this.#initialized = resolve;
    });
  }

  ready() {
    return this.#readyPromise;
  }

  async init(runtime: RuntimeAdapter, terminal: ITerminal) {
    this.#runtime = runtime;
    this.#terminal = terminal;

    // Spawn shell process
    const { process, commandStream, expoUrlStream } = await this.newRaxShellProcess(runtime, terminal);
    this.#process = process;
    this.#outputStream = commandStream.getReader();

    // Start background Expo URL watcher immediately
    this._watchExpoUrlInBackground(expoUrlStream);

    // Wait for shell to be ready
    if (runtime.type === 'webcontainer') {
      await this.waitTillOscCode('interactive');
    } else {
      // Native shells are immediately ready
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    this.#initialized?.();
  }

  async newRaxShellProcess(runtime: RuntimeAdapter, terminal: ITerminal) {
    const args: string[] = [];

    // Determine shell based on runtime type
    const shellCommand = runtime.type === 'webcontainer' ? '/bin/jsh' : getSystemShell(runtime);
    const shellArgs = runtime.type === 'webcontainer' ? ['--osc', ...args] : [];

    // For native runtime, use the working directory as cwd
    const spawnOptions: any = {
      terminal: {
        cols: terminal.cols ?? 80,
        rows: terminal.rows ?? 15,
      },
    };

    // Set cwd for native runtime to the working directory (only if initialized)
    if (runtime.type === 'native' && runtime.workingDirectory) {
      spawnOptions.cwd = runtime.workingDirectory;
    }

    const process = await runtime.terminal.spawn(shellCommand, shellArgs, spawnOptions);

    const input = process.input;
    this.#shellInputStream = input;

    // Tee the output so we can have three independent readers
    const [streamA, streamB] = process.output.tee();
    const [streamC, streamD] = streamB.tee();

    const shellReady = withResolvers<void>();
    let isInteractive = runtime.type === 'native'; // Native shells are immediately interactive

    streamA.pipeTo(
      new WritableStream({
        write(data) {
          // For WebContainer, wait for interactive OSC code
          if (runtime.type === 'webcontainer' && !isInteractive) {
            const [, osc] = data.match(/\x1b\]654;([^\x07]+)\x07/) || [];

            if (osc === 'interactive') {
              isInteractive = true;
              shellReady.resolve();
            }
          }

          terminal.write(data);
        },
      }),
    );

    terminal.onData((data) => {
      if (isInteractive) {
        input.write(data);
      }
    });

    // Native shells are ready immediately
    if (runtime.type === 'native') {
      shellReady.resolve();
    } else {
      await shellReady.promise;
    }

    // Return all streams for use in init
    return { process, terminalStream: streamA, commandStream: streamC, expoUrlStream: streamD };
  }

  // Dedicated background watcher for Expo URL
  private async _watchExpoUrlInBackground(stream: ReadableStream<string>) {
    const reader = stream.getReader();
    let buffer = '';
    const expoUrlRegex = /(exp:\/\/[^\s]+)/;
    const localhostUrlRegex = /(https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)[^\s]*)/;

    while (true) {
      const { value, done } = await reader.read();

      if (done) {
        break;
      }

      buffer += value || '';

      // Check for Expo URL
      const expoUrlMatch = buffer.match(expoUrlRegex);
      if (expoUrlMatch) {
        const cleanUrl = expoUrlMatch[1]
          .replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '')
          .replace(/[^\x20-\x7E]+$/g, '');
        expoUrlAtom.set(cleanUrl);
        buffer = buffer.slice(buffer.indexOf(expoUrlMatch[1]) + expoUrlMatch[1].length);
      }

      // Check for localhost URL and add to preview
      const localhostMatch = buffer.match(localhostUrlRegex);
      if (localhostMatch) {
        const url = localhostMatch[1];
        const port = parseInt(localhostMatch[2], 10);

        // Clean up ANSI codes
        const cleanUrl = url.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');

        console.log('[RaxShell] 🎯 Detected dev server:', cleanUrl, 'on port:', port);

        // Add port to native preview store
        import('~/lib/stores/workbench')
          .then(({ workbenchStore }) => {
            workbenchStore.addNativePreviewPort(port);
            console.log('[RaxShell] ✅ Added port', port, 'to preview!');
          })
          .catch((err) => console.error('[RaxShell] ❌ Failed to add port to preview:', err));

        buffer = buffer.slice(buffer.indexOf(localhostMatch[1]) + localhostMatch[1].length);
      }

      if (buffer.length > 2048) {
        buffer = buffer.slice(-2048);
      }
    }
  }

  get terminal() {
    return this.#terminal;
  }

  get process() {
    return this.#process;
  }

  async executeCommand(sessionId: string, command: string, abort?: () => void): Promise<ExecutionResult> {
    if (!this.process || !this.terminal) {
      return undefined;
    }

    const state = this.executionState.get();

    if (state?.active && state.abort) {
      state.abort();
    }

    /*
     * interrupt the current execution
     *  this.#shellInputStream?.write('\x03');
     */
    this.terminal.input('\x03');
    await this.waitTillOscCode('prompt');

    if (state && state.executionPrms) {
      await state.executionPrms;
    }

    //start a new execution
    this.terminal.input(command.trim() + '\n');

    //wait for the execution to finish
    const executionPromise = this.getCurrentExecutionResult();
    this.executionState.set({ sessionId, active: true, executionPrms: executionPromise, abort });

    const resp = await executionPromise;
    this.executionState.set({ sessionId, active: false });

    if (resp) {
      try {
        resp.output = cleanTerminalOutput(resp.output);
      } catch (error) {
        console.log('failed to format terminal output', error);
      }
    }

    return resp;
  }

  async getCurrentExecutionResult(): Promise<ExecutionResult> {
    const { output, exitCode } = await this.waitTillOscCode('exit');
    return { output, exitCode };
  }

  onQRCodeDetected?: (qrCode: string) => void;

  async waitTillOscCode(waitCode: string) {
    let fullOutput = '';
    let exitCode: number = 0;
    let buffer = '';

    if (!this.#outputStream) {
      return { output: fullOutput, exitCode };
    }

    // For native shells, OSC codes don't exist
    // This method is primarily for WebContainer JSH shell
    if (this.#runtime?.type === 'native') {
      console.warn('[RaxShell] OSC codes not supported on native shells');
      return { output: fullOutput, exitCode: 0 };
    }

    const tappedStream = this.#outputStream;

    // Regex for Expo URL
    const expoUrlRegex = /(exp:\/\/[^\s]+)/;

    while (true) {
      const { value, done } = await tappedStream.read();

      if (done) {
        break;
      }

      const text = value || '';
      fullOutput += text;
      buffer += text; // <-- Accumulate in buffer

      // Capture output to buffer for watcher
      this.#addToOutputBuffer(text);
      
      // Notify watcher callbacks of new output
      this.#notifyWatcherCallbacks(text, 'output');

      // Extract Expo URL from buffer and set store
      const expoUrlMatch = buffer.match(expoUrlRegex);

      if (expoUrlMatch) {
        // Remove any trailing ANSI escape codes or non-printable characters
        const cleanUrl = expoUrlMatch[1]
          .replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '')
          .replace(/[^\x20-\x7E]+$/g, '');
        expoUrlAtom.set(cleanUrl);

        // Remove everything up to and including the URL from the buffer to avoid duplicate matches
        buffer = buffer.slice(buffer.indexOf(expoUrlMatch[1]) + expoUrlMatch[1].length);
      }

      // Check if command completion signal with exit code
      const [, osc, , , code] = text.match(/\x1b\]654;([^\x07=]+)=?((-?\d+):(\d+))?\x07/) || [];

      if (osc === 'exit') {
        exitCode = parseInt(code, 10);
        // Notify watcher callbacks of command exit
        this.#notifyWatcherCallbacks(fullOutput, 'exit');
      }

      if (osc === 'prompt') {
        // Notify watcher callbacks of prompt ready
        this.#notifyWatcherCallbacks(fullOutput, 'prompt');
      }

      if (osc === waitCode) {
        break;
      }
    }

    return { output: fullOutput, exitCode };
  }

  // Watcher support methods
  
  /**
   * Add output to the rolling buffer
   */
  #addToOutputBuffer(output: string) {
    const lines = output.split('\n').filter(line => line.trim().length > 0);
    this.#outputBuffer.push(...lines);
    
    // Keep only the last maxBufferSize lines
    if (this.#outputBuffer.length > this.#maxBufferSize) {
      this.#outputBuffer = this.#outputBuffer.slice(-this.#maxBufferSize);
    }
  }
  
  /**
   * Notify all registered watcher callbacks
   */
  #notifyWatcherCallbacks(output: string, event: 'output' | 'exit' | 'prompt') {
    for (const callback of this.#watcherCallbacks) {
      try {
        callback(output, event);
      } catch (error) {
        console.error('Watcher callback error:', error);
      }
    }
  }
  
  /**
   * Get recent terminal output
   * @param lines Number of lines to retrieve (default: 50)
   * @returns Recent terminal output as string
   */
  getRecentOutput(lines: number = 50): string {
    const recentLines = this.#outputBuffer.slice(-lines);
    return recentLines.join('\n');
  }
  
  /**
   * Get all buffered terminal output
   */
  getAllBufferedOutput(): string {
    return this.#outputBuffer.join('\n');
  }
  
  /**
   * Get what's actually displayed in the XTerm terminal
   * This reads from the visual buffer, not the captured buffer
   * So it will show EVERYTHING the user sees, including background processes
   */
  getTerminalDisplay(maxLines: number = 500): string {
    if (!this.#terminal) {
      return '';
    }

    try {
      const buffer = this.#terminal.buffer.active;
      const lines: string[] = [];
      
      // Read from the terminal buffer (what's visually displayed)
      const startLine = Math.max(0, buffer.baseY + buffer.cursorY - maxLines);
      const endLine = buffer.baseY + buffer.cursorY;
      
      for (let i = startLine; i <= endLine; i++) {
        const line = buffer.getLine(i);
        if (line) {
          lines.push(line.translateToString(true).trimEnd());
        }
      }
      
      const rawOutput = lines.join('\n');
      
      // Clean ANSI codes and formatting for LLM consumption
      return cleanTerminalOutput(rawOutput);
    } catch (error) {
      console.error('Failed to read terminal display:', error);
      return this.getAllBufferedOutput(); // Fallback to old method
    }
  }
  
  /**
   * Register a callback to be notified of terminal events
   * Used by the terminal watcher
   */
  registerWatcherCallback(callback: TerminalOutputCallback): () => void {
    this.#watcherCallbacks.push(callback);
    
    // Return unregister function
    return () => {
      const index = this.#watcherCallbacks.indexOf(callback);
      if (index > -1) {
        this.#watcherCallbacks.splice(index, 1);
      }
    };
  }
  
  /**
   * Clear the output buffer
   * Useful when starting a new watching session
   */
  clearOutputBuffer() {
    this.#outputBuffer = [];
  }
  
  /**
   * Get the current buffer size
   */
  getBufferSize(): number {
    return this.#outputBuffer.length;
  }
  
  /**
   * Set the maximum buffer size
   */
  setMaxBufferSize(size: number) {
    this.#maxBufferSize = size;
    
    // Trim current buffer if needed
    if (this.#outputBuffer.length > this.#maxBufferSize) {
      this.#outputBuffer = this.#outputBuffer.slice(-this.#maxBufferSize);
    }
  }
}

/**
 * Cleans and formats terminal output while preserving structure and paths
 * Handles ANSI, OSC, and various terminal control sequences
 */
export function cleanTerminalOutput(input: string): string {
  // Step 1: Remove OSC sequences (including those with parameters)
  const removeOsc = input
    .replace(/\x1b\](\d+;[^\x07\x1b]*|\d+[^\x07\x1b]*)\x07/g, '')
    .replace(/\](\d+;[^\n]*|\d+[^\n]*)/g, '');

  // Step 2: Remove ANSI escape sequences and color codes more thoroughly
  const removeAnsi = removeOsc
    // Remove all escape sequences with parameters
    .replace(/\u001b\[[\?]?[0-9;]*[a-zA-Z]/g, '')
    .replace(/\x1b\[[\?]?[0-9;]*[a-zA-Z]/g, '')
    // Remove color codes
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replace(/\x1b\[[0-9;]*m/g, '')
    // Clean up any remaining escape characters
    .replace(/\u001b/g, '')
    .replace(/\x1b/g, '');

  // Step 3: Clean up carriage returns and newlines
  const cleanNewlines = removeAnsi
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n');

  // Step 4: Add newlines at key breakpoints while preserving paths
  const formatOutput = cleanNewlines
    // Preserve prompt line
    .replace(/^([~\/][^\n❯]+)❯/m, '$1\n❯')
    // Add newline before command output indicators
    .replace(/(?<!^|\n)>/g, '\n>')
    // Add newline before error keywords without breaking paths
    .replace(/(?<!^|\n|\w)(error|failed|warning|Error|Failed|Warning):/g, '\n$1:')
    // Add newline before 'at' in stack traces without breaking paths
    .replace(/(?<!^|\n|\/)(at\s+(?!async|sync))/g, '\nat ')
    // Ensure 'at async' stays on same line
    .replace(/\bat\s+async/g, 'at async')
    // Add newline before npm error indicators
    .replace(/(?<!^|\n)(npm ERR!)/g, '\n$1');

  // Step 5: Clean up whitespace while preserving intentional spacing
  const cleanSpaces = formatOutput
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');

  // Step 6: Final cleanup
  return cleanSpaces
    .replace(/\n{3,}/g, '\n\n') // Replace multiple newlines with double newlines
    .replace(/:\s+/g, ': ') // Normalize spacing after colons
    .replace(/\s{2,}/g, ' ') // Remove multiple spaces
    .replace(/^\s+|\s+$/g, '') // Trim start and end
    .replace(/\u0000/g, ''); // Remove null characters
}

export function newRaxShellProcess() {
  return new RaxShell();
}
