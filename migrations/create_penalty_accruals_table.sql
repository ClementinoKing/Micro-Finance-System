-- Create penalty_accruals table for daily penalty records
-- This table stores immutable daily penalty accrual records for audit and recalculation

CREATE TABLE IF NOT EXISTS public.penalty_accruals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  accrual_date DATE NOT NULL,
  outstanding_balance NUMERIC(15, 2) NOT NULL,
  penalty_rate NUMERIC(5, 2) NOT NULL,
  penalty_amount NUMERIC(15, 2) NOT NULL,
  days_past_due INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  -- Unique constraint prevents duplicate accruals for the same loan on the same date
  CONSTRAINT penalty_accruals_loan_date_unique UNIQUE (loan_id, accrual_date)
);

-- Add index for loan lookups
CREATE INDEX IF NOT EXISTS idx_penalty_accruals_loan_id ON public.penalty_accruals(loan_id);

-- Add index for date range queries
CREATE INDEX IF NOT EXISTS idx_penalty_accruals_accrual_date ON public.penalty_accruals(accrual_date);

-- Add composite index for common queries
CREATE INDEX IF NOT EXISTS idx_penalty_accruals_loan_date ON public.penalty_accruals(loan_id, accrual_date);

-- Add comments for documentation
COMMENT ON TABLE public.penalty_accruals IS 'Daily penalty accrual records for loans. Immutable records for audit trail and recalculation purposes.';
COMMENT ON COLUMN public.penalty_accruals.loan_id IS 'Reference to the loan';
COMMENT ON COLUMN public.penalty_accruals.accrual_date IS 'Date when penalty was accrued (calendar date)';
COMMENT ON COLUMN public.penalty_accruals.outstanding_balance IS 'Outstanding balance at the time of accrual (used for calculation)';
COMMENT ON COLUMN public.penalty_accruals.penalty_rate IS 'Penalty rate used for calculation (typically 5%)';
COMMENT ON COLUMN public.penalty_accruals.penalty_amount IS 'Daily penalty amount accrued';
COMMENT ON COLUMN public.penalty_accruals.days_past_due IS 'Number of days past due on the accrual date';
COMMENT ON CONSTRAINT penalty_accruals_loan_date_unique ON public.penalty_accruals IS 'Prevents duplicate penalty accruals for the same loan on the same date';

-- Enable RLS (Row Level Security)
ALTER TABLE public.penalty_accruals ENABLE ROW LEVEL SECURITY;
