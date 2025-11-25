-- Enable realtime for agent admin messages
ALTER TABLE agent_admin_messages REPLICA IDENTITY FULL;

-- Enable realtime for regular messages  
ALTER TABLE messages REPLICA IDENTITY FULL;

-- Add RLS policy to allow updating agent admin chats for last message
CREATE POLICY "Chat participants can update chats"
ON agent_admin_chats
FOR UPDATE
TO authenticated
USING (
  agent_id = auth.uid() OR has_role(auth.uid(), 'admin')
);

-- Add RLS policy to allow updating regular chats for last message
CREATE POLICY "Chat participants can update chats"
ON chats
FOR UPDATE
TO authenticated
USING (
  buyer_id = auth.uid() OR seller_id = auth.uid()
);