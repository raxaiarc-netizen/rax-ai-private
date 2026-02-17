-- Migration: Add preferred_theme column to components table
-- This stores the creator's preferred theme (light/dark) for component preview

-- Add preferred_theme column
ALTER TABLE public.components 
ADD COLUMN IF NOT EXISTS preferred_theme TEXT DEFAULT 'light' CHECK (preferred_theme IN ('light', 'dark'));

-- Add comment to document the column
COMMENT ON COLUMN public.components.preferred_theme IS 'The preferred theme (light/dark) chosen by the creator when uploading the component';

-- Create index for better query performance when filtering by theme
CREATE INDEX IF NOT EXISTS idx_components_preferred_theme ON public.components(preferred_theme);
