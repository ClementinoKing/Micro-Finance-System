-- Create loan_notices table for Notice of Sale tracking
-- This table tracks all notices issued for loans, including initial and final 7-day notices

CREATE TABLE IF NOT EXISTS public.loan_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  notice_type VARCHAR(50) NOT NULL CHECK (notice_type IN ('initial', 'final_7day')),
  notice_date DATE NOT NULL,
  delivery_status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (delivery_status IN ('pending', 'delivered', 'failed')),
  delivery_date DATE NULL,
  delivery_method VARCHAR(100) NULL,
  notes TEXT NULL,
  created_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Add index for loan lookups
CREATE INDEX IF NOT EXISTS idx_loan_notices_loan_id ON public.loan_notices(loan_id);

-- Add index for notice type queries
CREATE INDEX IF NOT EXISTS idx_loan_notices_notice_type ON public.loan_notices(loan_id, notice_type);

-- Add index for delivery status
CREATE INDEX IF NOT EXISTS idx_loan_notices_delivery_status ON public.loan_notices(delivery_status);

-- Add comments for documentation
COMMENT ON TABLE public.loan_notices IS 'Notice of Sale records for loans. Tracks initial notices and final 7-day notices.';
COMMENT ON COLUMN public.loan_notices.loan_id IS 'Reference to the loan';
COMMENT ON COLUMN public.loan_notices.notice_type IS 'Type of notice: initial (at DEFAULT status) or final_7day (30 days after DEFAULT)';
COMMENT ON COLUMN public.loan_notices.notice_date IS 'Date when notice was issued';
COMMENT ON COLUMN public.loan_notices.delivery_status IS 'Status of notice delivery: pending, delivered, or failed';
COMMENT ON COLUMN public.loan_notices.delivery_date IS 'Date when notice was delivered';
COMMENT ON COLUMN public.loan_notices.delivery_method IS 'Method used to deliver notice (e.g., email, postal, hand-delivered)';
COMMENT ON COLUMN public.loan_notices.notes IS 'Additional notes about the notice';
COMMENT ON COLUMN public.loan_notices.created_by_user_id IS 'User who created/issued the notice';

-- Enable RLS (Row Level Security)
ALTER TABLE public.loan_notices ENABLE ROW LEVEL SECURITY;

-- Create updated_at trigger function if it doesn't exist
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for updated_at
DROP TRIGGER IF EXISTS update_loan_notices_updated_at ON public.loan_notices;
CREATE TRIGGER update_loan_notices_updated_at
  BEFORE UPDATE ON public.loan_notices
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
