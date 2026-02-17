-- ============================================
-- MIGRATION: Add project_id to chats table
-- Date: 2025-12-28
-- Purpose: Enable bidirectional linking between chats and projects
-- ============================================

-- Add project_id column to chats table
ALTER TABLE public.chats 
ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL;

-- Create index for performance
CREATE INDEX IF NOT EXISTS idx_chats_project_id ON public.chats(project_id);

-- Create index for reverse lookup (project_id -> chat)
CREATE INDEX IF NOT EXISTS idx_chats_project_id_user ON public.chats(project_id, user_id);

-- Add comment
COMMENT ON COLUMN public.chats.project_id IS 'References the primary project associated with this chat';

-- ============================================
-- Backfill existing chats with project_id
-- ============================================

-- Update existing chats to link to their projects
-- This finds projects where chat_id matches and sets the reverse link
UPDATE public.chats c
SET project_id = p.id
FROM public.projects p
WHERE p.chat_id = c.id 
  AND c.project_id IS NULL;

-- ============================================
-- Create helper function to maintain bidirectional link
-- ============================================

CREATE OR REPLACE FUNCTION sync_chat_project_link()
RETURNS TRIGGER AS $$
BEGIN
  -- When a project's chat_id is set, update the corresponding chat
  IF NEW.chat_id IS NOT NULL THEN
    UPDATE public.chats
    SET project_id = NEW.id
    WHERE id = NEW.chat_id 
      AND user_id = NEW.user_id
      AND project_id IS NULL;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to auto-sync when project is created/updated
DROP TRIGGER IF EXISTS trigger_sync_chat_project_link ON public.projects;
CREATE TRIGGER trigger_sync_chat_project_link
AFTER INSERT OR UPDATE OF chat_id ON public.projects
FOR EACH ROW
EXECUTE FUNCTION sync_chat_project_link();

-- ============================================
-- Verification queries
-- ============================================

-- Count chats without project_id
-- SELECT COUNT(*) as chats_without_project FROM public.chats WHERE project_id IS NULL;

-- Count chats with project_id
-- SELECT COUNT(*) as chats_with_project FROM public.chats WHERE project_id IS NOT NULL;

-- Show bidirectional links
-- SELECT 
--   c.id as chat_id, 
--   c.title as chat_title,
--   c.project_id,
--   p.id as project_id_from_projects,
--   p.name as project_name,
--   p.chat_id as chat_id_from_project
-- FROM public.chats c
-- LEFT JOIN public.projects p ON c.project_id = p.id
-- WHERE c.user_id = auth.uid()
-- LIMIT 10;


