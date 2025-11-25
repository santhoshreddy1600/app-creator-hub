-- Create a function for admins to add agent role to any user
CREATE OR REPLACE FUNCTION public.admin_add_agent_role(target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Check if caller is admin
  IF NOT has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can add agent roles';
  END IF;
  
  INSERT INTO public.user_roles (user_id, role)
  VALUES (target_user_id, 'agent')
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;