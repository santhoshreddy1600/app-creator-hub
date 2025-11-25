-- Create agent_admin_chats table
CREATE TABLE public.agent_admin_chats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_message TEXT,
  last_message_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Create agent_admin_messages table
CREATE TABLE public.agent_admin_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL REFERENCES public.agent_admin_chats(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  is_read BOOLEAN DEFAULT false
);

-- Enable RLS
ALTER TABLE public.agent_admin_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_admin_messages ENABLE ROW LEVEL SECURITY;

-- Enable realtime
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_admin_messages;

-- Policies for agent_admin_chats
CREATE POLICY "Agents can view own chats"
  ON public.agent_admin_chats
  FOR SELECT
  USING (agent_id = auth.uid());

CREATE POLICY "Admins can view all chats"
  ON public.agent_admin_chats
  FOR SELECT
  USING (has_role(auth.uid(), 'admin'));

CREATE POLICY "Agents can create own chats"
  ON public.agent_admin_chats
  FOR INSERT
  WITH CHECK (agent_id = auth.uid());

-- Policies for agent_admin_messages
CREATE POLICY "Chat participants can view messages"
  ON public.agent_admin_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_admin_chats
      WHERE id = chat_id
      AND (agent_id = auth.uid() OR has_role(auth.uid(), 'admin'))
    )
  );

CREATE POLICY "Chat participants can send messages"
  ON public.agent_admin_messages
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.agent_admin_chats
      WHERE id = chat_id
      AND (agent_id = auth.uid() OR has_role(auth.uid(), 'admin'))
    )
  );

CREATE POLICY "Chat participants can update messages"
  ON public.agent_admin_messages
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.agent_admin_chats
      WHERE id = chat_id
      AND (agent_id = auth.uid() OR has_role(auth.uid(), 'admin'))
    )
  );