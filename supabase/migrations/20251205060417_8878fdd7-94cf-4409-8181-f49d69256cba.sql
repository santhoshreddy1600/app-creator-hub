-- Add images column to site_posts
ALTER TABLE public.site_posts ADD COLUMN images text[] DEFAULT '{}'::text[];

-- Create storage bucket for site post images
INSERT INTO storage.buckets (id, name, public) VALUES ('site-post-images', 'site-post-images', true);

-- Allow anyone to view site post images (public bucket)
CREATE POLICY "Anyone can view site post images"
ON storage.objects FOR SELECT
USING (bucket_id = 'site-post-images');

-- Only admins can upload site post images
CREATE POLICY "Admins can upload site post images"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'site-post-images' AND has_role(auth.uid(), 'admin'::app_role));

-- Only admins can delete site post images
CREATE POLICY "Admins can delete site post images"
ON storage.objects FOR DELETE
USING (bucket_id = 'site-post-images' AND has_role(auth.uid(), 'admin'::app_role));