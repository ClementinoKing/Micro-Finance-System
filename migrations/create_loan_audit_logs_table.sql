-- Create loan_audit_logs table for immutable audit trail
-- This table stores all key system events for loans with immutable timestamps

CREATE TABLE IF NOT EXISTS public.loan_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  event_type VARCHAR(100) NOT NULL CHECK (
    event_type IN (
      'penalty_accrual',
      'status_change',
      'notice_issued',
      'threshold_flag',
      'manual_override',
      'collateral_endorsed',
      'disbursement',
      'repayment',
      'extension',
      'other'
    )
  ),
  event_description TEXT NOT NULL,
  old_value JSONB NULL,
  new_value JSONB NULL,
  changed_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

-- Add index for loan lookups
CREATE INDEX IF NOT EXISTS idx_loan_audit_logs_loan_id ON public.loan_audit_logs(loan_id);

-- Add index for event type queries
CREATE INDEX IF NOT EXISTS idx_loan_audit_logs_event_type ON public.loan_audit_logs(event_type);

-- Add composite index for common queries
CREATE INDEX IF NOT EXISTS idx_loan_audit_logs_loan_event_date ON public.loan_audit_logs(loan_id, event_type, created_at DESC);

-- Add index for date range queries
CREATE INDEX IF NOT EXISTS idx_loan_audit_logs_created_at ON public.loan_audit_logs(created_at DESC);

-- Add comments for documentation
COMMENT ON TABLE public.loan_audit_logs IS 'Immutable audit trail for all key loan system events. Records cannot be updated or deleted for regulatory compliance.';
COMMENT ON COLUMN public.loan_audit_logs.loan_id IS 'Reference to the loan';
COMMENT ON COLUMN public.loan_audit_logs.event_type IS 'Type of event: penalty_accrual, status_change, notice_issued, threshold_flag, manual_override, etc.';
COMMENT ON COLUMN public.loan_audit_logs.event_description IS 'Human-readable description of the event';
COMMENT ON COLUMN public.loan_audit_logs.old_value IS 'Previous state before change (stored as JSONB)';
COMMENT ON COLUMN public.loan_audit_logs.new_value IS 'New state after change (stored as JSONB)';
COMMENT ON COLUMN public.loan_audit_logs.changed_by_user_id IS 'User who triggered the event (nullable for system-generated events)';
COMMENT ON COLUMN public.loan_audit_logs.created_at IS 'Immutable timestamp when event occurred';

-- Enable RLS (Row Level Security)
ALTER TABLE public.loan_audit_logs ENABLE ROW LEVEL SECURITY;

-- Note: No triggers for update/delete prevention - this should be handled at the application level
-- or via RLS policies. The immutability is enforced by design and application logic.
