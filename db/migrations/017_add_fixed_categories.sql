-- ============================================
-- MIGRATION: Add Fixed Component Categories
-- Date: 2026-01-20
-- Purpose: Add predefined categories and prevent user-created categories
-- ============================================

-- Create component_categories table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.component_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  is_verified BOOLEAN DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS if not already enabled
ALTER TABLE public.component_categories ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "Anyone can view categories" ON public.component_categories;
DROP POLICY IF EXISTS "Authenticated users can create categories" ON public.component_categories;

-- Allow everyone to view categories
CREATE POLICY "Anyone can view categories"
  ON public.component_categories
  FOR SELECT
  USING (true);

-- Only allow system/admin to create categories (no user creation)
CREATE POLICY "Only system can create categories"
  ON public.component_categories
  FOR INSERT
  WITH CHECK (false);

-- Grant access
GRANT SELECT ON public.component_categories TO authenticated, anon;

-- Create index for performance
CREATE INDEX IF NOT EXISTS idx_component_categories_name ON public.component_categories(name);

-- ============================================
-- Insert Fixed Categories
-- ============================================

-- Make created_by nullable for system-created categories
ALTER TABLE public.component_categories 
  ALTER COLUMN created_by DROP NOT NULL;

-- Clear ALL existing categories to start fresh
TRUNCATE public.component_categories CASCADE;

-- Insert all 15 core categories
INSERT INTO public.component_categories (name, is_verified, created_by, created_at)
VALUES
  ('Hero', true, NULL, NOW()),
  ('Header', true, NULL, NOW()),
  ('Footer', true, NULL, NOW()),
  ('Section', true, NULL, NOW()),
  ('Buttons', true, NULL, NOW()),
  ('Cards', true, NULL, NOW()),
  ('Forms', true, NULL, NOW()),
  ('Inputs', true, NULL, NOW()),
  ('Loaders', true, NULL, NOW()),
  ('Patterns', true, NULL, NOW()),
  ('Logo', true, NULL, NOW()),
  ('Feature', true, NULL, NOW()),
  ('Pricing', true, NULL, NOW()),
  ('Testimonial', true, NULL, NOW()),
  ('Tooltips', true, NULL, NOW());

-- ============================================
-- Add category_id to components table if it doesn't exist
-- ============================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name = 'components'
    AND column_name = 'category_id'
  ) THEN
    ALTER TABLE public.components
    ADD COLUMN category_id UUID REFERENCES public.component_categories(id) ON DELETE SET NULL;
    
    CREATE INDEX IF NOT EXISTS idx_components_category_id ON public.components(category_id);
  END IF;
END $$;

-- ============================================
-- VERIFICATION
-- ============================================

-- Check the categories
SELECT id, name, is_verified, created_at
FROM public.component_categories
ORDER BY name;

-- Check components table structure
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
AND table_name = 'components'
AND column_name = 'category_id';
