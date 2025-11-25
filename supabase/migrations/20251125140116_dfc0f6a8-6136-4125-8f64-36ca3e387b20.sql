-- Create a function to add agent role with elevated privileges
CREATE OR REPLACE FUNCTION public.add_agent_role()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_roles (user_id, role)
  VALUES (auth.uid(), 'agent')
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$$;