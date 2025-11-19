-- Function to increment report count
CREATE OR REPLACE FUNCTION increment_report_count(property_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE properties
  SET reported_count = reported_count + 1
  WHERE id = property_id;
END;
$$;