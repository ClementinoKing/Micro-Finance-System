-- Add client income fields used by employment step and loan-application PDFs.
ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS gross_monthly_income numeric(15,2),
  ADD COLUMN IF NOT EXISTS other_income numeric(15,2),
  ADD COLUMN IF NOT EXISTS total_gross_income numeric(15,2),
  ADD COLUMN IF NOT EXISTS net_take_home_pay numeric(15,2);
