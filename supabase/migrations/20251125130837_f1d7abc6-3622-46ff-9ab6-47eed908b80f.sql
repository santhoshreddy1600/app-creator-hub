-- Enable realtime for agent_subscriptions table
ALTER TABLE public.agent_subscriptions REPLICA IDENTITY FULL;