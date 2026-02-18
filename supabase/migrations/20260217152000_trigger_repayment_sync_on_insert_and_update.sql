-- Make repayment-to-loan synchronization automatic for all confirmed repayment writes.
-- This covers both:
-- 1) direct confirmed inserts, and
-- 2) status transitions to confirmed.

-- Keep process_repayment focused on validation + insert.
-- Loan/schedule synchronization is handled by the repayment confirmation trigger.
CREATE OR REPLACE FUNCTION public.process_repayment(
  p_loan_id uuid,
  p_schedule_id uuid DEFAULT NULL,
  p_payment_date date DEFAULT NULL,
  p_amount numeric DEFAULT 0,
  p_principal_amount numeric DEFAULT 0,
  p_interest_amount numeric DEFAULT 0,
  p_penalty_amount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'cash',
  p_reference_number text DEFAULT NULL,
  p_receipt_number text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.repayments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_loan public.loans%ROWTYPE;
  v_repayment public.repayments%ROWTYPE;
  v_repayment_number text;
BEGIN
  IF p_payment_date IS NULL THEN
    p_payment_date := CURRENT_DATE;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin', 'credit_officer')
      AND u.deleted_at IS NULL
  )
  INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'User is not allowed to process repayments';
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans l
  WHERE l.id = p_loan_id
    AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF v_loan.status IN ('pending', 'cancelled', 'written_off') THEN
    RAISE EXCEPTION 'Cannot process repayment for loan in status %', v_loan.status;
  END IF;

  v_repayment_number := 'REP-' || to_char(NOW(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.repayments (
    repayment_number,
    loan_id,
    schedule_id,
    payment_date,
    amount,
    principal_amount,
    interest_amount,
    penalty_amount,
    payment_method,
    reference_number,
    receipt_number,
    status,
    recorded_by_user_id,
    confirmed_by_user_id,
    notes
  )
  VALUES (
    v_repayment_number,
    p_loan_id,
    p_schedule_id,
    p_payment_date,
    COALESCE(p_amount, 0),
    COALESCE(p_principal_amount, 0),
    COALESCE(p_interest_amount, 0),
    COALESCE(p_penalty_amount, 0),
    COALESCE(NULLIF(trim(p_payment_method), ''), 'cash'),
    NULLIF(trim(p_reference_number), ''),
    NULLIF(trim(p_receipt_number), ''),
    'confirmed',
    v_actor,
    v_actor,
    NULLIF(trim(p_notes), '')
  )
  RETURNING * INTO v_repayment;

  RETURN v_repayment;
END;
$$;

-- Trigger handler: run sync function on confirmed inserts and confirm transitions.
CREATE OR REPLACE FUNCTION public.on_repayment_confirmed_sync_loan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'confirmed' AND (OLD.status IS DISTINCT FROM NEW.status) THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_loan_on_repayment_confirmed ON public.repayments;

CREATE TRIGGER trg_sync_loan_on_repayment_confirmed
AFTER INSERT OR UPDATE OF status
ON public.repayments
FOR EACH ROW
EXECUTE FUNCTION public.on_repayment_confirmed_sync_loan();
