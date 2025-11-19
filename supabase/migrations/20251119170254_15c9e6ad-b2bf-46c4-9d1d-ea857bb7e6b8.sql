-- Add plan_type column to architect_plans table to differentiate between 2D and 3D plans
ALTER TABLE architect_plans 
ADD COLUMN plan_type text NOT NULL DEFAULT '2d' CHECK (plan_type IN ('2d', '3d'));

-- Update amount column to allow different pricing
COMMENT ON COLUMN architect_plans.amount IS 'Amount paid for the plan (100 for 2D, 200 for 3D)';
