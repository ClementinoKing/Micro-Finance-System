-- Accurate repayment schedule calculator (monthly-rate based)
-- Supports simple_compound, true_compound, reducing_balance
CREATE OR REPLACE FUNCTION public.generate_repayment_schedule(
  p_principal numeric,
  p_interest_rate numeric,
  p_term_months integer,
  p_start_date date,
  p_repayment_start_delay_days integer DEFAULT 0,
  p_interest_method text DEFAULT 'simple_compound',
  p_total_interest_override numeric DEFAULT NULL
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
  v_monthly_rate numeric;
  v_total_payment numeric := 0;
  v_total_interest_exact numeric := 0;
  v_remaining_principal_exact numeric;
  v_paid_principal_rounded numeric := 0;
  v_paid_interest_rounded numeric := 0;
  v_interest_exact numeric := 0;
  v_principal_exact numeric := 0;
  v_due_date date;
  v_principal_equal_exact numeric := 0;
  v_interest_equal_exact numeric := 0;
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

  -- Product interest_rate is a monthly percentage (e.g. 4.5 means 4.5% per month).
  v_monthly_rate := greatest(coalesce(p_interest_rate, 0), 0) / 100.0;
  v_remaining_principal_exact := p_principal;

  IF p_total_interest_override IS NOT NULL THEN
    v_total_interest_exact := greatest(p_total_interest_override, 0);
    v_principal_equal_exact := p_principal / p_term_months;
    v_interest_equal_exact := v_total_interest_exact / p_term_months;
    v_total_payment := v_principal_equal_exact + v_interest_equal_exact;
  ELSE
    IF v_method = 'simple_compound' THEN
      v_total_interest_exact := p_principal * v_monthly_rate * p_term_months;
      v_total_payment := (p_principal + v_total_interest_exact) / p_term_months;
    ELSE
      IF v_monthly_rate = 0 THEN
        v_total_payment := p_principal / p_term_months;
        v_total_interest_exact := 0;
      ELSE
        v_total_payment := p_principal
          * (v_monthly_rate * power(1 + v_monthly_rate, p_term_months))
          / (power(1 + v_monthly_rate, p_term_months) - 1);
        v_total_interest_exact := (v_total_payment * p_term_months) - p_principal;
      END IF;
    END IF;
  END IF;

  FOR payment_number IN 1..p_term_months LOOP
    v_due_date := (
      p_start_date
      + make_interval(days => greatest(coalesce(p_repayment_start_delay_days, 0), 0))
      + make_interval(months => payment_number)
    )::date;

    IF payment_number < p_term_months THEN
      IF p_total_interest_override IS NOT NULL THEN
        v_principal_exact := v_principal_equal_exact;
        v_interest_exact := v_interest_equal_exact;
      ELSE
        IF v_method = 'simple_compound' THEN
          v_interest_exact := p_principal * v_monthly_rate;
        ELSE
          v_interest_exact := v_remaining_principal_exact * v_monthly_rate;
        END IF;
        v_principal_exact := greatest(0, v_total_payment - v_interest_exact);
      END IF;

      principal_amount := round(v_principal_exact, 2);
      interest_amount := round(v_interest_exact, 2);
    ELSE
      -- Last installment true-up to ensure exact closure after rounding.
      principal_amount := round(greatest(0, p_principal - v_paid_principal_rounded), 2);
      interest_amount := round(greatest(0, v_total_interest_exact - v_paid_interest_rounded), 2);
    END IF;

    total_amount := round(principal_amount + interest_amount, 2);

    v_paid_principal_rounded := v_paid_principal_rounded + principal_amount;
    v_paid_interest_rounded := v_paid_interest_rounded + interest_amount;

    v_remaining_principal_exact := greatest(0, p_principal - v_paid_principal_rounded);
    balance_after_payment := round(v_remaining_principal_exact, 2);
    due_date := v_due_date;

    RETURN NEXT;
  END LOOP;

  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_repayment_schedule(numeric, numeric, integer, date, integer, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_repayment_schedule(numeric, numeric, integer, date, integer, text, numeric) TO authenticated;
