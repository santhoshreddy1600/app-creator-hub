-- Create site_posts table for admin to post deals
CREATE TABLE public.site_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  location TEXT NOT NULL,
  price TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.site_posts ENABLE ROW LEVEL SECURITY;

-- Anyone can view posts (agents need to see them)
CREATE POLICY "Anyone can view site posts"
  ON public.site_posts
  FOR SELECT
  USING (true);

-- Only admins can create posts
CREATE POLICY "Admins can create site posts"
  ON public.site_posts
  FOR INSERT
  WITH CHECK (has_role(auth.uid(), 'admin'));

-- Only admins can update posts
CREATE POLICY "Admins can update site posts"
  ON public.site_posts
  FOR UPDATE
  USING (has_role(auth.uid(), 'admin'));

-- Only admins can delete posts
CREATE POLICY "Admins can delete site posts"
  ON public.site_posts
  FOR DELETE
  USING (has_role(auth.uid(), 'admin'));

-- Add updated_at trigger
CREATE TRIGGER update_site_posts_updated_at
  BEFORE UPDATE ON public.site_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();