-- Add floors column to architect_plans table
ALTER TABLE architect_plans 
ADD COLUMN floors integer NOT NULL DEFAULT 1;