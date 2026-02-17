-- Migration 022: Replace Railway/Vercel with Cloudflare Deployment System
-- This migration removes old deployment provider columns and adds Cloudflare support

-- ========================================
-- STEP 1: Remove Railway-related columns
-- ========================================

-- Drop Railway indexes first
DROP INDEX IF EXISTS idx_projects_railway_project_id;
DROP INDEX IF EXISTS idx_projects_railway_service_id;

-- Remove Railway columns
ALTER TABLE projects DROP COLUMN IF EXISTS railway_project_id;
ALTER TABLE projects DROP COLUMN IF EXISTS railway_environment_id;
ALTER TABLE projects DROP COLUMN IF EXISTS railway_service_id;

-- ========================================
-- STEP 2: Remove Vercel-related columns
-- ========================================

-- Drop Vercel indexes first
DROP INDEX IF EXISTS idx_projects_vercel_project_id;
DROP INDEX IF EXISTS idx_projects_user_vercel_project_unique;

-- Remove Vercel column
ALTER TABLE projects DROP COLUMN IF EXISTS vercel_project_id;

-- ========================================
-- STEP 3: Add Cloudflare deployment columns
-- ========================================

-- Add Cloudflare deployment tracking columns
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

-- ========================================
-- STEP 4: Add column comments for documentation
-- ========================================

COMMENT ON COLUMN projects.cloudflare_pages_project_id IS 'Cloudflare Pages project ID for frontend hosting';
COMMENT ON COLUMN projects.cloudflare_pages_deployment_id IS 'Latest Cloudflare Pages deployment ID';
COMMENT ON COLUMN projects.cloudflare_subdomain IS 'Subdomain for user app (e.g., myapp for myapp.rax-ai.com)';
COMMENT ON COLUMN projects.backend_handler_key IS 'KV key for backend handler code storage (format: handler:{appId})';
COMMENT ON COLUMN projects.deployment_status IS 'Deployment status: pending, building, deployed, failed';

-- ========================================
-- STEP 5: Clean up any Railway/Vercel data
-- ========================================

-- This query shows how many projects had Railway/Vercel deployments (for reference)
-- Uncomment to see count before cleanup:
-- SELECT 
--   COUNT(*) FILTER (WHERE railway_project_id IS NOT NULL) as railway_deployments,
--   COUNT(*) FILTER (WHERE vercel_project_id IS NOT NULL) as vercel_deployments
-- FROM projects;

-- ========================================
-- Migration Summary
-- ========================================
-- This migration:
-- ✅ Removed Railway deployment columns (railway_project_id, railway_environment_id, railway_service_id)
-- ✅ Removed Vercel deployment column (vercel_project_id)
-- ✅ Added Cloudflare deployment columns (pages_project_id, deployment_id, subdomain, handler_key, status)
-- ✅ Created indexes for efficient Cloudflare deployment queries
-- ✅ Added unique constraint for subdomain uniqueness
-- 
-- Projects table now supports Cloudflare Workers + Pages deployment only
-- Old Railway/Vercel deployments are removed from the database
