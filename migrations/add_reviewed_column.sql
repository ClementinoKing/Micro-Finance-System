-- Add reviewed boolean column to loan_applications table
-- This column tracks whether a reviewer has completed their review of the application
-- The status remains 'under_review' even after reviewed=true

ALTER TABLE public.loan_applications
ADD COLUMN IF NOT EXISTS reviewed boolean null default false;

-- Add comment to column for documentation
COMMENT ON COLUMN public.loan_applications.reviewed IS 'Indicates whether the assigned reviewer has completed their review';

-- Create index for efficient queries on unreviewed applications
CREATE INDEX IF NOT EXISTS idx_loan_applications_reviewed 
ON public.loan_applications(reviewed) 
WHERE reviewed = false;
