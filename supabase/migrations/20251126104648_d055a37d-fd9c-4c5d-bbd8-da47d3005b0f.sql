-- Remove overly permissive RLS policies on otp_verifications table
-- OTP verification should only happen server-side via edge functions

DROP POLICY IF EXISTS "Users can verify own OTP" ON public.otp_verifications;
DROP POLICY IF EXISTS "Users can update own OTP" ON public.otp_verifications;

-- Keep the INSERT policy for requesting OTPs, but SELECT and UPDATE 
-- are now only accessible via service role (edge functions)