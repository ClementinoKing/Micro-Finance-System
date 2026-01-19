-- Add penalty-related fields to loans table
-- This migration adds fields for penalty accrual, grace period, and exposure monitoring

-- Add contractual_due_date (original due date for penalty calculation)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'contractual_due_date'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN contractual_due_date DATE NULL;
    
    -- Set contractual_due_date to maturity_date for existing loans
    UPDATE public.loans
    SET contractual_due_date = maturity_date
    WHERE contractual_due_date IS NULL AND maturity_date IS NOT NULL;
    
    RAISE NOTICE 'Added contractual_due_date column to loans table';
  ELSE
    RAISE NOTICE 'Column contractual_due_date already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add contractual_due_date column: %', SQLERRM;
END $$;

-- Add penalty_rate (default 5% PrvSec)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'penalty_rate'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN penalty_rate NUMERIC(5, 2) DEFAULT 5.0 NOT NULL;
    
    RAISE NOTICE 'Added penalty_rate column to loans table';
  ELSE
    RAISE NOTICE 'Column penalty_rate already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add penalty_rate column: %', SQLERRM;
END $$;

-- Add arrangement_fee
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'arrangement_fee'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN arrangement_fee NUMERIC(15, 2) DEFAULT 0 NOT NULL;
    
    RAISE NOTICE 'Added arrangement_fee column to loans table';
  ELSE
    RAISE NOTICE 'Column arrangement_fee already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add arrangement_fee column: %', SQLERRM;
END $$;

-- Add accrued_penalties (cumulative accrued penalties)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'accrued_penalties'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN accrued_penalties NUMERIC(15, 2) DEFAULT 0 NOT NULL;
    
    RAISE NOTICE 'Added accrued_penalties column to loans table';
  ELSE
    RAISE NOTICE 'Column accrued_penalties already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add accrued_penalties column: %', SQLERRM;
END $$;

-- Add grace_period_days (default 5 days)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'grace_period_days'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN grace_period_days INTEGER DEFAULT 5 NOT NULL;
    
    RAISE NOTICE 'Added grace_period_days column to loans table';
  ELSE
    RAISE NOTICE 'Column grace_period_days already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add grace_period_days column: %', SQLERRM;
END $$;

-- Add grace_period_end_date
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'grace_period_end_date'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN grace_period_end_date DATE NULL;
    
    -- Calculate grace_period_end_date for existing loans
    UPDATE public.loans
    SET grace_period_end_date = contractual_due_date + INTERVAL '5 days'
    WHERE grace_period_end_date IS NULL 
    AND contractual_due_date IS NOT NULL 
    AND grace_period_days = 5;
    
    RAISE NOTICE 'Added grace_period_end_date column to loans table';
  ELSE
    RAISE NOTICE 'Column grace_period_end_date already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add grace_period_end_date column: %', SQLERRM;
END $$;

-- Add exposure_threshold_flag (80% threshold reached)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'exposure_threshold_flag'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN exposure_threshold_flag BOOLEAN DEFAULT false NOT NULL;
    
    RAISE NOTICE 'Added exposure_threshold_flag column to loans table';
  ELSE
    RAISE NOTICE 'Column exposure_threshold_flag already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add exposure_threshold_flag column: %', SQLERRM;
END $$;

-- Add final_notice_date
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'final_notice_date'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN final_notice_date DATE NULL;
    
    RAISE NOTICE 'Added final_notice_date column to loans table';
  ELSE
    RAISE NOTICE 'Column final_notice_date already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add final_notice_date column: %', SQLERRM;
END $$;

-- Add final_notice_expiry_date
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'final_notice_expiry_date'
  ) THEN
    ALTER TABLE public.loans
    ADD COLUMN final_notice_expiry_date DATE NULL;
    
    RAISE NOTICE 'Added final_notice_expiry_date column to loans table';
  ELSE
    RAISE NOTICE 'Column final_notice_expiry_date already exists in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add final_notice_expiry_date column: %', SQLERRM;
END $$;

-- Update status enum/check constraint to include new statuses
-- Note: This assumes status is stored as VARCHAR/TEXT, not an enum type
-- If using enum, you'll need to use ALTER TYPE instead
DO $$
BEGIN
  -- Check if status column exists and what type it is
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'loans' 
    AND column_name = 'status'
  ) THEN
    -- Drop existing check constraint if it exists
    ALTER TABLE public.loans DROP CONSTRAINT IF EXISTS loans_status_check;
    
    -- Add new check constraint with additional statuses
    ALTER TABLE public.loans
    ADD CONSTRAINT loans_status_check 
    CHECK (
      status IN (
        'pending',
        'active',
        'grace_period',
        'penalized',
        'completed',
        'defaulted',
        'written_off',
        'cancelled'
      )
    );
    
    RAISE NOTICE 'Updated loans status check constraint to include grace_period and penalized';
  ELSE
    RAISE WARNING 'Status column not found in loans table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not update status constraint: %', SQLERRM;
END $$;

-- Add comments for documentation
COMMENT ON COLUMN public.loans.contractual_due_date IS 'Original contractual due date for penalty calculation (calendar days)';
COMMENT ON COLUMN public.loans.penalty_rate IS 'Penalty rate as percentage (default 5% PrvSec)';
COMMENT ON COLUMN public.loans.arrangement_fee IS 'Arrangement fee captured at loan creation';
COMMENT ON COLUMN public.loans.accrued_penalties IS 'Cumulative accrued penalties added to outstanding balance';
COMMENT ON COLUMN public.loans.grace_period_days IS 'Number of grace period days (default 5)';
COMMENT ON COLUMN public.loans.grace_period_end_date IS 'End date of grace period (contractual_due_date + grace_period_days)';
COMMENT ON COLUMN public.loans.exposure_threshold_flag IS 'Flag indicating exposure has reached 80% of collateral assessed value';
COMMENT ON COLUMN public.loans.final_notice_date IS 'Date when final 7-day Notice of Sale was issued';
COMMENT ON COLUMN public.loans.final_notice_expiry_date IS 'Date when final notice period expires and enforcement can proceed';
