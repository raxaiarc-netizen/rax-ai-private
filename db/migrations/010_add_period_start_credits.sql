-- Add column to track the total credits at the start of the current period
-- This helps us show "X used / Y total" instead of just remaining credits

-- Add column for tracking period start total
ALTER TABLE credits 
ADD COLUMN IF NOT EXISTS period_start_total INTEGER DEFAULT 0;

-- Update existing rows to set period_start_total based on current values
-- This assumes current daily + purchased represents the period start
UPDATE credits 
SET period_start_total = daily_credits + purchased_credits 
WHERE period_start_total = 0;

-- Add comment for clarity
COMMENT ON COLUMN credits.period_start_total IS 'Total credits (daily + purchased) at the start of the current billing period. Resets when daily credits reset.';
