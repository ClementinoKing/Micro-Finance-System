ALTER TABLE public.repayments
ADD COLUMN IF NOT EXISTS received_amount numeric(14,2);

UPDATE public.repayments
SET received_amount = amount
WHERE received_amount IS NULL;

ALTER TABLE public.repayments
ALTER COLUMN received_amount SET DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'repayments_received_amount_nonnegative'
      AND conrelid = 'public.repayments'::regclass
  ) THEN
    ALTER TABLE public.repayments
    ADD CONSTRAINT repayments_received_amount_nonnegative
    CHECK (received_amount >= 0);
  END IF;
END;
$$;
