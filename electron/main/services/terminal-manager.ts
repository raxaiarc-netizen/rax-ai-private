import { ipcMain, BrowserWindow } from 'electron';
import { spawn, type ChildProcess } from 'child_process';
import { createRequire } from 'module';
import * as os from 'os';
import * as fs from 'fs';

// createRequire for loading native modules (node-pty) in ESM context
const require = createRequire(import.meta.url);

/**
 * Terminal Manager
 *
 * Manages native terminal processes using child_process with PTY emulation.
 * Falls back from node-pty (native) to child_process + `script` command (macOS/Linux)
 * for reliable shell spawning across all environments including packaged Electron apps.
 */

interface ManagedProcess {
  process: ChildProcess | any; // ChildProcess or node-pty IPty
  type: 'pty' | 'child_process';
}

export class TerminalManager {
  private processes = new Map<string, ManagedProcess>();
  private mainWindow: BrowserWindow;
  private usePty: boolean = false;
  private pty: any = null;

  constructor(mainWindow: BrowserWindow) {
    this.mainWindow = mainWindow;
    this.setupIpcHandlers();

    // Try to load node-pty (may fail if not compiled for this Electron version)
    try {
      this.pty = require('node-pty');
      this.usePty = true;
      console.log('[TerminalManager] node-pty loaded successfully');
    } catch (error) {
      console.warn('[TerminalManager] node-pty not available, will use child_process fallback:', (error as Error).message);
      this.usePty = false;
    }

    console.log('[TerminalManager] Initialized (mode:', this.usePty ? 'node-pty' : 'child_process', ')');
  }

  /**
   * Set up IPC handlers for terminal operations
   */
  private setupIpcHandlers() {
    ipcMain.handle('terminal:spawn', async (_event, command, args, options) => {
      return this.spawn(command, args, options);
    });

    ipcMain.handle('terminal:write', async (_event, id, data) => {
      this.write(id, data);
    });

    ipcMain.handle('terminal:resize', async (_event, id, cols, rows) => {
      this.resize(id, cols, rows);
    });

    ipcMain.handle('terminal:kill', async (_event, id) => {
      this.kill(id);
    });
  }

  /**
   * Spawn a new terminal process
   */
  spawn(command: string, args: string[] = [], options: any = {}) {
    const id = `terminal-${Date.now()}-${Math.random().toString(36).slice(2)}`;

    // Determine the working directory (expand ~ so it exists on disk)
    const rawCwd = options.cwd || os.homedir();
    const cwd = rawCwd.startsWith('~')
      ? rawCwd.replace(/^~(?=$|\/)/, os.homedir())
      : rawCwd;

    // Ensure the working directory exists
    try {
      if (!fs.existsSync(cwd)) {
        console.log('[TerminalManager] Creating working directory:', cwd);
        fs.mkdirSync(cwd, { recursive: true });
      }
    } catch (error) {
      console.error('[TerminalManager] Failed to create working directory:', error);
      throw new Error(`Cannot create working directory: ${cwd}`);
    }

    const env = {
      ...process.env,
      ...options.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      HOME: os.homedir(),
      USER: os.userInfo().username,
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin',
    };

    const cols = options.terminal?.cols || 80;
    const rows = options.terminal?.rows || 30;

    // Try node-pty first, then fall back to child_process
    if (this.usePty) {
      try {
        return this.spawnWithPty(id, command, args, cwd, env, cols, rows);
      } catch (error) {
        console.warn('[TerminalManager] node-pty spawn failed, falling back to child_process:', (error as Error).message);
        this.usePty = false;
      }
    }

    return this.spawnWithChildProcess(id, command, args, cwd, env, cols, rows);
  }

  /**
   * Spawn using node-pty (native PTY - best experience)
   */
  private spawnWithPty(id: string, command: string, args: string[], cwd: string, env: any, cols: number, rows: number) {
    const { shell, shellArgs } = this.getSystemShell();

    console.log('[TerminalManager] Spawning with node-pty:', { id, shell, cwd });

    const ptyProcess = this.pty.spawn(shell, shellArgs, {
      name: 'xterm-256color',
      cols,
      rows,
      cwd,
      env,
    });

    this.processes.set(id, { process: ptyProcess, type: 'pty' });

    ptyProcess.onData((data: string) => {
      this.mainWindow.webContents.send(`terminal:${id}:data`, data);
    });

    ptyProcess.onExit(({ exitCode, signal }: { exitCode: number; signal: number }) => {
      console.log('[TerminalManager] PTY exited:', { id, exitCode, signal });
      this.mainWindow.webContents.send(`terminal:${id}:exit`, exitCode);
      this.processes.delete(id);
    });

    // If command is provided, execute it immediately
    if (command && command !== shell) {
      const commandLine = [command, ...args].join(' ');
      ptyProcess.write(`${commandLine}\r`);
    }

    return { id, pid: ptyProcess.pid };
  }

  /**
   * Spawn using child_process + `script` command for PTY emulation.
   * The `script` command creates a real pseudo-terminal, so the shell
   * thinks it's interactive (colors, line editing, ctrl+c all work).
   */
  private spawnWithChildProcess(id: string, command: string, args: string[], cwd: string, env: any, cols: number, rows: number) {
    const shell = this.findValidShell();
    const platform = process.platform;

    console.log('[TerminalManager] Spawning with child_process + script:', { id, shell, cwd, platform });

    let proc: ChildProcess;

    if (platform === 'darwin') {
      // macOS: script -q /dev/null <shell>
      // -q = quiet, /dev/null = discard transcript, shell = command to run
      proc = spawn('script', ['-q', '/dev/null', shell], {
        cwd,
        env: {
          ...env,
          COLUMNS: String(cols),
          LINES: String(rows),
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } else if (platform === 'linux') {
      // Linux: script -qc <shell> /dev/null
      proc = spawn('script', ['-qc', shell, '/dev/null'], {
        cwd,
        env: {
          ...env,
          COLUMNS: String(cols),
          LINES: String(rows),
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } else {
      // Windows or unknown: direct spawn (no PTY emulation)
      proc = spawn(shell, [], {
        cwd,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
      });
    }

    this.processes.set(id, { process: proc, type: 'child_process' });

    // Stream stdout to renderer
    proc.stdout?.on('data', (data: Buffer) => {
      this.mainWindow.webContents.send(`terminal:${id}:data`, data.toString());
    });

    // Stream stderr to renderer
    proc.stderr?.on('data', (data: Buffer) => {
      this.mainWindow.webContents.send(`terminal:${id}:data`, data.toString());
    });

    // Handle process exit
    proc.on('exit', (code, signal) => {
      console.log('[TerminalManager] child_process exited:', { id, code, signal });
      this.mainWindow.webContents.send(`terminal:${id}:exit`, code ?? 0);
      this.processes.delete(id);
    });

    proc.on('error', (error) => {
      console.error('[TerminalManager] child_process error:', error);
      this.mainWindow.webContents.send(`terminal:${id}:data`, `\x1b[31mTerminal error: ${error.message}\x1b[0m\r\n`);
      this.mainWindow.webContents.send(`terminal:${id}:exit`, 1);
      this.processes.delete(id);
    });

    // If command is provided, execute it immediately
    if (command && command !== shell) {
      const commandLine = [command, ...args].join(' ');
      proc.stdin?.write(`${commandLine}\n`);
    }

    return { id, pid: proc.pid ?? 0 };
  }

  /**
   * Write data to terminal
   */
  write(id: string, data: string) {
    const managed = this.processes.get(id);
    if (!managed) {
      console.warn('[TerminalManager] Cannot write to non-existent terminal:', id);
      return;
    }

    if (managed.type === 'pty') {
      managed.process.write(data);
    } else {
      managed.process.stdin?.write(data);
    }
  }

  /**
   * Resize terminal
   */
  resize(id: string, cols: number, rows: number) {
    const managed = this.processes.get(id);
    if (!managed) {
      return;
    }

    if (managed.type === 'pty') {
      try {
        managed.process.resize(cols, rows);
      } catch (error) {
        console.error('[TerminalManager] PTY resize error:', error);
      }
    }
    // child_process: resize not supported (no PTY control), silently ignore
  }

  /**
   * Kill terminal process
   */
  kill(id: string) {
    const managed = this.processes.get(id);
    if (!managed) {
      console.warn('[TerminalManager] Cannot kill non-existent terminal:', id);
      return;
    }

    try {
      if (managed.type === 'pty') {
        managed.process.kill();
      } else {
        managed.process.kill('SIGTERM');
        // Force kill after 2 seconds if still running
        setTimeout(() => {
          try {
            managed.process.kill('SIGKILL');
          } catch {
            // Already dead
          }
        }, 2000);
      }
      this.processes.delete(id);
      console.log('[TerminalManager] Terminal killed:', id);
    } catch (error) {
      console.error('[TerminalManager] Kill error:', error);
    }
  }

  /**
   * Find a valid shell binary on the system
   */
  private findValidShell(): string {
    const platform = process.platform;

    if (platform === 'win32') {
      const pwsh7 = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
      if (fs.existsSync(pwsh7)) return pwsh7;
      return 'powershell.exe';
    }

    // macOS/Linux: check common shells
    const envShell = process.env.SHELL;
    const candidates = platform === 'darwin'
      ? ['/bin/zsh', '/bin/bash', '/bin/sh']
      : ['/bin/bash', '/bin/sh'];

    if (envShell && fs.existsSync(envShell)) {
      return envShell;
    }

    for (const shell of candidates) {
      if (fs.existsSync(shell)) {
        return shell;
      }
    }

    return '/bin/sh'; // Ultimate fallback
  }

  /**
   * Get system shell configuration (for node-pty)
   */
  private getSystemShell(): { shell: string; shellArgs: string[] } {
    const platform = process.platform;

    if (platform === 'win32') {
      const pwsh7 = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
      if (fs.existsSync(pwsh7)) {
        return { shell: pwsh7, shellArgs: ['-NoLogo'] };
      }
      return { shell: 'powershell.exe', shellArgs: ['-NoLogo'] };
    }

    const shell = this.findValidShell();
    return { shell, shellArgs: [] };
  }

  /**
   * Cleanup all terminals
   */
  cleanup() {
    console.log('[TerminalManager] Cleaning up terminals...');

    for (const [id, managed] of this.processes) {
      try {
        if (managed.type === 'pty') {
          managed.process.kill();
        } else {
          managed.process.kill('SIGTERM');
        }
      } catch (error) {
        console.error(`[TerminalManager] Failed to kill process ${id}:`, error);
      }
    }

    this.processes.clear();
    console.log('[TerminalManager] Cleanup complete');
  }

  /**
   * Get active terminal count
   */
  getActiveCount(): number {
    return this.processes.size;
  }

  /**
   * Update window reference (for when window is recreated)
   */
  updateWindow(newWindow: BrowserWindow) {
    this.mainWindow = newWindow;
    console.log('[TerminalManager] Window reference updated');
  }
}
