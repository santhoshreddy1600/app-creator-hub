-- Create storage bucket for Excel exports if it doesn't exist
INSERT INTO storage.buckets (id, name, public)
VALUES ('excel-exports', 'excel-exports', false)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for excel-exports bucket
CREATE POLICY "Admins can view Excel exports"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'excel-exports' 
  AND has_role(auth.uid(), 'admin'::app_role)
);

CREATE POLICY "Admins can upload Excel exports"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'excel-exports' 
  AND has_role(auth.uid(), 'admin'::app_role)
);

CREATE POLICY "Admins can delete Excel exports"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'excel-exports' 
  AND has_role(auth.uid(), 'admin'::app_role)
);