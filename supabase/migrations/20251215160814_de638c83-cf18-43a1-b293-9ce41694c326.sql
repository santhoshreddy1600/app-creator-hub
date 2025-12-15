-- Drop the existing check constraint and add a new one that includes 'video'
ALTER TABLE public.architect_plans DROP CONSTRAINT IF EXISTS architect_plans_plan_type_check;

ALTER TABLE public.architect_plans ADD CONSTRAINT architect_plans_plan_type_check 
CHECK (plan_type IN ('2d', '3d', 'video'));