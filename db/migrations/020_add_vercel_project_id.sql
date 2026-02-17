-- Migration: Add vercel_project_id column to projects table
-- This stores the Vercel project ID for deployment tracking per user

-- Add vercel_project_id column
ALTER TABLE public.projects 
ADD COLUMN IF NOT EXISTS vercel_project_id TEXT;

-- Add comment to document the column
COMMENT ON COLUMN public.projects.vercel_project_id IS 'The Vercel project ID associated with this Rax project for deployment tracking';

-- Create index for better query performance when looking up by Vercel project ID
CREATE INDEX IF NOT EXISTS idx_projects_vercel_project_id ON public.projects(vercel_project_id);

-- Create unique index on (user_id, vercel_project_id) to ensure one-to-one mapping per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_user_vercel_project_unique 
ON public.projects(user_id, vercel_project_id) 
WHERE vercel_project_id IS NOT NULL;
