-- ============================================
-- MIGRATION: Add JavaScript and Tailwind Support
-- Date: 2026-01-14
-- Purpose: Add fields for JavaScript code and Tailwind CSS support to components
-- ============================================

-- Add JavaScript and Tailwind support columns to components table
ALTER TABLE public.components 
ADD COLUMN IF NOT EXISTS js_code TEXT,
ADD COLUMN IF NOT EXISTS use_tailwind BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS uses_html5 BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS external_css_urls TEXT[], -- Array of external CSS URLs
ADD COLUMN IF NOT EXISTS external_js_urls TEXT[], -- Array of external JS URLs
ADD COLUMN IF NOT EXISTS uses_react BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS uses_framer BOOLEAN DEFAULT false;

-- Add comments
COMMENT ON COLUMN public.components.js_code IS 'JavaScript code for the component';
COMMENT ON COLUMN public.components.use_tailwind IS 'Whether component uses Tailwind CSS';
COMMENT ON COLUMN public.components.uses_html5 IS 'Whether component uses HTML5 features (auto-detected)';
COMMENT ON COLUMN public.components.external_css_urls IS 'External CSS URLs to include';
COMMENT ON COLUMN public.components.external_js_urls IS 'External JavaScript URLs to include';
COMMENT ON COLUMN public.components.uses_react IS 'Whether component uses React framework';
COMMENT ON COLUMN public.components.uses_framer IS 'Whether component uses Framer Motion';

-- ============================================
-- VERIFICATION
-- ============================================

-- Check the updated table structure
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'components'
AND column_name IN ('js_code', 'use_tailwind');
