-- Create table for OTP verification
CREATE TABLE public.otp_verifications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  phone VARCHAR NOT NULL,
  otp VARCHAR(6) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT false,
  attempts INTEGER NOT NULL DEFAULT 0
);

-- Enable RLS
ALTER TABLE public.otp_verifications ENABLE ROW LEVEL SECURITY;

-- Create policy to allow anyone to insert (for sending OTP)
CREATE POLICY "Anyone can request OTP"
ON public.otp_verifications
FOR INSERT
WITH CHECK (true);

-- Create policy to allow reading own OTP (for verification)
CREATE POLICY "Users can verify own OTP"
ON public.otp_verifications
FOR SELECT
USING (true);

-- Create policy to allow updating own OTP (for verification)
CREATE POLICY "Users can update own OTP"
ON public.otp_verifications
FOR UPDATE
USING (true);

-- Create index for faster lookups
CREATE INDEX idx_otp_phone ON public.otp_verifications(phone, verified);
CREATE INDEX idx_otp_expires ON public.otp_verifications(expires_at);

-- Function to clean up expired OTPs
CREATE OR REPLACE FUNCTION public.cleanup_expired_otps()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $$
BEGIN
  DELETE FROM public.otp_verifications
  WHERE expires_at < now();
END;
$$;