import { LLMManager } from '~/lib/modules/llm/manager';
import type { Template, TemplateCategory } from '~/types/template';

export const WORK_DIR_NAME = 'project';
export const WORK_DIR = `/home/${WORK_DIR_NAME}`;
export const MODIFICATIONS_TAG_NAME = 'rax_file_modifications';
export const MODEL_REGEX = /^\[Model: (.*?)\]\n\n/;
export const PROVIDER_REGEX = /\[Provider: (.*?)\]\n\n/;
export const DEFAULT_MODEL = 'claude-sonnet-4-5';
export const PROMPT_COOKIE_KEY = 'cachedPrompt';
export const TOOL_EXECUTION_APPROVAL = {
  APPROVE: 'Yes, approved.',
  REJECT: 'No, rejected.',
} as const;
export const TOOL_NO_EXECUTE_FUNCTION = 'Error: No execute function found on tool';
export const TOOL_EXECUTION_DENIED = 'Error: User denied access to tool execution';
export const TOOL_EXECUTION_ERROR = 'Error: An error occured while calling tool';

const llmManager = LLMManager.getInstance(import.meta.env);

export const PROVIDER_LIST = llmManager.getAllProviders();
export const DEFAULT_PROVIDER = llmManager.getDefaultProvider();

export const providerBaseUrlEnvKeys: Record<string, { baseUrlKey?: string; apiTokenKey?: string }> = {};
PROVIDER_LIST.forEach((provider) => {
  providerBaseUrlEnvKeys[provider.name] = {
    baseUrlKey: provider.config.baseUrlKey,
    apiTokenKey: provider.config.apiTokenKey,
  };
});

// ============================================================================
// LOCAL TEMPLATES CONFIGURATION
// ============================================================================
// Set USE_LOCAL_TEMPLATES = true to load templates from the /templates folder
// instead of fetching from GitHub. This is useful for:
// - Faster development (no network requests)
// - Custom templates without GitHub
// - Offline development
// - Quick template iteration
//
// See TEMPLATES_GUIDE.md for detailed setup instructions
// ============================================================================
export const USE_LOCAL_TEMPLATES = false;  // Set to true to enable local templates
export const LOCAL_TEMPLATES_PATH = '/templates';

// Templates Configuration
export const TEMPLATES_CONFIG = {
  GITHUB_ORG: 'aaceneel',
  CACHE_TTL_MS: 5 * 60 * 1000, // 5 minutes
  METADATA_FILE_PATH: '.rax/metadata.json',
  AUTO_PARSE_ENV_FILE: '.env.example',
};

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  { id: 'all', name: 'All Templates', description: 'Browse all available templates' },
  { id: 'saas', name: 'SaaS', description: 'Software as a Service applications', icon: 'i-rax:rocket' },
  { id: 'ecommerce', name: 'E-commerce', description: 'Online stores and shopping carts', icon: 'i-rax:shopping-cart' },
  { id: 'blog', name: 'Blog', description: 'Content management and blogging platforms', icon: 'i-rax:blog' },
  { id: 'landing', name: 'Landing Page', description: 'Marketing and product landing pages', icon: 'i-rax:landing' },
  { id: 'dashboard', name: 'Dashboard', description: 'Admin panels and analytics dashboards', icon: 'i-rax:dashboard' },
  { id: 'api', name: 'API', description: 'RESTful APIs and backend services', icon: 'i-rax:api' },
  { id: 'fullstack', name: 'Full-stack', description: 'Complete frontend + backend applications', icon: 'i-rax:fullstack' },
];

// starter Templates

export const STARTER_TEMPLATES: Template[] = [
  {
    name: 'Vite React',
    label: 'React + Vite + typescript',
    description: 'React starter template powered by Vite for fast development experience',
    githubRepo: 'aaceneel/build-with-rax',  // Your custom Vite + React + TS template
    tags: ['react', 'vite', 'frontend', 'website', 'app'],
    icon: 'i-rax:react',
  },
];
