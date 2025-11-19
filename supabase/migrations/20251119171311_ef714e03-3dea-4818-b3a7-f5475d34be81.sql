-- Add RLS policies for admin access to architect plans
CREATE POLICY "Admins can view all plans"
ON architect_plans
FOR SELECT
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- Add RLS policy for admins to update plans (for approval/rejection)
CREATE POLICY "Admins can update plans"
ON architect_plans
FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

-- Update payment_status comment to include new states
COMMENT ON COLUMN architect_plans.payment_status IS 'Payment status: pending, processing, approved, rejected, completed';
