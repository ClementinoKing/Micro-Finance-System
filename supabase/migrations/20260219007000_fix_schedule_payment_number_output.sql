-- Fix NULL payment_number from schedule table-returning functions.
-- Root cause: loop variable name shadowed RETURNS TABLE output column name.

CREATE OR REPLACE FUNCTION public.calculate_repayment_schedule(
  p_principal numeric,
  p_interest_rate numeric,
  p_term_months integer,
  p_interest_method character varying,
  p_repayment_start_delay integer,
  p_start_date date
)
RETURNS TABLE (
  payment_number integer,
  due_date date,
  principal_amount numeric,
  interest_amount numeric,
  total_amount numeric,
  balance_after_payment numeric
)
LANGUAGE plpgsql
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
  v_idx integer;
BEGIN
  IF p_principal IS NULL OR p_principal < 0 THEN
    RAISE EXCEPTION 'Invalid principal amount: %', p_principal;
  END IF;

  IF p_term_months IS NULL OR p_term_months <= 0 THEN
    RAISE EXCEPTION 'Term months must be greater than zero';
  END IF;

  IF p_start_date IS NULL THEN
    RAISE EXCEPTION 'Start date is required';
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

  FOR v_idx IN 0..(p_term_months - 1) LOOP
    payment_number := v_idx + 1;
    due_date := (
      p_start_date
      + make_interval(months => greatest(coalesce(p_repayment_start_delay, 0), 0) + v_idx)
    )::date;

    IF payment_number < p_term_months THEN
      IF v_method = 'simple_compound' THEN
        v_interest_exact := p_principal * v_rate_per_term;
      ELSE
        v_interest_exact := v_remaining_principal_exact * v_rate_per_term;
      END IF;

      v_principal_exact := greatest(0, v_total_payment - v_interest_exact);
      principal_amount := round(v_principal_exact, 2);
      interest_amount := round(v_interest_exact, 2);
    ELSE
      principal_amount := round(greatest(0, p_principal - v_paid_principal_rounded), 2);
      interest_amount := round(greatest(0, v_total_interest_exact - v_paid_interest_rounded), 2);
    END IF;

    total_amount := round(principal_amount + interest_amount, 2);

    v_paid_principal_rounded := v_paid_principal_rounded + principal_amount;
    v_paid_interest_rounded := v_paid_interest_rounded + interest_amount;

    v_remaining_principal_exact := greatest(0, p_principal - v_paid_principal_rounded);
    balance_after_payment := round(v_remaining_principal_exact, 2);

    RETURN NEXT;
  END LOOP;

  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_repayment_schedule(
  p_principal numeric,
  p_interest_rate numeric,
  p_term_months integer,
  p_start_date date,
  p_repayment_start_delay_days integer DEFAULT 0,
  p_interest_method text DEFAULT 'simple_compound'
)
RETURNS TABLE(
  payment_number integer,
  due_date date,
  principal_amount numeric,
  interest_amount numeric,
  total_amount numeric,
  balance_after_payment numeric
)
LANGUAGE plpgsql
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
  v_idx integer;
BEGIN
  IF p_principal IS NULL OR p_principal < 0 THEN
    RAISE EXCEPTION 'Invalid principal amount: %', p_principal;
  END IF;

  IF p_term_months IS NULL OR p_term_months <= 0 THEN
    RAISE EXCEPTION 'Term months must be greater than zero';
  END IF;

  IF p_start_date IS NULL THEN
    RAISE EXCEPTION 'Start date is required';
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

  FOR v_idx IN 0..(p_term_months - 1) LOOP
    payment_number := v_idx + 1;
    due_date := (
      p_start_date
      + make_interval(days => greatest(coalesce(p_repayment_start_delay_days, 0), 0))
      + make_interval(months => payment_number)
    )::date;

    IF payment_number < p_term_months THEN
      IF v_method = 'simple_compound' THEN
        v_interest_exact := p_principal * v_rate_per_term;
      ELSE
        v_interest_exact := v_remaining_principal_exact * v_rate_per_term;
      END IF;
      v_principal_exact := greatest(0, v_total_payment - v_interest_exact);

      principal_amount := round(v_principal_exact, 2);
      interest_amount := round(v_interest_exact, 2);
    ELSE
      principal_amount := round(greatest(0, p_principal - v_paid_principal_rounded), 2);
      interest_amount := round(greatest(0, v_total_interest_exact - v_paid_interest_rounded), 2);
    END IF;

    total_amount := round(principal_amount + interest_amount, 2);

    v_paid_principal_rounded := v_paid_principal_rounded + principal_amount;
    v_paid_interest_rounded := v_paid_interest_rounded + interest_amount;

    v_remaining_principal_exact := greatest(0, p_principal - v_paid_principal_rounded);
    balance_after_payment := round(v_remaining_principal_exact, 2);

    RETURN NEXT;
  END LOOP;

  RETURN;
END;
$$;
