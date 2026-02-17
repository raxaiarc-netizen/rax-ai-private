/**
 * Configurable Build Commands
 * Allows per-project custom install and start commands
 * Similar to Test-Rax's app configuration
 */

export interface BuildConfig {
  projectId: string;
  installCommand: string;
  startCommand: string;
  buildCommand?: string;
  testCommand?: string;
  packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun';
  env?: Record<string, string>;
  port?: number;
}

export const DEFAULT_BUILD_CONFIG: Omit<BuildConfig, 'projectId'> = {
  installCommand: 'pnpm install',
  startCommand: 'pnpm run dev',
  buildCommand: 'pnpm run build',
  testCommand: 'pnpm test',
  packageManager: 'pnpm',
  port: 5173,
};

/**
 * Detect package manager from lock files
 */
export function detectPackageManager(files: Map<string, string>): 'npm' | 'pnpm' | 'yarn' | 'bun' {
  if (files.has('pnpm-lock.yaml')) {
    return 'pnpm';
  }
  if (files.has('yarn.lock')) {
    return 'yarn';
  }
  if (files.has('bun.lockb')) {
    return 'bun';
  }
  return 'npm';
}

/**
 * Detect framework and suggest commands
 */
export function detectFramework(files: Map<string, string>): {
  framework: string;
  installCommand: string;
  startCommand: string;
  buildCommand: string;
} {
  const packageJson = files.get('package.json');
  if (!packageJson) {
    return {
      framework: 'unknown',
      ...DEFAULT_BUILD_CONFIG,
    };
  }
  
  try {
    const pkg = JSON.parse(packageJson);
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    
    // Detect framework
    if (deps.next) {
      return {
        framework: 'Next.js',
        installCommand: 'npm install',
        startCommand: 'npm run dev',
        buildCommand: 'npm run build',
      };
    }
    
    if (deps.remix || deps['@remix-run/react']) {
      return {
        framework: 'Remix',
        installCommand: 'npm install',
        startCommand: 'npm run dev',
        buildCommand: 'npm run build',
      };
    }
    
    if (deps.vite) {
      return {
        framework: 'Vite',
        installCommand: 'npm install',
        startCommand: 'npm run dev',
        buildCommand: 'npm run build',
      };
    }
    
    if (deps['react-scripts']) {
      return {
        framework: 'Create React App',
        installCommand: 'npm install',
        startCommand: 'npm start',
        buildCommand: 'npm run build',
      };
    }
    
    if (deps.astro) {
      return {
        framework: 'Astro',
        installCommand: 'npm install',
        startCommand: 'npm run dev',
        buildCommand: 'npm run build',
      };
    }
    
    if (deps.vue) {
      return {
        framework: 'Vue',
        installCommand: 'npm install',
        startCommand: 'npm run dev',
        buildCommand: 'npm run build',
      };
    }
    
    if (deps.svelte) {
      return {
        framework: 'Svelte',
        installCommand: 'npm install',
        startCommand: 'npm run dev',
        buildCommand: 'npm run build',
      };
    }
    
    if (deps.express || deps.fastify || deps.koa) {
      return {
        framework: 'Node.js Server',
        installCommand: 'npm install',
        startCommand: 'npm start',
        buildCommand: 'npm run build',
      };
    }
    
    return {
      framework: 'Generic',
      ...DEFAULT_BUILD_CONFIG,
    };
  } catch (error) {
    return {
      framework: 'unknown',
      ...DEFAULT_BUILD_CONFIG,
    };
  }
}

/**
 * Detect monorepo configuration
 */
export function detectMonorepo(files: Map<string, string>): {
  isMonorepo: boolean;
  tool?: 'turborepo' | 'nx' | 'lerna' | 'pnpm-workspace';
  workspaces?: string[];
} {
  // Check for pnpm-workspace.yaml
  if (files.has('pnpm-workspace.yaml')) {
    const content = files.get('pnpm-workspace.yaml');
    if (content) {
      try {
        // Simple YAML parsing for packages list
        const packagesMatch = content.match(/packages:\s*\n((?:\s*-\s*.+\n)+)/);
        if (packagesMatch) {
          const workspaces = packagesMatch[1]
            .split('\n')
            .map(line => line.trim().replace(/^-\s*/, ''))
            .filter(Boolean);
          
          return {
            isMonorepo: true,
            tool: 'pnpm-workspace',
            workspaces,
          };
        }
      } catch {}
    }
    return { isMonorepo: true, tool: 'pnpm-workspace' };
  }
  
  // Check for turbo.json
  if (files.has('turbo.json')) {
    return { isMonorepo: true, tool: 'turborepo' };
  }
  
  // Check for nx.json
  if (files.has('nx.json')) {
    return { isMonorepo: true, tool: 'nx' };
  }
  
  // Check for lerna.json
  if (files.has('lerna.json')) {
    return { isMonorepo: true, tool: 'lerna' };
  }
  
  // Check package.json for workspaces
  const packageJson = files.get('package.json');
  if (packageJson) {
    try {
      const pkg = JSON.parse(packageJson);
      if (pkg.workspaces) {
        return {
          isMonorepo: true,
          tool: 'pnpm-workspace',
          workspaces: Array.isArray(pkg.workspaces) ? pkg.workspaces : pkg.workspaces.packages,
        };
      }
    } catch {}
  }
  
  return { isMonorepo: false };
}

/**
 * Generate recommended build config
 */
export function generateBuildConfig(projectId: string, files: Map<string, string>): BuildConfig {
  const packageManager = detectPackageManager(files);
  const framework = detectFramework(files);
  const monorepo = detectMonorepo(files);
  
  let installCommand = framework.installCommand;
  let startCommand = framework.startCommand;
  let buildCommand = framework.buildCommand;
  
  // Adjust for detected package manager
  installCommand = installCommand.replace(/^npm/, packageManager);
  startCommand = startCommand.replace(/^npm/, packageManager);
  buildCommand = buildCommand.replace(/^npm/, packageManager);
  
  // Adjust for monorepo
  if (monorepo.isMonorepo) {
    if (monorepo.tool === 'turborepo') {
      startCommand = `${packageManager} turbo dev`;
      buildCommand = `${packageManager} turbo build`;
    } else if (monorepo.tool === 'nx') {
      startCommand = `${packageManager} nx serve`;
      buildCommand = `${packageManager} nx build`;
    }
  }
  
  return {
    projectId,
    installCommand,
    startCommand,
    buildCommand,
    testCommand: `${packageManager} test`,
    packageManager,
    port: 5173,
  };
}

/**
 * Validate build command
 */
export function validateBuildCommand(command: string): { valid: boolean; error?: string } {
  if (!command || command.trim().length === 0) {
    return { valid: false, error: 'Command cannot be empty' };
  }
  
  // Check for dangerous commands
  const dangerous = ['rm -rf', 'sudo', 'format', 'del /f'];
  for (const dangerousCommand of dangerous) {
    if (command.toLowerCase().includes(dangerousCommand)) {
      return { valid: false, error: `Dangerous command detected: ${dangerousCommand}` };
    }
  }
  
  return { valid: true };
}

/**
 * Parse command with environment variables
 */
export function parseCommand(command: string, env: Record<string, string> = {}): {
  executable: string;
  args: string[];
  env: Record<string, string>;
} {
  // Simple command parsing (not shell-aware)
  const parts = command.split(' ').filter(Boolean);
  const executable = parts[0];
  const args = parts.slice(1);
  
  // Merge environment variables
  const mergedEnv = {
    ...process.env,
    ...env,
  };
  
  return {
    executable,
    args,
    env: mergedEnv,
  };
}

/**
 * Get command for specific action
 */
export function getCommandForAction(
  config: BuildConfig,
  action: 'install' | 'start' | 'build' | 'test'
): string {
  switch (action) {
    case 'install':
      return config.installCommand;
    case 'start':
      return config.startCommand;
    case 'build':
      return config.buildCommand || DEFAULT_BUILD_CONFIG.buildCommand!;
    case 'test':
      return config.testCommand || DEFAULT_BUILD_CONFIG.testCommand!;
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

/**
 * Format build config for display
 */
export function formatBuildConfig(config: BuildConfig): string {
  const lines = [
    '📦 Build Configuration',
    '',
    `Package Manager: ${config.packageManager}`,
    `Install Command: ${config.installCommand}`,
    `Start Command: ${config.startCommand}`,
    `Build Command: ${config.buildCommand || 'Not configured'}`,
    `Test Command: ${config.testCommand || 'Not configured'}`,
    `Port: ${config.port || 'Auto'}`,
  ];
  
  if (config.env && Object.keys(config.env).length > 0) {
    lines.push('');
    lines.push('Environment Variables:');
    for (const [key, value] of Object.entries(config.env)) {
      lines.push(`  ${key}=${value}`);
    }
  }
  
  return lines.join('\n');
}
