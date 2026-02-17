import { useState } from 'react';
import { toast } from 'react-toastify';
import type { WebContainer } from '@webcontainer/api';
import { workbenchStore } from '~/lib/stores/workbench';
import { webcontainer } from '~/lib/webcontainer';
import { path } from '~/utils/path';
import { chatId as chatIdAtom } from '~/lib/persistence';

interface CloudflareDeployResult {
  success: boolean;
  url: string;
  frontendUrl: string;
  subdomain: string;
  appId: string;
  deploymentId: string;
  message?: string;
}

/**
 * Hook for deploying to Cloudflare Workers + Pages
 */
export function useCloudfareDeploy() {
  const [isDeploying, setIsDeploying] = useState(false);

  const handleDeploy = async (): Promise<CloudflareDeployResult | false> => {
    try {
      setIsDeploying(true);
      toast.info('Preparing deployment...');

      const artifact = workbenchStore.firstArtifact;

      if (!artifact) {
        throw new Error('No active project found');
      }

      const container = await webcontainer;

      // 1. Run build command if it exists
      toast.info('Building project...');
      const buildSuccess = await runBuild(container);

      if (!buildSuccess) {
        throw new Error('Build failed. Please check the console for errors.');
      }

      // 2. Collect all project files (including build output)
      toast.info('Collecting project files...');
      const files = await collectFiles(container);

      if (Object.keys(files).length === 0) {
        throw new Error('No files found to deploy');
      }

      // 3. Extract backend handler if exists
      const backendHandler = extractBackendHandler(files);

      if (backendHandler) {
        toast.info('Backend handler detected');
      }

      // 4. Extract environment variables from .env files
      const envVars = extractEnvVars(files);

      if (Object.keys(envVars).length > 0) {
        toast.info(`Found ${Object.keys(envVars).length} environment variables`);
      }

      // 5. Send to deployment API
      toast.info('Deploying to Cloudflare...');

      // Get chat ID to use as project identifier
      const currentChatId = chatIdAtom.get();

      const deploymentPayload = {
        projectName: artifact.title || 'rax-project',
        projectId: currentChatId, // Use chat ID as project identifier for persistence
        files,
        backendHandler,
        envVars,
      };

      const response = await fetch('/api/cloudflare-deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deploymentPayload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('Deployment API error:', response.status, errorText);

        let error;
        try {
          error = JSON.parse(errorText);
        } catch {
          error = { message: errorText };
        }

        throw new Error(error.message || error.error || `Deployment failed (${response.status})`);
      }

      const result: CloudflareDeployResult = await response.json();

      toast.success(`Successfully deployed to ${result.url}`, {
        autoClose: 5000,
      });

      return result;
    } catch (error) {
      console.error('Cloudflare deployment error:', error);
      toast.error(error instanceof Error ? error.message : 'Deployment failed');
      return false;
    } finally {
      setIsDeploying(false);
    }
  };

  return {
    isDeploying,
    handleDeploy,
  };
}

/**
 * Run build command if package.json has a build script
 */
async function runBuild(container: WebContainer): Promise<boolean> {
  try {
    // Check if package.json has a build script
    const packageJsonContent = await container.fs.readFile('/package.json', 'utf-8');
    const packageJson = JSON.parse(packageJsonContent);

    if (!packageJson.scripts?.build) {
      console.log('No build script found, skipping build');
      return true;
    }

    // CRITICAL FIX: Inject safe Vite config before building to prevent variable scoping issues
    const configBackupPath = await injectSafeViteConfig(container);

    console.log('Running build command...');

    // Try original build first
    let buildSuccess = await attemptBuild(container, 'npm', ['run', 'build']);

    // Restore original config after build
    if (configBackupPath) {
      await restoreViteConfig(container, configBackupPath);
    }

    if (buildSuccess) {
      console.log('Build completed successfully');
      return true;
    }

    // If build failed, try to fix common TypeScript issues
    console.log('Build failed, attempting auto-fix for TypeScript issues...');
    toast.info('Auto-fixing TypeScript issues...');

    const fixed = await autoFixTypeScriptIssues(container);

    if (fixed) {
      // Retry build after fixes
      console.log('Retrying build after auto-fix...');
      toast.info('Retrying build...');
      buildSuccess = await attemptBuild(container, 'npm', ['run', 'build']);

      if (buildSuccess) {
        console.log('Build completed successfully after auto-fix');
        toast.success('Build fixed and completed');
        return true;
      }
    }

    // If still failing, try lenient build (remove TypeScript check)
    console.log('Trying lenient build without TypeScript strict checks...');
    toast.info('Using lenient build mode...');

    // Re-inject safe config before lenient build
    const lenientConfigBackupPath = await injectSafeViteConfig(container);

    const lenientSuccess = await tryLenientBuild(container, packageJson);

    // Restore config after lenient build
    if (lenientConfigBackupPath) {
      await restoreViteConfig(container, lenientConfigBackupPath);
    }

    if (lenientSuccess) {
      console.log('Build completed with lenient mode');
      toast.warning('Build completed (TypeScript checks skipped)');
      return true;
    }

    console.error('All build attempts failed');
    toast.error('Build failed after all attempts. Check console for details.');
    return false;
  } catch (error) {
    console.error('Build error:', error);
    toast.error('Build error: ' + (error instanceof Error ? error.message : 'Unknown error'));
    return false;
  }
}

/**
 * Attempt to run a build command with timeout
 */
async function attemptBuild(container: WebContainer, command: string, args: string[]): Promise<boolean> {
  try {
    const buildProcess = await container.spawn(command, args);

    let output = '';
    let errorOutput = '';

    // Capture stdout
    buildProcess.output.pipeTo(
      new WritableStream({
        write(data) {
          output += data;
          console.log(data);
        },
      })
    );

    // Set timeout for build (5 minutes max)
    const timeoutMs = 5 * 60 * 1000;
    const timeoutPromise = new Promise<number>((_, reject) => {
      setTimeout(() => reject(new Error('Build timeout after 5 minutes')), timeoutMs);
    });

    const exitCode = await Promise.race([buildProcess.exit, timeoutPromise]);

    if (exitCode !== 0) {
      console.error('Build failed with exit code:', exitCode);
      console.error('Build output:', output);

      // Extract meaningful error from output
      const errorLines = output.split('\n').filter(line =>
        line.includes('error') || line.includes('Error') || line.includes('ERROR')
      );

      if (errorLines.length > 0) {
        console.error('Build errors:', errorLines.slice(0, 5).join('\n'));
      }

      return false;
    }

    return true;
  } catch (error) {
    console.error('Build execution error:', error);
    if (error instanceof Error && error.message.includes('timeout')) {
      toast.error('Build timeout - operation took too long');
    }
    return false;
  }
}

/**
 * Auto-fix common TypeScript issues that prevent builds
 * Handles a wide range of common TypeScript errors
 */
async function autoFixTypeScriptIssues(container: WebContainer): Promise<boolean> {
  try {
    let fixedAny = false;

    // Find all .tsx and .ts files
    const files = await getAllSourceFiles(container, '/');

    for (const filePath of files) {
      try {
        const content = await container.fs.readFile(filePath, 'utf-8');
        let newContent = content;

        // Fix 1: Remove unused React imports in JSX files
        if (filePath.endsWith('.tsx') || filePath.endsWith('.jsx')) {
          const hasReactImport = /^import\s+React\s+from\s+['"]react['"];?\s*$/m.test(content);
          const usesReact = /\bReact\./g.test(content);

          if (hasReactImport && !usesReact) {
            newContent = newContent.replace(/^import\s+React\s+from\s+['"]react['"];?\s*\n?/m, '');
            console.log(`Fixed: Removed unused React import from ${filePath}`);
            fixedAny = true;
          }
        }

        // Fix 2: Prefix ALL unused function/arrow function parameters with underscore
        
        // Pattern 1: Spread parameters ({ ...props }) => or ({ ...rest }: Type) =>
        newContent = newContent.replace(
          /\(\{\s*\.\.\.(\w+)\s*\}\s*(?::\s*[^)]+)?\)\s*=>/g,
          (match, paramName) => {
            if (paramName.startsWith('_')) return match;
            console.log(`Fixed: Prefixed spread parameter '${paramName}' in ${filePath}`);
            fixedAny = true;
            return match.replace(`...${paramName}`, `..._${paramName}`);
          }
        );

        // Pattern 2: Single unused parameters in arrow functions (param) => or (param: Type) =>
        // Matches standalone parameters that aren't used in simple arrow function bodies
        newContent = newContent.replace(
          /\((\w+)(?::\s*[^)]+)?\)\s*=>\s*(?:null|undefined|<|{|\[)/g,
          (match, paramName) => {
            if (paramName.startsWith('_')) return match;
            console.log(`Fixed: Prefixed unused parameter '${paramName}' in ${filePath}`);
            fixedAny = true;
            return match.replace(`(${paramName}`, `(_${paramName}`);
          }
        );

        // Pattern 3: Catch clause parameters - catch (error) => catch (_error)
        newContent = newContent.replace(
          /catch\s*\((\w+)(?::\s*[^)]+)?\)\s*\{/g,
          (match, paramName, offset) => {
            if (paramName.startsWith('_')) return match;
            // Check if the error parameter is used in the catch block
            const catchBlockStart = offset + match.length;
            const restOfContent = newContent.substring(catchBlockStart);
            const catchBlockEnd = findMatchingBrace(restOfContent);
            const catchBody = restOfContent.substring(0, catchBlockEnd);
            
            const usageRegex = new RegExp(`\\b${paramName}\\b`, 'g');
            const usedInCatch = (catchBody.match(usageRegex) || []).length > 0;
            
            if (!usedInCatch) {
              console.log(`Fixed: Prefixed unused catch parameter '${paramName}' in ${filePath}`);
              fixedAny = true;
              return match.replace(`(${paramName}`, `(_${paramName}`);
            }
            return match;
          }
        );

        // Fix 3: Prefix unused const/let/var declarations
        // Pattern: const x = ... where x is never used
        const varDeclarationRegex = /\b(const|let|var)\s+(\w+)\s*=/g;
        const varDeclarations = [...content.matchAll(varDeclarationRegex)];
        
        for (const match of varDeclarations) {
          const [fullMatch, keyword, varName] = match;
          if (varName.startsWith('_')) continue;
          
          // Check if variable is used elsewhere
          const usageRegex = new RegExp(`\\b${varName}\\b`, 'g');
          const allMatches = newContent.match(usageRegex) || [];
          
          // If only appears once (in declaration), it's unused
          if (allMatches.length === 1) {
            newContent = newContent.replace(
              new RegExp(`\\b${keyword}\\s+${varName}\\b`, 'g'),
              `${keyword} _${varName}`
            );
            console.log(`Fixed: Prefixed unused variable '${varName}' in ${filePath}`);
            fixedAny = true;
          }
        }

        // Fix 4: Remove completely unused named imports
        const namedImportRegex = /^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?\s*$/gm;
        const namedImports = [...content.matchAll(namedImportRegex)];
        
        for (const match of namedImports) {
          const [fullMatch, importsList, packageName] = match;
          const importNames = importsList.split(',').map(n => n.trim()).filter(Boolean);
          
          const usedImports = importNames.filter(importName => {
            const cleanName = importName
              .replace(/^type\s+/, '')
              .split(/\s+as\s+/)[0]
              .trim();
            
            const usageRegex = new RegExp(`\\b${cleanName}\\b`, 'g');
            const allMatches = content.match(usageRegex) || [];
            return allMatches.length > 1;
          });
          
          if (usedImports.length === 0) {
            newContent = newContent.replace(fullMatch + '\n', '');
            console.log(`Fixed: Removed all unused imports from '${packageName}' in ${filePath}`);
            fixedAny = true;
          } else if (usedImports.length < importNames.length) {
            const newImportLine = `import { ${usedImports.join(', ')} } from '${packageName}';`;
            newContent = newContent.replace(fullMatch, newImportLine);
            console.log(`Fixed: Removed unused imports from '${packageName}' in ${filePath}`);
            fixedAny = true;
          }
        }

        // Fix 5: Remove unused default imports
        const defaultImportMatches = newContent.matchAll(/^import\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/gm);
        for (const match of defaultImportMatches) {
          const [fullMatch, importName] = match;
          const usageRegex = new RegExp(`\\b${importName}\\b`, 'g');
          const matches = newContent.match(usageRegex) || [];
          if (matches.length === 1) {
            newContent = newContent.replace(fullMatch + '\n', '');
            console.log(`Fixed: Removed unused default import '${importName}' from ${filePath}`);
            fixedAny = true;
          }
        }

        // Fix 6: Remove unused namespace imports (import * as Name)
        const namespaceImportRegex = /^import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/gm;
        const namespaceImports = [...newContent.matchAll(namespaceImportRegex)];
        for (const match of namespaceImports) {
          const [fullMatch, importName] = match;
          const usageRegex = new RegExp(`\\b${importName}\\b`, 'g');
          const matches = newContent.match(usageRegex) || [];
          if (matches.length === 1) {
            newContent = newContent.replace(fullMatch + '\n', '');
            console.log(`Fixed: Removed unused namespace import '${importName}' from ${filePath}`);
            fixedAny = true;
          }
        }

        // Fix 7: Comment out unused type declarations
        // Pattern: type UnusedType = ... or interface UnusedInterface { ... }
        const typeDeclarationRegex = /^(export\s+)?(type|interface)\s+(\w+)/gm;
        const typeDeclarations = [...content.matchAll(typeDeclarationRegex)];
        
        for (const match of typeDeclarations) {
          const typeName = match[3];
          const usageRegex = new RegExp(`\\b${typeName}\\b`, 'g');
          const allMatches = newContent.match(usageRegex) || [];
          
          // If type is only mentioned once (in its declaration), comment it out
          if (allMatches.length === 1 && !match[1]) { // Not exported
            const lineRegex = new RegExp(`^(${match[2]}\\s+${typeName}.*)$`, 'gm');
            newContent = newContent.replace(lineRegex, '// $1 // Commented out unused type');
            console.log(`Fixed: Commented out unused type '${typeName}' in ${filePath}`);
            fixedAny = true;
          }
        }

        // Fix 8: Prefix unused destructured variables
        // Pattern: const { unused, used } = obj; where unused isn't used
        const destructuringRegex = /const\s+\{\s*([^}]+)\s*\}\s*=/g;
        const destructurings = [...content.matchAll(destructuringRegex)];
        
        for (const match of destructurings) {
          const vars = match[1].split(',').map(v => v.trim().split(':')[0].trim());
          let replacedVars = vars.map(varName => {
            if (varName.startsWith('_')) return varName;
            
            const usageRegex = new RegExp(`\\b${varName}\\b`, 'g');
            const allMatches = newContent.match(usageRegex) || [];
            
            if (allMatches.length === 1) {
              console.log(`Fixed: Prefixed unused destructured variable '${varName}' in ${filePath}`);
              fixedAny = true;
              return `_${varName}`;
            }
            return varName;
          });
          
          if (replacedVars.some((v, i) => v !== vars[i])) {
            const newDestructuring = `const { ${replacedVars.join(', ')} } =`;
            newContent = newContent.replace(match[0], newDestructuring);
          }
        }

        // Write back if changed
        if (newContent !== content) {
          await container.fs.writeFile(filePath, newContent);
        }
      } catch (err) {
        // Skip files that can't be processed
        console.warn(`Could not process ${filePath}:`, err);
      }
    }

    if (fixedAny) {
      console.log('✅ TypeScript auto-fix completed - fixed multiple issue types');
    }

    return fixedAny;
  } catch (error) {
    console.error('Error auto-fixing TypeScript issues:', error);
    return false;
  }
}

/**
 * Inject safe Vite configuration to prevent variable scoping issues during build
 * This fixes ReferenceError issues caused by aggressive minification
 * Returns the backup path if a config was backed up, null otherwise
 */
async function injectSafeViteConfig(container: WebContainer): Promise<string | null> {
  try {
    console.log('🔧 Injecting safe Vite configuration...');

    // Safe Vite config that prevents variable scoping issues
    const safeViteConfig = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Auto-generated safe build config to prevent ReferenceError issues
export default defineConfig({
  plugins: [react()],
  build: {
    target: 'esnext',
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Prevent code splitting issues
        manualChunks: undefined,
      },
    },
    esbuild: {
      // CRITICAL: Keep function parameter names to prevent ReferenceError
      keepNames: true,
      // Prevent aggressive minification that breaks variable scope
      minifyIdentifiers: false,
      minifySyntax: true,
      minifyWhitespace: true,
      // Ensure proper JSX handling
      jsx: 'automatic',
    },
  },
  // Ensure proper resolution
  resolve: {
    extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json'],
  },
});
`;

    // Check if vite.config already exists
    let existingConfig: string | null = null;
    let configPath = '';

    // Try to find existing vite config
    for (const ext of ['ts', 'js', 'mjs']) {
      const tryPath = `/vite.config.${ext}`;
      try {
        existingConfig = await container.fs.readFile(tryPath, 'utf-8');
        configPath = tryPath;
        console.log(`Found existing config at ${tryPath}`);
        break;
      } catch {
        // Config doesn't exist with this extension
      }
    }

    let backupPath: string | null = null;

    if (existingConfig) {
      // Backup existing config
      backupPath = `${configPath}.backup`;
      await container.fs.writeFile(backupPath, existingConfig);
      console.log(`📦 Backed up existing config to ${backupPath}`);
    }

    // Write safe config (will be used for this build)
    const targetPath = configPath || '/vite.config.ts';
    await container.fs.writeFile(targetPath, safeViteConfig);
    console.log(`✅ Injected safe Vite config at ${targetPath}`);

    return backupPath;
  } catch (error) {
    console.warn('Could not inject Vite config:', error);
    // Don't fail the build if we can't inject config
    return null;
  }
}

/**
 * Restore original Vite config after build
 */
async function restoreViteConfig(container: WebContainer, backupPath: string): Promise<void> {
  try {
    console.log('🔄 Restoring original Vite config...');

    // Get the original config path
    const configPath = backupPath.replace('.backup', '');

    // Read backup
    const originalConfig = await container.fs.readFile(backupPath, 'utf-8');

    // Restore original
    await container.fs.writeFile(configPath, originalConfig);

    // Remove backup file
    await container.fs.rm(backupPath);

    console.log(`✅ Restored original config at ${configPath}`);
  } catch (error) {
    console.warn('Could not restore Vite config:', error);
    // Don't fail if we can't restore
  }
}

/**
 * Helper to find matching closing brace
 */
function findMatchingBrace(content: string): number {
  let depth = 1;
  for (let i = 0; i < content.length; i++) {
    if (content[i] === '{') depth++;
    if (content[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return content.length;
}

/**
 * Get all source files recursively
 */
async function getAllSourceFiles(container: WebContainer, dirPath: string): Promise<string[]> {
  const files: string[] = [];

  try {
    const entries = await container.fs.readdir(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      // Skip excluded directories
      if (entry.isDirectory()) {
        const shouldSkip = ['node_modules', '.git', 'dist', 'build', '.next'].includes(entry.name);
        if (!shouldSkip) {
          const subFiles = await getAllSourceFiles(container, fullPath);
          files.push(...subFiles);
        }
      } else if (entry.isFile()) {
        // Include TypeScript/JavaScript source files
        if (entry.name.match(/\.(tsx?|jsx?)$/)) {
          files.push(fullPath);
        }
      }
    }
  } catch (error) {
    // Skip directories that can't be read
  }

  return files;
}

/**
 * Try building with lenient TypeScript config (skip tsc check)
 */
async function tryLenientBuild(container: WebContainer, packageJson: any): Promise<boolean> {
  try {
    const originalBuild = packageJson.scripts.build;
    console.log('Attempting lenient build mode...');

    // Strategy 1: Remove TypeScript type checking from build command
    if (originalBuild.includes('tsc')) {
      console.log('Removing TypeScript check from build command...');
      
      // Handle various tsc command patterns
      let lenientBuild = originalBuild
        .replace(/tsc\s+-b\s*&&\s*/g, '') // Remove "tsc -b &&"
        .replace(/tsc\s+&&\s*/g, '')      // Remove "tsc &&"
        .replace(/tsc\s+-b\s*;?\s*/g, '') // Remove standalone "tsc -b"
        .replace(/tsc\s*;?\s*$/g, '');     // Remove standalone "tsc"

      // If nothing left, use vite build
      if (!lenientBuild.trim() || lenientBuild.trim() === '&&') {
        lenientBuild = 'vite build';
      }

      console.log(`Modified build command: "${originalBuild}" -> "${lenientBuild}"`);

      // Temporarily update package.json
      packageJson.scripts.build = lenientBuild;
      await container.fs.writeFile('/package.json', JSON.stringify(packageJson, null, 2));

      // Try build again
      const success = await attemptBuild(container, 'npm', ['run', 'build']);

      // Restore original build command
      packageJson.scripts.build = originalBuild;
      await container.fs.writeFile('/package.json', JSON.stringify(packageJson, null, 2));

      if (success) {
        console.log('✅ Lenient build succeeded!');
        return true;
      }
    }

    // Strategy 2: Try to relax TypeScript config if tsconfig exists
    const originalTsConfigs: Array<{ path: string; content: string }> = [];
    try {
      // Relax all TypeScript config files
      const tsConfigPaths = ['/tsconfig.json', '/tsconfig.app.json', '/tsconfig.build.json'];
      
      for (const tsConfigPath of tsConfigPaths) {
        try {
          const tsConfigContent = await container.fs.readFile(tsConfigPath, 'utf-8');
          originalTsConfigs.push({ path: tsConfigPath, content: tsConfigContent });
          
          const tsConfig = JSON.parse(tsConfigContent);
          
          // Relax compiler options
          if (!tsConfig.compilerOptions) {
            tsConfig.compilerOptions = {};
          }
          
          tsConfig.compilerOptions.noUnusedLocals = false;
          tsConfig.compilerOptions.noUnusedParameters = false;
          tsConfig.compilerOptions.strict = false;
          tsConfig.compilerOptions.noImplicitAny = false;
          tsConfig.compilerOptions.noUnusedLabels = false;
          tsConfig.compilerOptions.allowUnusedLabels = true;
          
          await container.fs.writeFile(tsConfigPath, JSON.stringify(tsConfig, null, 2));
          console.log(`Relaxed ${tsConfigPath}`);
        } catch {
          // File doesn't exist, skip
        }
      }
      
      if (originalTsConfigs.length > 0) {
        console.log('Relaxed TypeScript configs for lenient build');
        
        // Try build with relaxed config
        const success = await attemptBuild(container, 'npm', ['run', 'build']);
        
        // Restore all original tsconfigs
        for (const config of originalTsConfigs) {
          await container.fs.writeFile(config.path, config.content);
        }
        
        if (success) {
          console.log('✅ Build succeeded with relaxed TypeScript config!');
          return true;
        }
      }
    } catch (tsConfigError) {
      // Restore all originals if they exist
      for (const config of originalTsConfigs) {
        try {
          await container.fs.writeFile(config.path, config.content);
        } catch {
          // Ignore restore errors
        }
      }
      console.log('Could not modify tsconfig, continuing...');
    }

    // Strategy 3: Try direct vite build if all else fails
    console.log('Trying direct vite build...');
    const directBuildSuccess = await attemptBuild(container, 'npx', ['vite', 'build']);
    
    if (directBuildSuccess) {
      console.log('✅ Direct vite build succeeded!');
      return true;
    }

    console.log('All lenient build strategies failed');
    return false;
  } catch (error) {
    console.error('Error trying lenient build:', error);
    return false;
  }
}

/**
 * Collect all project files from WebContainer
 * Excludes: node_modules, .git, .cache, .next (except static), etc.
 * Includes: source files, build output, public assets
 */
async function collectFiles(container: WebContainer): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB per file limit
  const MAX_TOTAL_SIZE = 50 * 1024 * 1024; // 50MB total limit
  let totalSize = 0;
  let fileCount = 0;

  // Binary file extensions that need base64 encoding
  const binaryExtensions = new Set([
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'svg',
    'woff', 'woff2', 'ttf', 'eot', 'otf',
    'mp4', 'webm', 'mp3', 'wav',
    'pdf', 'zip', 'tar', 'gz',
  ]);

  async function readDir(dirPath: string, basePath: string = ''): Promise<void> {
    try {
      const entries = await container.fs.readdir(dirPath, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        const relativePath = basePath ? `${basePath}/${entry.name}` : entry.name;

        // Skip excluded directories
        if (entry.isDirectory()) {
          const shouldSkip = [
            'node_modules',
            '.git',
            '.cache',
            '.railway',
            '.vercel',
            '.netlify',
            'coverage',
            '.nyc_output',
            '.turbo',
            '.vscode',
            '.idea',
            '.rax',
            'test',
            'tests',
            '__tests__',
            '.playwright',
            '.husky',
          ].includes(entry.name);

          if (shouldSkip) {
            continue;
          }

          // Recursively read subdirectories
          await readDir(fullPath, relativePath);
        } else if (entry.isFile()) {
          // Skip excluded files
          const shouldSkipFile =
            entry.name.endsWith('.DS_Store') ||
            entry.name.endsWith('.log') ||
            entry.name.endsWith('.lock') ||
            entry.name.endsWith('.backup') ||
            entry.name === '.gitignore' ||
            entry.name === '.npmrc';

          if (shouldSkipFile) {
            continue;
          }

          // For .env files: include .env, .env.production, .env.local for deployment
          // Skip only .env.example and .env.development
          if (entry.name.startsWith('.env')) {
            const skipEnvFiles = ['.env.example', '.env.development', '.env.test'];
            if (skipEnvFiles.includes(entry.name)) {
              console.log(`Skipping ${entry.name} (example/dev file)`);
              continue;
            }
            console.log(`Including ${entry.name} for deployment`);
          }

          // Check file size first
          try {
            const stat = await container.fs.readFile(fullPath, 'utf-8');
            const fileSize = new Blob([stat]).size;

            if (fileSize > MAX_FILE_SIZE) {
              console.warn(`Skipping large file ${relativePath}: ${(fileSize / 1024 / 1024).toFixed(2)}MB`);
              continue;
            }

            if (totalSize + fileSize > MAX_TOTAL_SIZE) {
              console.warn(`Reached total size limit, skipping remaining files`);
              break;
            }

            totalSize += fileSize;
          } catch (error) {
            // If we can't stat, try to read anyway
          }

          // Read file content
          try {
            const content = await container.fs.readFile(fullPath, 'utf-8');
            files[relativePath] = content;
            fileCount++;

            // Progress feedback every 50 files
            if (fileCount % 50 === 0) {
              console.log(`Collected ${fileCount} files (${(totalSize / 1024 / 1024).toFixed(2)}MB)...`);
            }
          } catch (error) {
            // For binary files, try base64 encoding
            const ext = entry.name.split('.').pop()?.toLowerCase();
            if (ext && binaryExtensions.has(ext)) {
              try {
                const binaryContent = await container.fs.readFile(fullPath);
                // Convert Uint8Array to base64
                const base64 = btoa(String.fromCharCode(...new Uint8Array(binaryContent)));
                files[relativePath] = `data:application/octet-stream;base64,${base64}`;
                fileCount++;
              } catch (binaryError) {
                console.warn(`Could not read binary file ${relativePath}:`, binaryError);
              }
            } else {
              console.warn(`Could not read file ${relativePath}:`, error);
            }
          }
        }
      }
    } catch (error) {
      console.warn(`Could not read directory ${dirPath}:`, error);
    }
  }

  await readDir('/');

  console.log(`✅ Collected ${Object.keys(files).length} files (${(totalSize / 1024 / 1024).toFixed(2)}MB total)`);
  return files;
}

/**
 * Extract backend handler code from project files
 * Looks for common backend handler file patterns
 */
function extractBackendHandler(files: Record<string, string>): string | undefined {
  const handlerPaths = [
    'functions/[[path]].ts',
    'functions/[[path]].js',
    'api/handler.ts',
    'api/handler.js',
    'worker.ts',
    'worker.js',
    'src/worker.ts',
    'src/worker.js',
  ];

  for (const handlerPath of handlerPaths) {
    if (files[handlerPath]) {
      console.log(`Found backend handler at ${handlerPath}`);
      return files[handlerPath];
    }
  }

  // Check if there's an api/ directory with index file
  if (files['api/index.ts'] || files['api/index.js']) {
    console.log('Found backend handler at api/index');
    return files['api/index.ts'] || files['api/index.js'];
  }

  return undefined;
}

/**
 * Extract environment variables from .env files
 * Priority: .env.production > .env.local > .env
 */
function extractEnvVars(files: Record<string, string>): Record<string, string> {
  // Check for env files in order of priority
  const envFile = files['.env.production'] || files['.env.local'] || files['.env'];

  if (!envFile) {
    console.log('No .env files found for deployment');
    return {};
  }

  const envVars: Record<string, string> = {};
  const fileName = files['.env.production'] ? '.env.production' :
                   files['.env.local'] ? '.env.local' : '.env';

  console.log(`Reading environment variables from ${fileName}`);

  // Parse .env file format
  envFile.split('\n').forEach((line) => {
    // Skip comments and empty lines
    if (line.trim().startsWith('#') || !line.trim()) {
      return;
    }

    // Match KEY=VALUE format
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);

    if (match) {
      const key = match[1];
      let value = match[2];

      // Remove surrounding quotes if present
      if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }

      // Only include non-empty values
      if (value.trim()) {
        envVars[key] = value;
      }
    }
  });

  console.log(`✅ Extracted ${Object.keys(envVars).length} environment variables from ${fileName}`);

  // Log variable names (but not values for security)
  if (Object.keys(envVars).length > 0) {
    console.log('Environment variables:', Object.keys(envVars).join(', '));
  }

  return envVars;
}
