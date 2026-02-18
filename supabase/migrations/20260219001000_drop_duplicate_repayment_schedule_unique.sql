-- Remove duplicate unique constraint; keep the canonical generated one.
-- Canonical: repayment_schedules_loan_id_payment_number_key
-- Duplicate: uq_schedule_paymentnumber_per_loan

ALTER TABLE public.repayment_schedules
DROP CONSTRAINT IF EXISTS uq_schedule_paymentnumber_per_loan;
