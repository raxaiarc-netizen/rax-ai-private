-- Migration: Add Railway deployment IDs to projects table
-- Date: 2026-02-03
-- Description: Adds Railway project, environment, and service IDs to support Railway deployments

-- Add Railway-related columns to projects table
ALTER TABLE projects ADD COLUMN IF NOT EXISTS railway_project_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS railway_environment_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS railway_service_id TEXT;

-- Create indexes for Railway IDs for faster lookups
CREATE INDEX IF NOT EXISTS idx_projects_railway_project_id ON projects(railway_project_id);
CREATE INDEX IF NOT EXISTS idx_projects_railway_service_id ON projects(railway_service_id);

-- Add comment to document the purpose
COMMENT ON COLUMN projects.railway_project_id IS 'Railway project ID for deployment tracking';
COMMENT ON COLUMN projects.railway_environment_id IS 'Railway environment ID (e.g., production, staging)';
COMMENT ON COLUMN projects.railway_service_id IS 'Railway service ID within the project';
