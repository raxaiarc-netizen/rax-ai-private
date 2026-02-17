interface Env {
  RUNNING_IN_DOCKER: Settings;
  DEFAULT_NUM_CTX: Settings;
  ANTHROPIC_API_KEY: string;
  OPENAI_API_KEY: string;
  GROQ_API_KEY: string;
  HuggingFace_API_KEY: string;
  OPEN_ROUTER_API_KEY: string;
  OLLAMA_API_BASE_URL: string;
  OPENAI_LIKE_API_KEY: string;
  OPENAI_LIKE_API_BASE_URL: string;
  OPENAI_LIKE_API_MODELS: string;
  TOGETHER_API_KEY: string;
  TOGETHER_API_BASE_URL: string;
  DEEPSEEK_API_KEY: string;
  LMSTUDIO_API_BASE_URL: string;
  GOOGLE_GENERATIVE_AI_API_KEY: string;
  MISTRAL_API_KEY: string;
  XAI_API_KEY: string;
  PERPLEXITY_API_KEY: string;
  AWS_BEDROCK_CONFIG: string;
  WHOP_API_KEY: string;
  WHOP_WEBHOOK_SECRET: string;
  WHOP_PLAN_ID: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  RAILWAY_API_TOKEN: string;
  
  // Cloudflare Deployment System
  CLOUDFLARE_API_TOKEN: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_PAGES_PROJECT_NAME: string;
  USER_APPS_DOMAIN: string;
  
  // User App Deployment KV Namespaces
  USER_APP_REGISTRY: KVNamespace;
  USER_APP_HANDLERS: KVNamespace;
  USER_APP_ENV_VARS: KVNamespace;
  
  // Existing Deployment KV Namespaces
  DEPLOYMENT_KV: KVNamespace;
  BUILD_CACHE: KVNamespace;
}
