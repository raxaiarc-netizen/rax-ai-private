-- ============================================
-- MIGRATION: Add Component Thumbnails
-- Date: 2026-01-19
-- Purpose: Add thumbnail URL field to components table for preview images
-- ============================================

-- Add thumbnail_url column to components table
ALTER TABLE public.components 
ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;

-- Add comment
COMMENT ON COLUMN public.components.thumbnail_url IS 'URL to the component thumbnail/preview image stored in Supabase Storage';

-- ============================================
-- VERIFICATION
-- ============================================

-- Check the updated table structure
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'components'
AND column_name = 'thumbnail_url';
