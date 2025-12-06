-- Add floor_configurations column to store detailed floor-by-floor settings
ALTER TABLE public.architect_plans 
ADD COLUMN floor_configurations jsonb DEFAULT NULL;

-- Add vasthu_config column to store Vasthu preferences
ALTER TABLE public.architect_plans 
ADD COLUMN vasthu_config jsonb DEFAULT NULL;

COMMENT ON COLUMN public.architect_plans.floor_configurations IS 'JSON array containing purpose, features, and vasthu placements for each floor';
COMMENT ON COLUMN public.architect_plans.vasthu_config IS 'JSON object containing Vasthu preferences including borewell direction';