-- Add width and length columns to architect_plans table
ALTER TABLE architect_plans 
ADD COLUMN width numeric,
ADD COLUMN length numeric;