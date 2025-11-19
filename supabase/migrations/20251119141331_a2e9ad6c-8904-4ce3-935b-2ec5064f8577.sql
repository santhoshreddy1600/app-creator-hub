-- Add UTR number field to architect_plans for payment verification
ALTER TABLE public.architect_plans 
ADD COLUMN utr_number text;