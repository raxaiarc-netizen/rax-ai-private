export interface TemplateCategory {
  id: string;
  name: string;
  description: string;
  icon?: string;
}

export interface TemplateEnvVar {
  key: string;
  label: string;
  description?: string;
  required: boolean;
  defaultValue?: string;
  placeholder?: string;
  type?: 'text' | 'password' | 'url';
}

export interface TemplateMetadata {
  name: string;
  label: string;
  description: string;
  longDescription?: string;
  category: string;
  tags: string[];
  icon?: string;
  preview_image?: string;
  author?: string;
  license?: string;
  demo_url?: string;
  features?: string[];
  tech_stack?: string[];
  env_vars: TemplateEnvVar[];
}

export interface Template {
  name: string;
  label: string;
  description: string;
  githubRepo: string;
  tags?: string[];
  icon?: string;
  category?: string;
  metadata?: TemplateMetadata; // Loaded from .rax/metadata.json
}

export interface FilterOptions {
  category?: string;
  search?: string;
  tags?: string[];
}

export interface TemplateLoadResult {
  files: Array<{ path: string; content: string; name: string }>;
  metadata?: TemplateMetadata;
}
