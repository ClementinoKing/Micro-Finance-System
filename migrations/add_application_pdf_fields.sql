-- Add fields to loan_applications table for PDF document generation
-- These fields are required for complete document generation

ALTER TABLE public.loan_applications
ADD COLUMN IF NOT EXISTS cheque_number VARCHAR(50) NULL,
ADD COLUMN IF NOT EXISTS administration_fee NUMERIC(12,2) NULL,
ADD COLUMN IF NOT EXISTS crb_fee NUMERIC(12,2) NULL,
ADD COLUMN IF NOT EXISTS psm_fee NUMERIC(12,2) NULL,
ADD COLUMN IF NOT EXISTS disbursement_date TIMESTAMP NULL,
ADD COLUMN IF NOT EXISTS disbursement_method VARCHAR(20) NULL,
ADD COLUMN IF NOT EXISTS financial_statements_frequency INTEGER NULL,
ADD COLUMN IF NOT EXISTS received_by_user_id UUID NULL,
ADD COLUMN IF NOT EXISTS issued_by_user_id UUID NULL,
ADD COLUMN IF NOT EXISTS collateral_location TEXT NULL,
ADD COLUMN IF NOT EXISTS collateral_registration_number VARCHAR(100) NULL,
ADD COLUMN IF NOT EXISTS agreeable_surety_value NUMERIC(12,2) NULL,
ADD COLUMN IF NOT EXISTS repayment_start_date DATE NULL,
ADD COLUMN IF NOT EXISTS repayment_end_date DATE NULL;

-- Add check constraint for disbursement_method
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'check_disbursement_method'
  ) THEN
    ALTER TABLE public.loan_applications
    ADD CONSTRAINT check_disbursement_method CHECK (
      disbursement_method IN ('cheque', 'bank_transfer', 'mobile_money', 'cash') 
      OR disbursement_method IS NULL
    );
  END IF;
END $$;

-- Add foreign keys for user references
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_received_by_user'
  ) THEN
    ALTER TABLE public.loan_applications
    ADD CONSTRAINT fk_received_by_user FOREIGN KEY (received_by_user_id) 
    REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_issued_by_user'
  ) THEN
    ALTER TABLE public.loan_applications
    ADD CONSTRAINT fk_issued_by_user FOREIGN KEY (issued_by_user_id) 
    REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Add indexes
CREATE INDEX IF NOT EXISTS idx_loan_applications_disbursement_date 
ON public.loan_applications(disbursement_date) WHERE disbursement_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_loan_applications_disbursement_method 
ON public.loan_applications(disbursement_method) WHERE disbursement_method IS NOT NULL;

-- Add comments for documentation
COMMENT ON COLUMN public.loan_applications.cheque_number IS 'Cheque number for disbursement (if disbursement_method is cheque)';
COMMENT ON COLUMN public.loan_applications.administration_fee IS 'Administration fees charged on the loan';
COMMENT ON COLUMN public.loan_applications.crb_fee IS 'Credit Reference Bureau fees';
COMMENT ON COLUMN public.loan_applications.psm_fee IS 'PSM verification fees';
COMMENT ON COLUMN public.loan_applications.disbursement_date IS 'Actual date when loan was disbursed';
COMMENT ON COLUMN public.loan_applications.disbursement_method IS 'Method of disbursement: cheque, bank_transfer, mobile_money, or cash';
COMMENT ON COLUMN public.loan_applications.financial_statements_frequency IS 'Frequency in months for required financial statements';
COMMENT ON COLUMN public.loan_applications.received_by_user_id IS 'User who received the loan acknowledgment';
COMMENT ON COLUMN public.loan_applications.issued_by_user_id IS 'User who issued the loan document';
COMMENT ON COLUMN public.loan_applications.collateral_location IS 'Physical location of collateral (may differ from client address)';
COMMENT ON COLUMN public.loan_applications.collateral_registration_number IS 'Registration number for the collateral';
COMMENT ON COLUMN public.loan_applications.agreeable_surety_value IS 'Agreed surety value after valuation';
COMMENT ON COLUMN public.loan_applications.repayment_start_date IS 'Start date of loan repayment';
COMMENT ON COLUMN public.loan_applications.repayment_end_date IS 'End date of loan repayment';
