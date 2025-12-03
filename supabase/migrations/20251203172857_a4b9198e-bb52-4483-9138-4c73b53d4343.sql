-- 1. Fix bootstrap_admin_role to only work when no admin exists
CREATE OR REPLACE FUNCTION public.bootstrap_admin_role()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Only allow bootstrapping if NO admin exists yet
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    RAISE EXCEPTION 'Admin already exists. Cannot bootstrap.';
  END IF;
  
  INSERT INTO public.user_roles (user_id, role)
  VALUES (auth.uid(), 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;

-- 2. Add admin policy for property deletion
CREATE POLICY "Admins can delete any property" 
ON public.properties 
FOR DELETE 
TO authenticated 
USING (has_role(auth.uid(), 'admin'));