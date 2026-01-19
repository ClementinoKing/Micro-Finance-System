-- Create witnesses table for loan application witnesses
-- This table stores witness information for loan documents

CREATE TABLE IF NOT EXISTS public.witnesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  signature TEXT NULL,
  occupation VARCHAR(100) NULL,
  phone VARCHAR(20) NULL,
  address TEXT NULL,
  date DATE NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Add index for application lookups
CREATE INDEX IF NOT EXISTS idx_witnesses_application_id ON public.witnesses(application_id);

-- Add comments for documentation
COMMENT ON TABLE public.witnesses IS 'Witness information for loan application documents';
COMMENT ON COLUMN public.witnesses.application_id IS 'Reference to the loan application';
COMMENT ON COLUMN public.witnesses.name IS 'Full name of the witness';
COMMENT ON COLUMN public.witnesses.signature IS 'Digital signature or file reference (future implementation)';
COMMENT ON COLUMN public.witnesses.occupation IS 'Occupation of the witness';
COMMENT ON COLUMN public.witnesses.phone IS 'Phone number of the witness';
COMMENT ON COLUMN public.witnesses.address IS 'Residential address of the witness';
COMMENT ON COLUMN public.witnesses.date IS 'Date when witness signed';

-- Enable RLS (Row Level Security) if using RLS
ALTER TABLE public.witnesses ENABLE ROW LEVEL SECURITY;

-- Create updated_at trigger function if it doesn't exist
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for updated_at
DROP TRIGGER IF EXISTS update_witnesses_updated_at ON public.witnesses;
CREATE TRIGGER update_witnesses_updated_at
  BEFORE UPDATE ON public.witnesses
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
