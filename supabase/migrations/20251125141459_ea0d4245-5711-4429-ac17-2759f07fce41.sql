-- Allow admins to create agent chats
CREATE POLICY "Admins can create agent chats"
ON agent_admin_chats
FOR INSERT
TO authenticated
WITH CHECK (has_role(auth.uid(), 'admin'));