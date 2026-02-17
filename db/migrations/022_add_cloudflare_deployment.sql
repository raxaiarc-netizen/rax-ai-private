-- Migration 022: Add Cloudflare deployment tracking columns
-- Adds support for Cloudflare Pages and Workers deployment system

-- Add Cloudflare deployment tracking columns to projects table
ALTER TABLE projects ADD COLUMN IF NOT EXISTS cloudflare_pages_project_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS cloudflare_pages_deployment_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS cloudflare_subdomain TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS backend_handler_key TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS deployment_status TEXT DEFAULT 'pending';

-- Create indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_projects_cloudflare_subdomain ON projects(cloudflare_subdomain);
CREATE INDEX IF NOT EXISTS idx_projects_pages_project_id ON projects(cloudflare_pages_project_id);
CREATE INDEX IF NOT EXISTS idx_projects_deployment_status ON projects(deployment_status) WHERE deployment_status IS NOT NULL;

-- Add unique constraint to ensure subdomain uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_cloudflare_subdomain_unique 
  ON projects(cloudflare_subdomain) 
  WHERE cloudflare_subdomain IS NOT NULL;

-- Add comment for documentation
COMMENT ON COLUMN projects.cloudflare_pages_project_id IS 'Cloudflare Pages project ID for frontend hosting';
COMMENT ON COLUMN projects.cloudflare_pages_deployment_id IS 'Latest Cloudflare Pages deployment ID';
COMMENT ON COLUMN projects.cloudflare_subdomain IS 'Subdomain for user app (e.g., app123 for app123.rax.diy)';
COMMENT ON COLUMN projects.backend_handler_key IS 'KV key for backend handler code storage';
COMMENT ON COLUMN projects.deployment_status IS 'Deployment status: pending, building, deployed, failed';
