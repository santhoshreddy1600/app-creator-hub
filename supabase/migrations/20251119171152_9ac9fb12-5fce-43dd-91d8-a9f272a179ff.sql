-- Add admin role to app_role enum
-- Note: New enum values must be committed before they can be used
DO $$ 
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'admin' AND enumtypid = 'app_role'::regtype) THEN
    ALTER TYPE app_role ADD VALUE 'admin';
  END IF;
END $$;
