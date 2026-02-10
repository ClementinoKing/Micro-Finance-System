-- Add penalty configuration fields to loan_products
-- These values are inherited by loans at creation time

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'loan_products'
      AND column_name = 'penalty_rate'
  ) THEN
    ALTER TABLE public.loan_products
      ADD COLUMN penalty_rate NUMERIC(5, 2) DEFAULT 5.0 NOT NULL;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'loan_products'
      AND column_name = 'grace_period_days'
  ) THEN
    ALTER TABLE public.loan_products
      ADD COLUMN grace_period_days INTEGER DEFAULT 5 NOT NULL;
  END IF;
END $$;

COMMENT ON COLUMN public.loan_products.penalty_rate IS 'Default penalty rate (%) applied to loans created from this product';
COMMENT ON COLUMN public.loan_products.grace_period_days IS 'Default grace period days applied to loans created from this product';
