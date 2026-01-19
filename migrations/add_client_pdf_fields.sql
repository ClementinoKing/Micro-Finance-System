-- Add fields to clients table for PDF document generation
-- These fields are required for complete document generation

ALTER TABLE public.clients
ADD COLUMN IF NOT EXISTS title VARCHAR(10) NULL,
ADD COLUMN IF NOT EXISTS gender VARCHAR(10) NULL,
ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(50) NULL,
ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100) NULL,
ADD COLUMN IF NOT EXISTS bank_branch VARCHAR(100) NULL;

-- Add check constraint for title
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'check_title'
  ) THEN
    ALTER TABLE public.clients
    ADD CONSTRAINT check_title CHECK (title IN ('Prof', 'Dr', 'Mr', 'Mrs', 'Ms') OR title IS NULL);
  END IF;
END $$;

-- Add check constraint for gender
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'check_gender'
  ) THEN
    ALTER TABLE public.clients
    ADD CONSTRAINT check_gender CHECK (gender IN ('male', 'female', 'other') OR gender IS NULL);
  END IF;
END $$;

-- Add indexes for common queries
CREATE INDEX IF NOT EXISTS idx_clients_bank_account ON public.clients(bank_account_number) WHERE bank_account_number IS NOT NULL;

-- Add comments for documentation
COMMENT ON COLUMN public.clients.title IS 'Salutation title: Prof, Dr, Mr, Mrs, or Ms';
COMMENT ON COLUMN public.clients.gender IS 'Gender: male, female, or other';
COMMENT ON COLUMN public.clients.bank_account_number IS 'Bank account number for loan disbursement';
COMMENT ON COLUMN public.clients.bank_name IS 'Name of the bank';
COMMENT ON COLUMN public.clients.bank_branch IS 'Branch name of the bank';
