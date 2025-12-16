-- Create a storage bucket for home tour videos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'home-videos', 
  'home-videos', 
  true, 
  52428800,  -- 50MB limit
  ARRAY['video/mp4', 'video/webm', 'video/quicktime']
);

-- Allow public read access to videos
CREATE POLICY "Anyone can view home videos"
ON storage.objects
FOR SELECT
USING (bucket_id = 'home-videos');

-- Allow authenticated users to upload videos (via edge function with service role)
CREATE POLICY "Service role can upload home videos"
ON storage.objects
FOR INSERT
WITH CHECK (bucket_id = 'home-videos');