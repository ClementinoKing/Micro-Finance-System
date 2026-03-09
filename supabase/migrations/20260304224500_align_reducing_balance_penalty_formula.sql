-- Align monthly penalty reconciliation to a strict reducing-balance rule.
-- Rule:
--   total_outstanding = latest penalty outstanding_balance + accrued_penalties
-- for reducing-balance loans.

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
  latest_penalty_base AS (
    SELECT DISTINCT ON (pa.loan_id)
      pa.loan_id,
      COALESCE(pa.outstanding_balance, 0)::numeric(15, 2) AS outstanding_balance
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
          lpb.outstanding_balance,
          COALESCE(l.outstanding_principal, 0) + COALESCE(l.outstanding_interest, 0)
        ) + COALESCE(pt.accrued_penalties, 0),
        2
      )::numeric(15, 2) AS total_outstanding
    FROM public.loans l
    LEFT JOIN penalty_totals pt ON pt.loan_id = l.id
    LEFT JOIN latest_penalty_base lpb ON lpb.loan_id = l.id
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
BEGIN
  IF to_regprocedure('public.evaluate_loans_daily_base()') IS NULL THEN
    RAISE EXCEPTION 'evaluate_loans_daily_base() not found';
  END IF;

  SELECT *
  INTO v_result
  FROM public.evaluate_loans_daily_base();

  PERFORM public.reconcile_reducing_balance_penalty_totals(public.get_business_date());

  RETURN QUERY
  SELECT
    COALESCE(v_result.loans_processed, 0),
    COALESCE(v_result.status_changes, 0),
    COALESCE(v_result.penalty_accruals, 0),
    COALESCE(v_result.notices_generated, 0),
    COALESCE(v_result.threshold_flags, 0),
    COALESCE(v_result.errors, ARRAY[]::TEXT[]);
END;
$$;

COMMENT ON FUNCTION public.evaluate_loans_daily() IS
'Daily evaluation wrapper. Runs base evaluator then reconciles reducing-balance loan totals using strict formula: total_outstanding = latest penalty outstanding_balance + accrued_penalties.';
