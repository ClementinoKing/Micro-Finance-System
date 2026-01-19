-- Create collateral table for loan applications
-- This table stores collateral information linked to loan applications
-- Images are stored as documents with type='collateral' linked to the application

CREATE TABLE IF NOT EXISTS public.collaterals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  collateral_type VARCHAR(100) NOT NULL,
  description TEXT NULL,
  assessed_value NUMERIC(15, 2) NOT NULL,
  endorsed BOOLEAN DEFAULT false NOT NULL,
  endorsement_date DATE NULL,
  location VARCHAR(255) NULL,
  registration_number VARCHAR(100) NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Add index for application lookups
CREATE INDEX IF NOT EXISTS idx_collaterals_application_id ON public.collaterals(application_id);

-- Add index for endorsement status (for disbursement validation)
CREATE INDEX IF NOT EXISTS idx_collaterals_endorsed ON public.collaterals(application_id, endorsed) WHERE endorsed = false;

-- Add comments for documentation
COMMENT ON TABLE public.collaterals IS 'Collateral information for loan applications. Images are stored as documents with type=''collateral'' linked via application_id.';
COMMENT ON COLUMN public.collaterals.application_id IS 'Reference to the loan application';
COMMENT ON COLUMN public.collaterals.collateral_type IS 'Type of collateral (e.g., vehicle, property, equipment, other)';
COMMENT ON COLUMN public.collaterals.description IS 'Detailed description of the collateral';
COMMENT ON COLUMN public.collaterals.assessed_value IS 'Assessed value of the collateral for exposure monitoring';
COMMENT ON COLUMN public.collaterals.endorsed IS 'Whether the collateral has been endorsed. All collaterals must be endorsed before loan disbursement.';
COMMENT ON COLUMN public.collaterals.endorsement_date IS 'Date when the collateral was endorsed';
COMMENT ON COLUMN public.collaterals.location IS 'Physical location of the collateral';
COMMENT ON COLUMN public.collaterals.registration_number IS 'Registration or identification number for the collateral';

-- Enable RLS (Row Level Security)
ALTER TABLE public.collaterals ENABLE ROW LEVEL SECURITY;

-- Create updated_at trigger function if it doesn't exist
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for updated_at
DROP TRIGGER IF EXISTS update_collaterals_updated_at ON public.collaterals;
CREATE TRIGGER update_collaterals_updated_at
  BEFORE UPDATE ON public.collaterals
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
