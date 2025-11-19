-- Fix profiles table RLS to prevent public exposure of personal data
-- Drop the overly permissive policy
DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;

-- Users can view their own profile
CREATE POLICY "Users can view own profile"
ON public.profiles
FOR SELECT
USING (auth.uid() = id);

-- Users can view profiles of sellers with active properties (for contact purposes)
CREATE POLICY "Users can view property sellers"
ON public.profiles
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.properties
    WHERE properties.seller_id = profiles.id
    AND properties.is_active = true
  )
);

-- Chat participants can view each other's profiles
CREATE POLICY "Users can view chat participants"
ON public.profiles
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.chats
    WHERE (chats.buyer_id = auth.uid() AND chats.seller_id = profiles.id)
       OR (chats.seller_id = auth.uid() AND chats.buyer_id = profiles.id)
  )
);