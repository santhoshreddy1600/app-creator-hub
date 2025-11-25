-- Add UTR number field to agent_subscriptions and make property_id nullable
ALTER TABLE public.agent_subscriptions 
ADD COLUMN utr_number text,
ALTER COLUMN property_id DROP NOT NULL;

-- Update RLS policies for agent subscriptions
DROP POLICY IF EXISTS "Agents can create subscriptions" ON public.agent_subscriptions;
DROP POLICY IF EXISTS "Agents can view own subscriptions" ON public.agent_subscriptions;
DROP POLICY IF EXISTS "Admins can view all subscriptions" ON public.agent_subscriptions;
DROP POLICY IF EXISTS "Admins can update subscriptions" ON public.agent_subscriptions;

CREATE POLICY "Users can create agent subscriptions"
ON public.agent_subscriptions
FOR INSERT
WITH CHECK (agent_id = auth.uid());

CREATE POLICY "Users can view own subscriptions"
ON public.agent_subscriptions
FOR SELECT
USING (agent_id = auth.uid());

CREATE POLICY "Users can update own subscriptions"
ON public.agent_subscriptions
FOR UPDATE
USING (agent_id = auth.uid());

CREATE POLICY "Admins can view all subscriptions"
ON public.agent_subscriptions
FOR SELECT
USING (has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update subscriptions"
ON public.agent_subscriptions
FOR UPDATE
USING (has_role(auth.uid(), 'admin'));