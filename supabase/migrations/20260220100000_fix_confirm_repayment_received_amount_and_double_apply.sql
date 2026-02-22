-- Fix repayment confirmation to apply actual received amount (not scheduled amount)
-- and make loan synchronization idempotent to prevent double counting.

ALTER TABLE public.repayments
ADD COLUMN IF NOT EXISTS loan_sync_applied_at timestamptz;

CREATE OR REPLACE FUNCTION public.sync_loan_from_confirmed_repayment(
  p_repayment_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_repayment public.repayments%ROWTYPE;
  v_loan public.loans%ROWTYPE;
  v_received_amount numeric := 0;
  v_remaining_allocation numeric := 0;
  v_penalty_paid numeric := 0;
  v_interest_paid numeric := 0;
  v_principal_paid numeric := 0;
  v_new_total_paid numeric := 0;
  v_new_principal_paid numeric := 0;
  v_new_interest_paid numeric := 0;
  v_new_outstanding_principal numeric := 0;
  v_new_outstanding_interest numeric := 0;
  v_new_accrued_penalties numeric := 0;
  v_new_total_outstanding numeric := 0;
  v_new_payments_made integer := 0;
  v_new_payments_remaining integer := 0;
  v_final_payments_remaining integer := 0;
  v_next_payment_date date := NULL;
  v_final_next_payment_date date := NULL;
  v_remaining_days_overdue integer := 0;
  v_effective_grace_days integer := 5;
  v_new_status text;
  v_is_fully_paid_by_outstanding boolean := false;
  v_is_fully_paid_by_total boolean := false;
  v_effective_payment_date date;
  v_principal_interest_outstanding numeric := 0;
  v_grace_period_end_date date := NULL;
  v_schedule_total_amount numeric := 0;
  v_schedule_paid_amount numeric := 0;
  v_schedule_new_paid_amount numeric := 0;
  v_schedule_status text := 'paid';
  v_repayment_state text := 'full';
BEGIN
  SELECT *
  INTO v_repayment
  FROM public.repayments r
  WHERE r.id = p_repayment_id
    AND r.status = 'confirmed'
    AND r.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Idempotency guard: if already synchronized once, do not apply again.
  IF v_repayment.loan_sync_applied_at IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans l
  WHERE l.id = v_repayment.loan_id
    AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_loan.status IN ('pending', 'cancelled', 'written_off') THEN
    RETURN;
  END IF;

  v_effective_payment_date := COALESCE(v_repayment.payment_date, public.get_business_date());
  v_received_amount := GREATEST(0, COALESCE(v_repayment.received_amount, v_repayment.amount, 0));

  IF v_repayment.schedule_id IS NOT NULL THEN
    SELECT
      COALESCE(s.total_amount, 0),
      COALESCE(s.paid_amount, 0)
    INTO
      v_schedule_total_amount,
      v_schedule_paid_amount
    FROM public.repayment_schedules s
    WHERE s.id = v_repayment.schedule_id
      AND s.loan_id = v_repayment.loan_id
    FOR UPDATE;

    IF FOUND THEN
      v_schedule_new_paid_amount := LEAST(
        v_schedule_total_amount,
        v_schedule_paid_amount + v_received_amount
      );

      IF v_schedule_total_amount <= 0 OR v_schedule_new_paid_amount >= (v_schedule_total_amount - 0.01) THEN
        v_schedule_status := 'paid';
        v_repayment_state := 'full';
      ELSE
        v_schedule_status := 'partial';
        v_repayment_state := 'partial';
      END IF;

      UPDATE public.repayment_schedules
      SET
        status = v_schedule_status,
        paid_date = v_effective_payment_date,
        paid_amount = v_schedule_new_paid_amount,
        updated_at = NOW()
      WHERE id = v_repayment.schedule_id
        AND loan_id = v_repayment.loan_id;
    ELSE
      v_repayment_state := CASE
        WHEN v_received_amount < COALESCE(v_repayment.amount, 0) - 0.01 THEN 'partial'
        ELSE COALESCE(NULLIF(trim(v_repayment.payment_state), ''), 'full')
      END;
    END IF;
  ELSE
    v_repayment_state := CASE
      WHEN v_received_amount < COALESCE(v_repayment.amount, 0) - 0.01 THEN 'partial'
      ELSE COALESCE(NULLIF(trim(v_repayment.payment_state), ''), 'full')
    END;
  END IF;

  IF v_repayment_state NOT IN ('full', 'partial') THEN
    v_repayment_state := 'full';
  END IF;

  -- Allocate actual received payment waterfall: penalties -> interest -> principal.
  v_remaining_allocation := v_received_amount;
  v_penalty_paid := LEAST(COALESCE(v_loan.accrued_penalties, 0), v_remaining_allocation);
  v_remaining_allocation := GREATEST(0, v_remaining_allocation - v_penalty_paid);
  v_interest_paid := LEAST(COALESCE(v_loan.outstanding_interest, 0), v_remaining_allocation);
  v_remaining_allocation := GREATEST(0, v_remaining_allocation - v_interest_paid);
  v_principal_paid := LEAST(COALESCE(v_loan.outstanding_principal, 0), v_remaining_allocation);

  v_new_total_paid := COALESCE(v_loan.total_paid, 0) + v_received_amount;
  v_new_principal_paid := COALESCE(v_loan.principal_paid, 0) + v_principal_paid;
  v_new_interest_paid := COALESCE(v_loan.interest_paid, 0) + v_interest_paid;
  v_new_outstanding_principal := GREATEST(0, COALESCE(v_loan.outstanding_principal, 0) - v_principal_paid);
  v_new_outstanding_interest := GREATEST(0, COALESCE(v_loan.outstanding_interest, 0) - v_interest_paid);
  v_new_accrued_penalties := GREATEST(0, COALESCE(v_loan.accrued_penalties, 0) - v_penalty_paid);
  v_new_total_outstanding := v_new_outstanding_principal + v_new_outstanding_interest + v_new_accrued_penalties;
  v_principal_interest_outstanding := v_new_outstanding_principal + v_new_outstanding_interest;

  SELECT
    COUNT(*) FILTER (WHERE s.status = 'paid')::integer,
    COUNT(*) FILTER (WHERE s.status IN ('pending', 'overdue', 'partial'))::integer,
    MIN(s.due_date) FILTER (WHERE s.status IN ('pending', 'overdue', 'partial'))
  INTO
    v_new_payments_made,
    v_new_payments_remaining,
    v_next_payment_date
  FROM public.repayment_schedules s
  WHERE s.loan_id = v_repayment.loan_id;

  IF v_principal_interest_outstanding <= 0
     OR v_loan.contractual_due_date IS NULL
     OR v_effective_payment_date < v_loan.contractual_due_date THEN
    v_remaining_days_overdue := 0;
  ELSE
    v_remaining_days_overdue := GREATEST(
      0,
      floor(
        extract(
          epoch
          FROM (v_effective_payment_date::timestamp - v_loan.contractual_due_date::timestamp)
        ) / 86400
      )::integer
    );
  END IF;

  v_effective_grace_days := COALESCE(v_loan.grace_period_days, 5);
  v_is_fully_paid_by_outstanding := v_new_total_outstanding <= 0.01 AND v_new_accrued_penalties <= 0.01;
  v_is_fully_paid_by_total := v_new_total_paid >= (COALESCE(v_loan.total_paid, 0) + COALESCE(v_loan.total_outstanding, 0) - 0.01);

  v_new_status := v_loan.status;
  v_final_payments_remaining := v_new_payments_remaining;
  v_final_next_payment_date := v_next_payment_date;

  IF v_loan.contractual_due_date IS NOT NULL THEN
    v_grace_period_end_date := (v_loan.contractual_due_date + (v_effective_grace_days || ' days')::INTERVAL)::date;
  END IF;

  IF v_is_fully_paid_by_outstanding OR v_is_fully_paid_by_total THEN
    v_new_status := 'completed';
    v_final_payments_remaining := 0;
    v_final_next_payment_date := NULL;
    v_remaining_days_overdue := 0;
  ELSIF v_loan.status NOT IN ('defaulted', 'written_off', 'cancelled') THEN
    IF v_principal_interest_outstanding <= 0 OR v_loan.contractual_due_date IS NULL OR v_effective_payment_date < v_loan.contractual_due_date THEN
      v_new_status := 'active';
    ELSIF v_remaining_days_overdue < v_effective_grace_days THEN
      v_new_status := 'grace_period';
    ELSE
      v_new_status := 'penalized';
    END IF;
  END IF;

  UPDATE public.repayments
  SET
    payment_state = v_repayment_state,
    principal_amount = v_principal_paid,
    interest_amount = v_interest_paid,
    penalty_amount = v_penalty_paid,
    loan_sync_applied_at = NOW(),
    updated_at = NOW()
  WHERE id = v_repayment.id;

  UPDATE public.loans
  SET
    total_paid = v_new_total_paid,
    principal_paid = v_new_principal_paid,
    interest_paid = v_new_interest_paid,
    outstanding_principal = v_new_outstanding_principal,
    outstanding_interest = v_new_outstanding_interest,
    accrued_penalties = v_new_accrued_penalties,
    total_outstanding = v_new_total_outstanding,
    payments_made = COALESCE(v_new_payments_made, 0),
    payments_remaining = COALESCE(v_final_payments_remaining, 0),
    last_payment_date = v_effective_payment_date,
    next_payment_date = v_final_next_payment_date,
    status = v_new_status,
    days_overdue = v_remaining_days_overdue,
    grace_period_days = v_effective_grace_days,
    grace_period_end_date = CASE
      WHEN v_loan.contractual_due_date IS NOT NULL THEN v_grace_period_end_date
      ELSE grace_period_end_date
    END,
    updated_at = NOW()
  WHERE id = v_repayment.loan_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_repayment(
  p_repayment_id uuid
)
RETURNS public.repayments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_repayment public.repayments%ROWTYPE;
BEGIN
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
    RAISE EXCEPTION 'User is not allowed to confirm repayments';
  END IF;

  UPDATE public.repayments
  SET
    status = 'confirmed',
    confirmed_by_user_id = v_actor,
    updated_at = NOW()
  WHERE id = p_repayment_id
    AND deleted_at IS NULL
    AND status <> 'confirmed'
  RETURNING * INTO v_repayment;

  IF NOT FOUND THEN
    SELECT *
    INTO v_repayment
    FROM public.repayments r
    WHERE r.id = p_repayment_id
      AND r.deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Repayment not found';
    END IF;

    IF v_repayment.status <> 'confirmed' THEN
      RAISE EXCEPTION 'Repayment is not in confirmable state';
    END IF;

    RETURN v_repayment;
  END IF;

  PERFORM public.sync_loan_from_confirmed_repayment(v_repayment.id);

  SELECT *
  INTO v_repayment
  FROM public.repayments r
  WHERE r.id = p_repayment_id;

  RETURN v_repayment;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_loan_from_confirmed_repayment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_loan_from_confirmed_repayment(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_repayment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_repayment(uuid) TO authenticated;
