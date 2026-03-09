-- Strict reducing-balance monthly compounding alignment.
-- Canonical rule:
--   penalty_this_month = previous_total_outstanding * monthly_penalty_rate
--   new_total_outstanding = previous_total_outstanding + penalty_this_month

DO $$
BEGIN
  IF to_regprocedure('public.evaluate_loans_daily_base()') IS NULL
     AND to_regprocedure('public.evaluate_loans_daily()') IS NOT NULL THEN
    ALTER FUNCTION public.evaluate_loans_daily() RENAME TO evaluate_loans_daily_base;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.reconcile_reducing_balance_penalty_totals(
  p_business_date date DEFAULT public.get_business_date()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  WITH penalty_totals AS (
    SELECT
      pa.loan_id,
      COALESCE(SUM(pa.penalty_amount), 0)::numeric(15, 2) AS accrued_penalties
    FROM public.penalty_accruals pa
    WHERE pa.accrual_date <= p_business_date
    GROUP BY pa.loan_id
  ),
  latest_penalty_row AS (
    SELECT DISTINCT ON (pa.loan_id)
      pa.loan_id,
      COALESCE(pa.outstanding_balance, 0)::numeric(15, 2) AS latest_base,
      COALESCE(pa.penalty_amount, 0)::numeric(15, 2) AS latest_penalty
    FROM public.penalty_accruals pa
    WHERE pa.accrual_date <= p_business_date
    ORDER BY pa.loan_id, pa.accrual_date DESC, pa.created_at DESC
  ),
  recalculated AS (
    SELECT
      l.id AS loan_id,
      COALESCE(pt.accrued_penalties, 0)::numeric(15, 2) AS accrued_penalties,
      ROUND(
        COALESCE(
          lpr.latest_base + lpr.latest_penalty,
          COALESCE(l.outstanding_principal, 0) + COALESCE(l.outstanding_interest, 0)
        ),
        2
      )::numeric(15, 2) AS total_outstanding
    FROM public.loans l
    LEFT JOIN penalty_totals pt ON pt.loan_id = l.id
    LEFT JOIN latest_penalty_row lpr ON lpr.loan_id = l.id
    WHERE l.deleted_at IS NULL
      AND l.interest_method = 'reducing_balance'
  )
  UPDATE public.loans l
  SET
    accrued_penalties = r.accrued_penalties,
    total_outstanding = r.total_outstanding,
    updated_at = NOW()
  FROM recalculated r
  WHERE l.id = r.loan_id
    AND (
      COALESCE(l.accrued_penalties, 0) <> r.accrued_penalties
      OR COALESCE(l.total_outstanding, 0) <> r.total_outstanding
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.accrue_reducing_balance_penalties_monthly(
  p_business_date date DEFAULT public.get_business_date()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_month date := date_trunc('month', p_business_date)::date;
  v_rows_affected integer := 0;

  v_loan RECORD;
  v_start_month date;
  v_end_month date;
  v_month date;
  v_eval_date date;

  v_seed_total numeric(15, 2);
  v_running_total numeric(15, 2);
  v_penalty_amount numeric(15, 2);
  v_days_past_due integer;
  v_deleted integer;
BEGIN
  FOR v_loan IN
    SELECT
      l.id AS loan_id,
      l.contractual_due_date,
      COALESCE(lp.penalty_rate, l.penalty_rate, 0)::numeric(15, 4) AS effective_penalty_rate,
      GREATEST(COALESCE(lp.grace_period_days, l.grace_period_days, 0), 0)::integer AS effective_grace_days,
      GREATEST(COALESCE(l.outstanding_principal, 0) + COALESCE(l.outstanding_interest, 0), 0)::numeric(15, 2) AS principal_interest_outstanding
    FROM public.loans l
    LEFT JOIN public.loan_products lp ON lp.id = l.product_id
    WHERE l.deleted_at IS NULL
      AND l.interest_method = 'reducing_balance'
      AND COALESCE(lp.penalty_rate, l.penalty_rate, 0) > 0
      AND l.contractual_due_date IS NOT NULL
  LOOP
    -- Policy: accrue only after grace using days-past-due relative to contractual due date.
    IF p_business_date < (v_loan.contractual_due_date + v_loan.effective_grace_days) THEN
      CONTINUE;
    END IF;

    v_start_month := date_trunc('month', (v_loan.contractual_due_date + v_loan.effective_grace_days))::date;
    v_end_month := v_business_month;

    IF v_start_month > v_end_month THEN
      CONTINUE;
    END IF;

    -- Seed from month before window when available: base + penalty = prior month total outstanding.
    SELECT ROUND(COALESCE(pa.outstanding_balance, 0) + COALESCE(pa.penalty_amount, 0), 2)::numeric(15, 2)
    INTO v_seed_total
    FROM public.penalty_accruals pa
    WHERE pa.loan_id = v_loan.loan_id
      AND pa.accrual_date < v_start_month
    ORDER BY pa.accrual_date DESC, pa.created_at DESC
    LIMIT 1;

    -- Fallback: if window has historical rows only, use first window row base as deterministic anchor.
    IF v_seed_total IS NULL THEN
      SELECT ROUND(COALESCE(pa.outstanding_balance, 0), 2)::numeric(15, 2)
      INTO v_seed_total
      FROM public.penalty_accruals pa
      WHERE pa.loan_id = v_loan.loan_id
        AND pa.accrual_date >= v_start_month
        AND pa.accrual_date <= p_business_date
      ORDER BY pa.accrual_date ASC, pa.created_at ASC
      LIMIT 1;
    END IF;

    -- Final fallback: principal + interest outstanding.
    IF v_seed_total IS NULL THEN
      v_seed_total := ROUND(COALESCE(v_loan.principal_interest_outstanding, 0), 2)::numeric(15, 2);
    END IF;

    IF v_seed_total <= 0 THEN
      CONTINUE;
    END IF;

    v_running_total := v_seed_total;
    v_month := v_start_month;

    WHILE v_month <= v_end_month LOOP
      v_eval_date := LEAST(
        p_business_date,
        (v_month + INTERVAL '1 month - 1 day')::date
      );
      v_days_past_due := GREATEST(v_eval_date - v_loan.contractual_due_date, 0);

      IF v_days_past_due >= v_loan.effective_grace_days THEN
        v_penalty_amount := ROUND(v_running_total * (v_loan.effective_penalty_rate / 100.0), 2)::numeric(15, 2);

        IF v_penalty_amount > 0 THEN
          -- Recompute & Update policy: replace any existing row(s) in this accrual month.
          DELETE FROM public.penalty_accruals pa
          WHERE pa.loan_id = v_loan.loan_id
            AND date_trunc('month', pa.accrual_date) = v_month;
          GET DIAGNOSTICS v_deleted = ROW_COUNT;

          INSERT INTO public.penalty_accruals (
            loan_id,
            accrual_date,
            outstanding_balance,
            penalty_rate,
            penalty_amount,
            days_past_due
          ) VALUES (
            v_loan.loan_id,
            v_month,
            ROUND(v_running_total, 2)::numeric(15, 2),
            v_loan.effective_penalty_rate,
            v_penalty_amount,
            v_days_past_due
          );

          v_rows_affected := v_rows_affected + 1;
          v_running_total := ROUND(v_running_total + v_penalty_amount, 2)::numeric(15, 2);
        END IF;
      END IF;

      v_month := (v_month + INTERVAL '1 month')::date;
    END LOOP;
  END LOOP;

  RETURN v_rows_affected;
END;
$$;

CREATE OR REPLACE FUNCTION public.evaluate_loans_daily()
RETURNS TABLE (
  loans_processed INTEGER,
  status_changes INTEGER,
  penalty_accruals INTEGER,
  notices_generated INTEGER,
  threshold_flags INTEGER,
  errors TEXT[]
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_result RECORD;
  v_monthly_rows INTEGER := 0;
BEGIN
  IF to_regprocedure('public.evaluate_loans_daily_base()') IS NULL THEN
    RAISE EXCEPTION 'evaluate_loans_daily_base() not found';
  END IF;

  SELECT *
  INTO v_result
  FROM public.evaluate_loans_daily_base();

  v_monthly_rows := COALESCE(public.accrue_reducing_balance_penalties_monthly(public.get_business_date()), 0);

  PERFORM public.reconcile_reducing_balance_penalty_totals(public.get_business_date());

  RETURN QUERY
  SELECT
    COALESCE(v_result.loans_processed, 0),
    COALESCE(v_result.status_changes, 0),
    COALESCE(v_result.penalty_accruals, 0) + v_monthly_rows,
    COALESCE(v_result.notices_generated, 0),
    COALESCE(v_result.threshold_flags, 0),
    COALESCE(v_result.errors, ARRAY[]::TEXT[]);
END;
$$;

COMMENT ON FUNCTION public.evaluate_loans_daily() IS
'Daily evaluation wrapper. Runs base evaluator, recomputes reducing-balance monthly compounded penalties (base before penalty + monthly penalty), then reconciles total_outstanding as latest_base + latest_penalty as-of business date.';

-- Diagnostics query for post-deploy verification on specific loans.
-- SELECT
--   l.id,
--   l.total_outstanding,
--   ROUND(COALESCE(latest.outstanding_balance, 0) + COALESCE(latest.penalty_amount, 0), 2) AS latest_base_plus_latest_penalty,
--   ROUND(COALESCE(l.outstanding_principal, 0) + COALESCE(l.outstanding_interest, 0) + COALESCE(l.accrued_penalties, 0), 2) AS principal_interest_plus_accrued
-- FROM public.loans l
-- LEFT JOIN LATERAL (
--   SELECT pa.outstanding_balance, pa.penalty_amount
--   FROM public.penalty_accruals pa
--   WHERE pa.loan_id = l.id
--     AND pa.accrual_date <= public.get_business_date()
--   ORDER BY pa.accrual_date DESC, pa.created_at DESC
--   LIMIT 1
-- ) latest ON TRUE
-- WHERE l.interest_method = 'reducing_balance';
