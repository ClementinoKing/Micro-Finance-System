-- Align repayment lifecycle logic with simulation business date
-- and use outstanding_interest as source-of-truth for interest settlement.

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
    p_payment_date := public.get_business_date();
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin')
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
    'pending',
    v_actor,
    NULLIF(trim(p_notes), '')
  )
  RETURNING * INTO v_repayment;

  RETURN v_repayment;
END;
$$;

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
  v_penalty_paid numeric := 0;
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
  v_oldest_past_due_date date := NULL;
  v_remaining_days_overdue integer := 0;
  v_effective_grace_days integer := 5;
  v_new_status text;
  v_is_fully_paid_by_outstanding boolean := false;
  v_is_fully_paid_by_total boolean := false;
  v_effective_payment_date date;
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

  IF v_repayment.schedule_id IS NOT NULL THEN
    UPDATE public.repayment_schedules
    SET
      status = 'paid',
      paid_date = v_effective_payment_date,
      paid_amount = COALESCE(v_repayment.amount, 0),
      updated_at = NOW()
    WHERE id = v_repayment.schedule_id
      AND loan_id = v_repayment.loan_id;
  END IF;

  v_penalty_paid := LEAST(COALESCE(v_loan.accrued_penalties, 0), COALESCE(v_repayment.penalty_amount, 0));

  v_new_total_paid := COALESCE(v_loan.total_paid, 0) + COALESCE(v_repayment.amount, 0);
  v_new_principal_paid := COALESCE(v_loan.principal_paid, 0) + COALESCE(v_repayment.principal_amount, 0);
  v_new_interest_paid := COALESCE(v_loan.interest_paid, 0) + COALESCE(v_repayment.interest_amount, 0);
  v_new_outstanding_principal := GREATEST(0, COALESCE(v_loan.outstanding_principal, 0) - COALESCE(v_repayment.principal_amount, 0));
  v_new_outstanding_interest := GREATEST(0, COALESCE(v_loan.outstanding_interest, 0) - COALESCE(v_repayment.interest_amount, 0));
  v_new_accrued_penalties := GREATEST(0, COALESCE(v_loan.accrued_penalties, 0) - v_penalty_paid);
  v_new_total_outstanding := v_new_outstanding_principal + v_new_outstanding_interest + v_new_accrued_penalties;

  v_new_payments_made := COALESCE(v_loan.payments_made, 0) + 1;
  v_new_payments_remaining := GREATEST(0, COALESCE(v_loan.payments_remaining, 0) - 1);

  IF v_new_payments_remaining > 0 THEN
    SELECT s.due_date
    INTO v_next_payment_date
    FROM public.repayment_schedules s
    WHERE s.loan_id = v_repayment.loan_id
      AND s.status IN ('pending', 'overdue', 'partial')
    ORDER BY s.due_date ASC
    LIMIT 1;
  END IF;

  SELECT s.due_date
  INTO v_oldest_past_due_date
  FROM public.repayment_schedules s
  WHERE s.loan_id = v_repayment.loan_id
    AND s.status IN ('pending', 'overdue', 'partial')
    AND s.due_date < v_effective_payment_date
  ORDER BY s.due_date ASC
  LIMIT 1;

  IF v_oldest_past_due_date IS NOT NULL THEN
    v_remaining_days_overdue := GREATEST(
      0,
      floor(
        extract(
          epoch
          FROM (v_effective_payment_date::timestamp - v_oldest_past_due_date::timestamp)
        ) / 86400
      )::integer
    );
  ELSE
    v_remaining_days_overdue := 0;
  END IF;

  v_effective_grace_days := COALESCE(v_loan.grace_period_days, 5);
  v_is_fully_paid_by_outstanding := v_new_total_outstanding <= 0.01 AND v_new_accrued_penalties <= 0.01;
  v_is_fully_paid_by_total := v_new_total_paid >= (COALESCE(v_loan.total_paid, 0) + COALESCE(v_loan.total_outstanding, 0) - 0.01);

  v_new_status := v_loan.status;
  v_final_payments_remaining := v_new_payments_remaining;
  v_final_next_payment_date := v_next_payment_date;

  IF v_is_fully_paid_by_outstanding OR v_is_fully_paid_by_total THEN
    v_new_status := 'completed';
    v_final_payments_remaining := 0;
    v_final_next_payment_date := NULL;
    v_remaining_days_overdue := 0;
  ELSIF v_loan.status NOT IN ('defaulted', 'written_off', 'cancelled') THEN
    IF v_remaining_days_overdue <= 0 THEN
      v_new_status := 'active';
    ELSIF v_remaining_days_overdue <= v_effective_grace_days THEN
      v_new_status := 'grace_period';
    ELSE
      v_new_status := 'penalized';
    END IF;
  END IF;

  UPDATE public.loans
  SET
    total_paid = v_new_total_paid,
    principal_paid = v_new_principal_paid,
    interest_paid = v_new_interest_paid,
    outstanding_principal = v_new_outstanding_principal,
    outstanding_interest = v_new_outstanding_interest,
    accrued_penalties = v_new_accrued_penalties,
    total_outstanding = v_new_total_outstanding,
    payments_made = v_new_payments_made,
    payments_remaining = v_final_payments_remaining,
    last_payment_date = v_effective_payment_date,
    next_payment_date = v_final_next_payment_date,
    status = v_new_status,
    days_overdue = v_remaining_days_overdue,
    updated_at = NOW()
  WHERE id = v_repayment.loan_id;
END;
$$;

REVOKE ALL ON FUNCTION public.process_repayment(
  uuid,
  uuid,
  date,
  numeric,
  numeric,
  numeric,
  numeric,
  text,
  text,
  text,
  text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_repayment(
  uuid,
  uuid,
  date,
  numeric,
  numeric,
  numeric,
  numeric,
  text,
  text,
  text,
  text
) TO authenticated;

REVOKE ALL ON FUNCTION public.sync_loan_from_confirmed_repayment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_loan_from_confirmed_repayment(uuid) TO authenticated;
