-- Add optional deadline column to site_posts
ALTER TABLE public.site_posts ADD COLUMN deadline timestamp with time zone DEFAULT NULL;