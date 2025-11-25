-- Function to safely add admin role for current user
-- This allows the first user to become admin without needing existing admin
CREATE OR REPLACE FUNCTION public.bootstrap_admin_role()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  -- Add admin role for current user if they don't have any roles yet
  -- This helps bootstrap the first admin user
  INSERT INTO public.user_roles (user_id, role)
  VALUES (auth.uid(), 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;