-- Make phone field nullable in profiles table to prevent signup errors
ALTER TABLE public.profiles 
ALTER COLUMN phone DROP NOT NULL;