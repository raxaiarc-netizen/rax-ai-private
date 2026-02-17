import type { Template, TemplateMetadata, TemplateEnvVar, TemplateCategory, FilterOptions } from '~/types/template';
import { TEMPLATES_CONFIG, TEMPLATE_CATEGORIES } from '~/utils/constants';

interface CacheEntry {
  data: any;
  timestamp: number;
}

export class TemplateService {
  private cache: Map<string, CacheEntry> = new Map();

  /**
   * Fetch all public repositories from a GitHub organization or user
   */
  async fetchOrgTemplates(org: string, githubToken?: string): Promise<Template[]> {
    const cacheKey = `org:${org}`;
    const cached = this.getFromCache(cacheKey);

    if (cached) {
      console.log('[TemplateService] Returning cached templates:', cached.length);
      return cached;
    }

    try {
      const baseUrl = 'https://api.github.com';

      // Try organization endpoint first
      console.log('[TemplateService] Fetching from org:', org);
      let response = await fetch(`${baseUrl}/orgs/${org}/repos?per_page=100&type=public`, {
        headers: {
          Accept: 'application/vnd.github.v3+json',
          'User-Agent': 'rax.ai-app',
          ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
        },
      });

      // If org endpoint fails with 404, try user endpoint
      if (response.status === 404) {
        console.log('[TemplateService] Org not found, trying user endpoint:', org);
        response = await fetch(`${baseUrl}/users/${org}/repos?per_page=100&type=public`, {
          headers: {
            Accept: 'application/vnd.github.v3+json',
            'User-Agent': 'rax.ai-app',
            ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
          },
        });
      }

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[TemplateService] GitHub API error: ${response.status} ${response.statusText}`, errorText);

        if (response.status === 403) {
          throw new Error(`GitHub API rate limit exceeded. Status: ${response.status}. Add GITHUB_TOKEN to your environment variables.`);
        }

        throw new Error(`Failed to fetch repositories: ${response.status} ${response.statusText}`);
      }

      const repos = (await response.json()) as any[];
      console.log('[TemplateService] Found repositories:', repos.length);

      // Filter out archived repos and fetch metadata for each
      const templates = await Promise.all(
        repos
          .filter((repo) => !repo.archived)
          .map(async (repo) => {
            console.log('[TemplateService] Processing repo:', repo.name);
            const metadata = await this.fetchTemplateMetadata(repo.full_name, githubToken);

            return {
              name: repo.name,
              label: metadata?.label || this.formatRepoName(repo.name),
              description: metadata?.description || repo.description || 'No description available',
              githubRepo: repo.full_name,
              tags: metadata?.tags || [],
              icon: metadata?.icon || 'i-ph:file-code',
              category: metadata?.category || 'fullstack',
              metadata,
            } as Template;
          })
      );

      console.log('[TemplateService] Successfully processed templates:', templates.length);
      this.setCache(cacheKey, templates);
      return templates;
    } catch (error) {
      console.error('[TemplateService] Error fetching org templates:', error);
      throw error;
    }
  }

  /**
   * Fetch metadata.json for a specific template repository
   * OPTIMIZED: Uses raw.githubusercontent.com directly instead of API,
   * and tries common branch names to avoid an extra API call per repo.
   */
  async fetchTemplateMetadata(repo: string, githubToken?: string): Promise<TemplateMetadata | null> {
    const cacheKey = `metadata:${repo}`;
    const cached = this.getFromCache(cacheKey);

    if (cached) {
      return cached;
    }

    try {
      const metadataPath = TEMPLATES_CONFIG.METADATA_FILE_PATH;
      const branches = ['main', 'master'];

      // Try to fetch metadata directly from raw.githubusercontent.com
      // This avoids an extra API call to get the default branch
      let metadataContent: string | null = null;
      let usedBranch = 'main';

      for (const branch of branches) {
        try {
          const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${metadataPath}`;
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 5000);

          const response = await fetch(rawUrl, {
            signal: controller.signal,
            headers: githubToken ? { Authorization: `Bearer ${githubToken}` } : {},
          });
          clearTimeout(timeoutId);

          if (response.ok) {
            metadataContent = await response.text();
            usedBranch = branch;
            break;
          }
        } catch {
          // Try next branch
        }
      }

      if (metadataContent) {
        const metadata = JSON.parse(metadataContent) as TemplateMetadata;

        // If preview_image is a relative path, convert to full GitHub URL
        if (metadata.preview_image && !metadata.preview_image.startsWith('http')) {
          metadata.preview_image = `https://raw.githubusercontent.com/${repo}/${usedBranch}/${metadata.preview_image}`;
        }

        // If metadata exists but doesn't have env_vars, try to auto-parse
        if (!metadata.env_vars || metadata.env_vars.length === 0) {
          metadata.env_vars = await this.parseEnvVarsFromExample(repo, usedBranch, githubToken);
        }

        this.setCache(cacheKey, metadata);
        return metadata;
      }

      // No metadata file found — try to auto-parse env vars
      const envVars = await this.parseEnvVarsFromExample(repo, usedBranch, githubToken);

      if (envVars.length > 0) {
        const autoMetadata: TemplateMetadata = {
          name: repo.split('/')[1],
          label: this.formatRepoName(repo.split('/')[1]),
          description: 'No description available',
          category: 'fullstack',
          tags: [],
          env_vars: envVars,
        };

        this.setCache(cacheKey, autoMetadata);
        return autoMetadata;
      }

      return null;
    } catch (error) {
      console.error(`Error fetching metadata for ${repo}:`, error);
      return null;
    }
  }

  /**
   * Auto-parse environment variables from .env.example file
   */
  async parseEnvVarsFromExample(
    repo: string,
    branch: string = 'main',
    githubToken?: string
  ): Promise<TemplateEnvVar[]> {
    try {
      const baseUrl = 'https://api.github.com';
      const envFilePath = TEMPLATES_CONFIG.AUTO_PARSE_ENV_FILE;

      const response = await fetch(
        `${baseUrl}/repos/${repo}/contents/${envFilePath}?ref=${branch}`,
        {
          headers: {
            Accept: 'application/vnd.github.v3+json',
            'User-Agent': 'rax.ai-app',
            ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
          },
        }
      );

      if (!response.ok) {
        return [];
      }

      const data = (await response.json()) as any;
      const content = atob(data.content.replace(/\s/g, ''));

      return this.parseEnvContent(content);
    } catch (error) {
      console.error(`Error parsing .env.example for ${repo}:`, error);
      return [];
    }
  }

  /**
   * Parse .env file content and extract variable definitions
   */
  private parseEnvContent(content: string): TemplateEnvVar[] {
    const lines = content.split('\n');
    const envVars: TemplateEnvVar[] = [];
    let currentComment = '';

    for (const line of lines) {
      const trimmed = line.trim();

      // Capture comments as descriptions
      if (trimmed.startsWith('#')) {
        currentComment = trimmed.substring(1).trim();
        continue;
      }

      // Parse KEY=VALUE lines
      const match = trimmed.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (match) {
        const [, key, value] = match;

        // Determine if it's required (usually if no default value or empty)
        const hasDefaultValue = value && value !== '""' && value !== "''";

        // Determine type based on key name
        let type: 'text' | 'password' | 'url' = 'text';
        const lowerKey = key.toLowerCase();
        if (lowerKey.includes('secret') || lowerKey.includes('key') || lowerKey.includes('password') || lowerKey.includes('token')) {
          type = 'password';
        } else if (lowerKey.includes('url') || lowerKey.includes('endpoint')) {
          type = 'url';
        }

        envVars.push({
          key,
          label: this.formatEnvKeyToLabel(key),
          description: currentComment || undefined,
          required: !hasDefaultValue,
          defaultValue: hasDefaultValue ? value.replace(/^["']|["']$/g, '') : undefined,
          placeholder: value || undefined,
          type,
        });

        currentComment = '';
      }
    }

    return envVars;
  }

  /**
   * Merge auto-parsed env vars with manual overrides from metadata
   */
  mergeEnvVars(autoParsed: TemplateEnvVar[], manual?: TemplateEnvVar[]): TemplateEnvVar[] {
    if (!manual || manual.length === 0) {
      return autoParsed;
    }

    const merged = [...autoParsed];
    const manualKeys = new Set(manual.map((v) => v.key));

    // Replace auto-parsed with manual if exists
    for (const manualVar of manual) {
      const index = merged.findIndex((v) => v.key === manualVar.key);
      if (index >= 0) {
        merged[index] = { ...merged[index], ...manualVar };
      } else {
        merged.push(manualVar);
      }
    }

    return merged;
  }

  /**
   * Get all available categories
   */
  getCategories(): TemplateCategory[] {
    return TEMPLATE_CATEGORIES;
  }

  /**
   * Filter templates by category, tags, and search query
   */
  filterTemplates(templates: Template[], filters: FilterOptions): Template[] {
    let filtered = [...templates];

    // Filter by category
    if (filters.category && filters.category !== 'all') {
      filtered = filtered.filter((t) => t.category === filters.category);
    }

    // Filter by search query
    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.name.toLowerCase().includes(searchLower) ||
          t.label.toLowerCase().includes(searchLower) ||
          t.description.toLowerCase().includes(searchLower) ||
          t.tags?.some((tag) => tag.toLowerCase().includes(searchLower)) ||
          t.metadata?.tech_stack?.some((tech) => tech.toLowerCase().includes(searchLower))
      );
    }

    // Filter by tags
    if (filters.tags && filters.tags.length > 0) {
      filtered = filtered.filter((t) =>
        filters.tags!.some((filterTag) => t.tags?.includes(filterTag))
      );
    }

    return filtered;
  }

  /**
   * Cache helpers
   */
  private getFromCache(key: string): any | null {
    const entry = this.cache.get(key);
    if (!entry) {
      return null;
    }

    const now = Date.now();
    if (now - entry.timestamp > TEMPLATES_CONFIG.CACHE_TTL_MS) {
      this.cache.delete(key);
      return null;
    }

    return entry.data;
  }

  private setCache(key: string, data: any): void {
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
    });
  }

  /**
   * Utility: Format repo name to readable label
   */
  private formatRepoName(name: string): string {
    return name
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  /**
   * Utility: Format env key to readable label
   */
  private formatEnvKeyToLabel(key: string): string {
    return key
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  }
}

// Singleton instance
let templateServiceInstance: TemplateService | null = null;

export function getTemplateService(): TemplateService {
  if (!templateServiceInstance) {
    templateServiceInstance = new TemplateService();
  }
  return templateServiceInstance;
}
