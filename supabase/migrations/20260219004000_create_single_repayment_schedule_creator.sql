-- Single source of truth for schedule creation.
-- Drops legacy schedule calculators and creates one writer RPC.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT n.nspname AS schema_name, p.proname AS fn_name, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('calculate_repayment_schedule', 'generate_repayment_schedule', 'create_repayment_schedule')
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %I.%I(%s);', r.schema_name, r.fn_name, r.args);
  END LOOP;
END $$;

CREATE FUNCTION public.create_repayment_schedule(
  p_loan_id uuid,
  p_principal numeric,
  p_interest_rate numeric,
  p_term_months integer,
  p_first_due_date date,
  p_interest_method text DEFAULT 'simple_compound',
  p_repayment_start_delay_days integer DEFAULT 0,
  p_payment_number_offset integer DEFAULT 0,
  p_replace_unpaid boolean DEFAULT false
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_method text;
  v_rate_per_term numeric;
  v_total_payment numeric := 0;
  v_total_interest_exact numeric := 0;
  v_remaining_principal_exact numeric;
  v_paid_principal_rounded numeric := 0;
  v_paid_interest_rounded numeric := 0;
  v_interest_exact numeric := 0;
  v_principal_exact numeric := 0;
  v_due_date date;
  v_payment_number integer;
  v_idx integer;
  v_inserted integer := 0;
  v_row_count integer := 0;
BEGIN
  IF p_loan_id IS NULL THEN
    RAISE EXCEPTION 'Loan id is required';
  END IF;

  IF p_principal IS NULL OR p_principal < 0 THEN
    RAISE EXCEPTION 'Invalid principal amount: %', p_principal;
  END IF;

  IF p_term_months IS NULL OR p_term_months <= 0 THEN
    RAISE EXCEPTION 'Term months must be greater than zero';
  END IF;

  IF p_first_due_date IS NULL THEN
    RAISE EXCEPTION 'First due date is required';
  END IF;

  v_method := lower(coalesce(p_interest_method, 'simple_compound'));
  IF v_method NOT IN ('simple_compound', 'true_compound', 'reducing_balance') THEN
    v_method := 'simple_compound';
  END IF;

  v_rate_per_term := greatest(coalesce(p_interest_rate, 0), 0) / 100.0;
  v_remaining_principal_exact := p_principal;

  IF v_method = 'simple_compound' THEN
    v_total_interest_exact := p_principal * v_rate_per_term * p_term_months;
    v_total_payment := (p_principal + v_total_interest_exact) / p_term_months;
  ELSE
    IF v_rate_per_term = 0 THEN
      v_total_payment := p_principal / p_term_months;
      v_total_interest_exact := 0;
    ELSE
      v_total_payment := p_principal
        * (v_rate_per_term * power(1 + v_rate_per_term, p_term_months))
        / (power(1 + v_rate_per_term, p_term_months) - 1);
      v_total_interest_exact := (v_total_payment * p_term_months) - p_principal;
    END IF;
  END IF;

  IF coalesce(p_replace_unpaid, false) THEN
    DELETE FROM public.repayment_schedules
    WHERE loan_id = p_loan_id
      AND status IN ('pending', 'overdue', 'partial');
  END IF;

  FOR v_idx IN 0..(p_term_months - 1) LOOP
    v_payment_number := greatest(0, coalesce(p_payment_number_offset, 0)) + v_idx + 1;
    v_due_date := (
      p_first_due_date
      + make_interval(days => greatest(coalesce(p_repayment_start_delay_days, 0), 0))
      + make_interval(months => v_idx)
    )::date;

    IF v_idx < (p_term_months - 1) THEN
      IF v_method = 'simple_compound' THEN
        v_interest_exact := p_principal * v_rate_per_term;
      ELSE
        v_interest_exact := v_remaining_principal_exact * v_rate_per_term;
      END IF;
      v_principal_exact := greatest(0, v_total_payment - v_interest_exact);
    ELSE
      v_principal_exact := greatest(0, p_principal - v_paid_principal_rounded);
      v_interest_exact := greatest(0, v_total_interest_exact - v_paid_interest_rounded);
    END IF;

    INSERT INTO public.repayment_schedules (
      loan_id,
      payment_number,
      due_date,
      principal_amount,
      interest_amount,
      total_amount,
      balance_after_payment,
      status,
      paid_date,
      paid_amount,
      penalty_amount
    )
    VALUES (
      p_loan_id,
      v_payment_number,
      v_due_date,
      round(v_principal_exact, 2),
      round(v_interest_exact, 2),
      round(v_principal_exact + v_interest_exact, 2),
      round(greatest(0, p_principal - (v_paid_principal_rounded + round(v_principal_exact, 2))), 2),
      'pending',
      NULL,
      0,
      0
    )
    ON CONFLICT (loan_id, payment_number) DO NOTHING;

    GET DIAGNOSTICS v_row_count = ROW_COUNT;
    v_inserted := v_inserted + v_row_count;

    v_paid_principal_rounded := v_paid_principal_rounded + round(v_principal_exact, 2);
    v_paid_interest_rounded := v_paid_interest_rounded + round(v_interest_exact, 2);
    v_remaining_principal_exact := greatest(0, p_principal - v_paid_principal_rounded);
  END LOOP;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.create_repayment_schedule(uuid, numeric, numeric, integer, date, text, integer, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_repayment_schedule(uuid, numeric, numeric, integer, date, text, integer, integer, boolean) TO authenticated;
