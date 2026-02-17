-- Migration: Add project import fields
-- Description: Adds fields to support importing projects from local filesystem and GitHub
-- Date: 2026-02-12

-- Add new columns to projects table
ALTER TABLE projects
ADD COLUMN IF NOT EXISTS source_type TEXT DEFAULT 'template' CHECK (source_type IN ('template', 'imported-local', 'imported-github')),
ADD COLUMN IF NOT EXISTS git_remote_url TEXT,
ADD COLUMN IF NOT EXISTS local_path TEXT;

-- Create index for efficient filtering by source type
CREATE INDEX IF NOT EXISTS idx_projects_source_type ON projects(source_type);

-- Create index for quick lookup by local path (prevent duplicate imports)
CREATE INDEX IF NOT EXISTS idx_projects_local_path ON projects(local_path) WHERE local_path IS NOT NULL;

-- Add comments for documentation
COMMENT ON COLUMN projects.source_type IS 'Type of project: template (created from template), imported-local (from local filesystem), imported-github (cloned from GitHub)';
COMMENT ON COLUMN projects.git_remote_url IS 'Git remote URL for imported projects (null for non-Git projects)';
COMMENT ON COLUMN projects.local_path IS 'Absolute path on user machine for Electron imported projects';
