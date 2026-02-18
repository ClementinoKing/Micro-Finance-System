-- Revert to admin confirmation workflow for repayments.
-- 1) Remove automatic trigger-based sync.
-- 2) Ensure process_repayment creates pending repayments.
-- 3) Add explicit confirm_repayment RPC that confirms and synchronizes loan state.

DROP TRIGGER IF EXISTS trg_sync_loan_on_repayment_confirmed ON public.repayments;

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

  SELECT *
  INTO v_repayment
  FROM public.repayments r
  WHERE r.id = p_repayment_id
    AND r.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repayment not found';
  END IF;

  IF v_repayment.status = 'confirmed' THEN
    RETURN v_repayment;
  END IF;

  UPDATE public.repayments
  SET
    status = 'confirmed',
    confirmed_by_user_id = v_actor,
    updated_at = NOW()
  WHERE id = p_repayment_id
  RETURNING * INTO v_repayment;

  PERFORM public.sync_loan_from_confirmed_repayment(v_repayment.id);

  RETURN v_repayment;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_repayment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_repayment(uuid) TO authenticated;
