-- Ensure civil loan auto-repayment fully settles residual outstanding
-- when all repayment schedules are already paid.
-- This protects against legacy schedule mismatches where schedule interest
-- does not sum to the loan-level outstanding_interest.

CREATE OR REPLACE FUNCTION public.settle_civil_loan_residual(
  p_loan_id uuid,
  p_payment_date date DEFAULT public.get_business_date()
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_product_type text;
  v_unpaid_count integer := 0;
  v_residual_principal numeric := 0;
  v_residual_interest numeric := 0;
  v_residual_penalty numeric := 0;
  v_residual_total numeric := 0;
  v_repayment_number text;
BEGIN
  SELECT l.*
  INTO v_loan
  FROM public.loans l
  WHERE l.id = p_loan_id
    AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT p.type
  INTO v_product_type
  FROM public.loan_products p
  WHERE p.id = v_loan.product_id;

  IF v_product_type IS DISTINCT FROM 'civil' THEN
    RETURN false;
  END IF;

  -- Only true-up once the contractual schedule is exhausted.
  IF COALESCE(v_loan.payments_remaining, 0) > 0 THEN
    RETURN false;
  END IF;

  SELECT COUNT(*)
  INTO v_unpaid_count
  FROM public.repayment_schedules s
  WHERE s.loan_id = v_loan.id
    AND s.status IN ('pending', 'overdue', 'partial');

  IF v_unpaid_count > 0 THEN
    RETURN false;
  END IF;

  v_residual_principal := GREATEST(0, COALESCE(v_loan.outstanding_principal, 0));
  v_residual_interest := GREATEST(0, COALESCE(v_loan.outstanding_interest, 0));
  v_residual_penalty := GREATEST(0, COALESCE(v_loan.accrued_penalties, 0));
  v_residual_total := v_residual_principal + v_residual_interest + v_residual_penalty;

  IF v_residual_total <= 0.01 THEN
    RETURN false;
  END IF;

  v_repayment_number := 'AUTO-TRUEUP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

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
  ) VALUES (
    v_repayment_number,
    v_loan.id,
    NULL,
    p_payment_date,
    v_residual_total,
    v_residual_principal,
    v_residual_interest,
    v_residual_penalty,
    'payroll_deduction',
    format('PAYROLL-TRUEUP-%s', to_char(p_payment_date, 'YYYYMMDD')),
    NULL,
    'confirmed',
    NULL,
    NULL,
    'Auto payroll true-up to settle residual principal/interest/penalty after final schedule payment'
  );

  UPDATE public.loans
  SET
    total_paid = COALESCE(total_paid, 0) + v_residual_total,
    principal_paid = COALESCE(principal_paid, 0) + v_residual_principal,
    interest_paid = COALESCE(interest_paid, 0) + v_residual_interest,
    outstanding_principal = 0,
    outstanding_interest = 0,
    accrued_penalties = 0,
    total_outstanding = 0,
    status = 'completed',
    next_payment_date = NULL,
    days_overdue = 0,
    last_payment_date = p_payment_date,
    updated_at = NOW()
  WHERE id = v_loan.id;

  INSERT INTO public.loan_audit_logs (
    loan_id,
    event_type,
    event_description,
    new_value
  ) VALUES (
    v_loan.id,
    'repayment',
    'Auto payroll true-up settled residual outstanding after final installment',
    jsonb_build_object(
      'payment_method', 'payroll_deduction',
      'payment_date', p_payment_date,
      'amount', v_residual_total,
      'principal_amount', v_residual_principal,
      'interest_amount', v_residual_interest,
      'penalty_amount', v_residual_penalty,
      'auto_true_up', true
    )
  );

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.on_loan_update_settle_civil_residual()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Fire only when a loan is at/near completion but still has residual outstanding.
  IF NEW.deleted_at IS NULL
     AND COALESCE(NEW.payments_remaining, 0) = 0
     AND COALESCE(NEW.total_outstanding, 0) > 0.01
     AND NEW.status <> 'completed'
  THEN
    PERFORM public.settle_civil_loan_residual(NEW.id, public.get_business_date());
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_settle_civil_residual_on_loan_update ON public.loans;

CREATE TRIGGER trg_settle_civil_residual_on_loan_update
AFTER UPDATE OF payments_remaining, total_outstanding, outstanding_principal, outstanding_interest, accrued_penalties, status
ON public.loans
FOR EACH ROW
EXECUTE FUNCTION public.on_loan_update_settle_civil_residual();

-- Backfill existing civil loans already at end of schedule with residual outstanding.
DO $$
DECLARE
  v_loan_id uuid;
BEGIN
  FOR v_loan_id IN
    SELECT l.id
    FROM public.loans l
    JOIN public.loan_products p ON p.id = l.product_id
    WHERE p.type = 'civil'
      AND l.deleted_at IS NULL
      AND COALESCE(l.payments_remaining, 0) = 0
      AND COALESCE(l.total_outstanding, 0) > 0.01
      AND l.status <> 'completed'
      AND NOT EXISTS (
        SELECT 1
        FROM public.repayment_schedules s
        WHERE s.loan_id = l.id
          AND s.status IN ('pending', 'overdue', 'partial')
      )
  LOOP
    PERFORM public.settle_civil_loan_residual(v_loan_id, public.get_business_date());
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.settle_civil_loan_residual(uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.settle_civil_loan_residual(uuid, date) TO authenticated;

REVOKE ALL ON FUNCTION public.on_loan_update_settle_civil_residual() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.on_loan_update_settle_civil_residual() TO authenticated;
