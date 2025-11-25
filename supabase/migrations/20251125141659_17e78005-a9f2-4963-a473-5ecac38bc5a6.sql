-- Allow admins to send messages in agent chats
DROP POLICY IF EXISTS "Admins can send messages" ON agent_admin_messages;
CREATE POLICY "Admins can send messages"
ON agent_admin_messages
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM agent_admin_chats
    WHERE agent_admin_chats.id = agent_admin_messages.chat_id
  )
  AND has_role(auth.uid(), 'admin')
);