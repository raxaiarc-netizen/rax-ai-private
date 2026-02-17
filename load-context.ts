import { type PlatformProxy } from 'wrangler';

interface Env {
  // KV Namespaces
  DEPLOYMENT_KV?: KVNamespace;
  BUILD_CACHE?: KVNamespace;
  
  // Supabase Configuration
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  
  // AWS S3 Configuration
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_REGION?: string;
  S3_USER_FILES_BUCKET?: string;
  S3_PROJECT_FILES_BUCKET?: string;
  
  // AI Provider API Keys
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  GITHUB_TOKEN?: string;
  
  // Environment Variables
  APP_URL?: string;
  NODE_ENV?: string;
}

type Cloudflare = Omit<PlatformProxy<Env>, 'dispose'>;

declare module '@remix-run/cloudflare' {
  interface AppLoadContext {
    cloudflare: Cloudflare;
  }
}
