import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('CloudflarePagesService');

interface CloudflarePagesDeployment {
  id: string;
  url: string;
  environment: string;
  deployment_trigger: {
    metadata: {
      branch: string;
      commit_hash: string;
    };
  };
  stages: Array<{
    name: string;
    status: string;
  }>;
}

interface CloudflareAPIResponse<T = any> {
  success: boolean;
  errors: Array<{ code: number; message: string }>;
  messages: string[];
  result: T;
}

/**
 * CloudflarePagesService handles deployment to Cloudflare Pages
 * and registration of backend handlers in KV
 */
export class CloudflarePagesService {
  private accountId: string;
  private apiToken: string;
  private projectName: string;

  constructor(env: Env) {
    this.accountId = env.CLOUDFLARE_ACCOUNT_ID;
    this.apiToken = env.CLOUDFLARE_API_TOKEN;
    this.projectName = env.CLOUDFLARE_PAGES_PROJECT_NAME;

    if (!this.accountId || !this.apiToken || !this.projectName) {
      throw new Error('Cloudflare deployment not configured. Missing CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, or CLOUDFLARE_PAGES_PROJECT_NAME');
    }
  }

  /**
   * Deploy frontend static files by storing them in KV
   * Worker will serve these files based on subdomain
   */
  async deployFrontend(
    appId: string,
    files: Record<string, string>,
    branch: string = 'main'
  ): Promise<{ deploymentId: string; url: string }> {
    try {
      logger.info('Deploying frontend files to KV storage', { appId, fileCount: Object.keys(files).length });

      // Filter to only static build output files
      const staticFiles = this.filterStaticFiles(files);

      if (Object.keys(staticFiles).length === 0) {
        throw new Error('No static files found to deploy');
      }

      // Store files in BUILD_CACHE KV for Worker serving
      const deployment = await this.storeFilesInKV(appId, staticFiles, branch);

      logger.info('Frontend deployed successfully to KV', {
        appId,
        deploymentId: deployment.id,
        url: deployment.url,
        fileCount: Object.keys(staticFiles).length,
      });

      return {
        deploymentId: deployment.id,
        url: deployment.url,
      };
    } catch (error) {
      logger.error('Frontend deployment failed', { appId, error });
      throw error;
    }
  }

  /**
   * Filter files to only include static frontend assets
   * Typically from dist/, build/, .next/static/, etc.
   */
  private filterStaticFiles(files: Record<string, string>): Record<string, string> {
    const staticFiles: Record<string, string> = {};

    // Common build output directories
    const staticPaths = [
      'dist/',
      'build/',
      'out/',
      '.next/static/',
      '.next/server/pages/', // Next.js server pages
      'public/',
      'static/',
      'assets/',
      '_next/', // Next.js production build
    ];

    // Static file extensions
    const staticExtensions = new Set([
      'html', 'htm',
      'css', 'scss', 'sass',
      'js', 'mjs', 'cjs', 'jsx',
      'ts', 'tsx', // Include for source maps
      'json', 'xml',
      'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'avif',
      'woff', 'woff2', 'ttf', 'eot', 'otf',
      'mp4', 'webm', 'ogg', 'mp3', 'wav',
      'pdf', 'txt', 'md',
      'map', // Source maps
    ]);

    for (const [path, content] of Object.entries(files)) {
      // Include files in static directories
      const isInStaticDir = staticPaths.some(dir => path.startsWith(dir));

      // Check file extension
      const ext = path.split('.').pop()?.toLowerCase();
      const isStaticFile = ext && staticExtensions.has(ext);

      // Include root-level static files (index.html, etc.)
      const isRootStaticFile = !path.includes('/') && isStaticFile;

      if (isInStaticDir || isRootStaticFile) {
        staticFiles[path] = content;
      }
    }

    // If no static files found, check if this is a pre-built app and include everything
    if (Object.keys(staticFiles).length === 0) {
      logger.warn('No static files found in standard directories, including all files');
      return files;
    }

    logger.info(`Filtered to ${Object.keys(staticFiles).length} static files from ${Object.keys(files).length} total`);
    return staticFiles;
  }

  /**
   * Store static files in BUILD_CACHE KV for Worker-based serving
   *
   * Multi-tenant architecture:
   * - All user app files stored in BUILD_CACHE KV
   * - Files keyed as: files:{appId}:{filePath}
   * - Worker serves files based on subdomain mapping
   * - Cloudflare caches responses globally
   */
  private async storeFilesInKV(
    appId: string,
    files: Record<string, string>,
    branch: string
  ): Promise<CloudflarePagesDeployment> {
    try {
      logger.info('Storing static files in BUILD_CACHE KV', { appId, fileCount: Object.keys(files).length });

      const deploymentId = crypto.randomUUID();

      // Use Cloudflare KV API to store files
      const kvNamespaceId = 'a0cd0195e7774b29971c017a56676bcf'; // BUILD_CACHE from wrangler.toml

      // Store each file in KV with batching to respect rate limits
      console.log(`Uploading ${Object.keys(files).length} files to KV...`);

      const fileEntries = Object.entries(files);
      const uploadedFiles: string[] = [];
      const BATCH_SIZE = 10; // Upload 10 files at a time to respect rate limits
      const MAX_RETRIES = 3;

      // Upload in batches
      for (let i = 0; i < fileEntries.length; i += BATCH_SIZE) {
        const batch = fileEntries.slice(i, i + BATCH_SIZE);
        const batchPromises = batch.map(async ([path, content]) => {
          const key = `files:${appId}:${path}`;
          let lastError: Error | null = null;

          // Retry logic
          for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            try {
              const url = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/storage/kv/namespaces/${kvNamespaceId}/values/${encodeURIComponent(key)}`;

              // Detect content type
              const contentType = this.getMimeType(path);

              const response = await fetch(url, {
                method: 'PUT',
                headers: {
                  'Authorization': `Bearer ${this.apiToken}`,
                  'Content-Type': contentType,
                },
                body: content,
              });

              if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`HTTP ${response.status}: ${errorText}`);
              }

              return path;
            } catch (error) {
              lastError = error as Error;
              if (attempt < MAX_RETRIES) {
                // Exponential backoff
                await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt) * 1000));
                console.log(`Retry ${attempt}/${MAX_RETRIES} for ${path}`);
              }
            }
          }

          // All retries failed
          throw new Error(`Failed to upload ${path} after ${MAX_RETRIES} attempts: ${lastError?.message}`);
        });

        // Wait for batch to complete
        const batchResults = await Promise.all(batchPromises);
        uploadedFiles.push(...batchResults);

        // Progress feedback
        console.log(`Uploaded ${uploadedFiles.length}/${fileEntries.length} files...`);
      }

      // Store file manifest for quick listing
      const manifest = {
        appId,
        deploymentId,
        branch,
        files: uploadedFiles,
        createdAt: new Date().toISOString(),
      };

      const manifestKey = `manifest:${appId}`;
      const manifestUrl = `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/storage/kv/namespaces/${kvNamespaceId}/values/${encodeURIComponent(manifestKey)}`;

      const manifestResponse = await fetch(manifestUrl, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${this.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(manifest),
      });

      if (!manifestResponse.ok) {
        const errorText = await manifestResponse.text();
        logger.error('Failed to store manifest', { error: errorText });
      }

      logger.info('Static files stored in KV successfully', {
        deploymentId,
        appId,
        fileCount: uploadedFiles.length,
      });

      // Return deployment info
      return {
        id: deploymentId,
        url: `https://${appId}.worker.dev`,
        environment: 'production',
        deployment_trigger: {
          metadata: {
            branch,
            commit_hash: deploymentId.substring(0, 7),
          },
        },
        stages: [
          { name: 'build', status: 'success' },
          { name: 'deploy', status: 'success' },
        ],
      };
    } catch (error) {
      logger.error('Failed to store files in KV', { appId, error });
      throw error;
    }
  }

  /**
   * Register backend handler code in KV
   */
  async registerBackendHandler(appId: string, handlerCode: string, env: Env): Promise<void> {
    try {
      logger.info('Registering backend handler', { appId, codeLength: handlerCode.length });

      // Validate handler code
      if (!handlerCode || handlerCode.trim().length === 0) {
        throw new Error('Handler code cannot be empty');
      }

      // Store handler in KV with key: handler:{appId}
      await env.USER_APP_HANDLERS.put(`handler:${appId}`, handlerCode);

      logger.info('Backend handler registered successfully', { appId });
    } catch (error) {
      logger.error('Failed to register backend handler', { appId, error });
      throw error;
    }
  }

  /**
   * Set environment variables for an app in KV
   */
  async setEnvironmentVariables(
    appId: string,
    envVars: Record<string, string>,
    env: Env
  ): Promise<void> {
    try {
      logger.info('Setting environment variables', {
        appId,
        varCount: Object.keys(envVars).length,
      });

      // Store env vars as JSON in KV with key: env:{appId}
      const envVarsJson = JSON.stringify(envVars);
      await env.USER_APP_ENV_VARS.put(`env:${appId}`, envVarsJson);

      logger.info('Environment variables set successfully', { appId });
    } catch (error) {
      logger.error('Failed to set environment variables', { appId, error });
      throw error;
    }
  }

  /**
   * Register subdomain mapping in KV
   * Creates bidirectional mapping: subdomain->appId and appId->subdomain
   */
  async registerSubdomain(appId: string, subdomain: string, env: Env): Promise<void> {
    try {
      logger.info('Registering subdomain', { appId, subdomain });

      // Validate subdomain format
      if (!this.isValidSubdomain(subdomain)) {
        throw new Error(`Invalid subdomain format: ${subdomain}`);
      }

      // Check if subdomain is already taken
      const existingAppId = await env.USER_APP_REGISTRY.get(`subdomain:${subdomain}`);
      if (existingAppId && existingAppId !== appId) {
        throw new Error(`Subdomain ${subdomain} is already taken`);
      }

      // Register subdomain -> appId mapping
      await env.USER_APP_REGISTRY.put(`subdomain:${subdomain}`, appId);

      // Register appId -> subdomain mapping (with metadata)
      const metadata = {
        subdomain,
        registeredAt: new Date().toISOString(),
      };
      await env.USER_APP_REGISTRY.put(`app:${appId}`, JSON.stringify(metadata));

      logger.info('Subdomain registered successfully', { appId, subdomain });
    } catch (error) {
      logger.error('Failed to register subdomain', { appId, subdomain, error });
      throw error;
    }
  }

  /**
   * Get environment variables for an app
   */
  async getEnvironmentVariables(appId: string, env: Env): Promise<Record<string, string>> {
    try {
      const envVarsJson = await env.USER_APP_ENV_VARS.get(`env:${appId}`);
      return envVarsJson ? JSON.parse(envVarsJson) : {};
    } catch (error) {
      logger.error('Failed to get environment variables', { appId, error });
      return {};
    }
  }

  /**
   * Update a single environment variable
   */
  async updateEnvironmentVariable(
    appId: string,
    key: string,
    value: string,
    env: Env
  ): Promise<void> {
    try {
      // Get existing env vars
      const envVars = await this.getEnvironmentVariables(appId, env);

      // Update variable
      envVars[key] = value;

      // Save back to KV
      await this.setEnvironmentVariables(appId, envVars, env);

      logger.info('Environment variable updated', { appId, key });
    } catch (error) {
      logger.error('Failed to update environment variable', { appId, key, error });
      throw error;
    }
  }

  /**
   * Delete an environment variable
   */
  async deleteEnvironmentVariable(appId: string, key: string, env: Env): Promise<void> {
    try {
      // Get existing env vars
      const envVars = await this.getEnvironmentVariables(appId, env);

      // Delete variable
      delete envVars[key];

      // Save back to KV
      await this.setEnvironmentVariables(appId, envVars, env);

      logger.info('Environment variable deleted', { appId, key });
    } catch (error) {
      logger.error('Failed to delete environment variable', { appId, key, error });
      throw error;
    }
  }

  /**
   * Validate subdomain format
   * Must be lowercase alphanumeric with hyphens, 3-63 characters
   */
  private isValidSubdomain(subdomain: string): boolean {
    return /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/.test(subdomain);
  }

  /**
   * Get MIME type for file based on extension
   */
  private getMimeType(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase();
    const mimeTypes: Record<string, string> = {
      'html': 'text/html',
      'css': 'text/css',
      'js': 'application/javascript',
      'json': 'application/json',
      'png': 'image/png',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'gif': 'image/gif',
      'svg': 'image/svg+xml',
      'ico': 'image/x-icon',
      'woff': 'font/woff',
      'woff2': 'font/woff2',
      'ttf': 'font/ttf',
      'eot': 'application/vnd.ms-fontobject',
      'webp': 'image/webp',
      'mp4': 'video/mp4',
      'webm': 'video/webm',
    };

    return mimeTypes[ext || ''] || 'application/octet-stream';
  }
}
