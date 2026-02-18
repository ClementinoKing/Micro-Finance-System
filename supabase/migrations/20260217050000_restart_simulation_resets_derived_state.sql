-- Reset simulation-derived operational state so Restart Simulation also resets
-- Loans/Collections/Penalties to the selected restart date baseline.

CREATE OR REPLACE FUNCTION public.reset_simulation_derived_state(p_restart_date date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_repayments integer := 0;
  v_reset_schedules integer := 0;
  v_deleted_penalties integer := 0;
  v_deleted_notices integer := 0;
  v_recomputed_loans integer := 0;
BEGIN
  IF p_restart_date IS NULL THEN
    RAISE EXCEPTION 'p_restart_date is required';
  END IF;

  -- Full repayment reset for loans: remove repayments and rebuild schedule state from restart date.
  WITH target_loans AS (
    SELECT id
    FROM public.loans
    WHERE deleted_at IS NULL
  ),
  delete_repayments AS (
    DELETE FROM public.repayments r
    USING target_loans tl
    WHERE r.loan_id = tl.id
      AND r.deleted_at IS NULL
    RETURNING r.id
  ),
  reset_schedules AS (
    UPDATE public.repayment_schedules rs
    SET
      status = CASE WHEN rs.due_date < p_restart_date THEN 'overdue' ELSE 'pending' END,
      paid_date = NULL,
      paid_amount = 0,
      updated_at = NOW()
    FROM target_loans tl
    WHERE rs.loan_id = tl.id
    RETURNING rs.id
  )
  SELECT
    COALESCE((SELECT COUNT(*) FROM delete_repayments), 0),
    COALESCE((SELECT COUNT(*) FROM reset_schedules), 0)
  INTO v_deleted_repayments, v_reset_schedules;

  -- Remove simulated penalties/notices from restart date onward.
  DELETE FROM public.penalty_accruals
  WHERE accrual_date >= p_restart_date;
  GET DIAGNOSTICS v_deleted_penalties = ROW_COUNT;

  DELETE FROM public.loan_notices
  WHERE notice_type IN ('initial', 'final_7day')
    AND notice_date >= p_restart_date;
  GET DIAGNOSTICS v_deleted_notices = ROW_COUNT;

  -- Recompute loan aggregates and statuses from current factual tables.
  WITH repayment_totals AS (
    SELECT
      loan_id,
      COALESCE(SUM(amount), 0)::numeric AS total_paid,
      COALESCE(SUM(principal_amount), 0)::numeric AS principal_paid,
      COALESCE(SUM(interest_amount), 0)::numeric AS interest_paid,
      MAX(payment_date) AS last_payment_date
    FROM public.repayments
    WHERE deleted_at IS NULL
      AND status = 'confirmed'
    GROUP BY loan_id
  ),
  penalty_totals AS (
    SELECT
      loan_id,
      COALESCE(SUM(penalty_amount), 0)::numeric AS accrued_penalties
    FROM public.penalty_accruals
    GROUP BY loan_id
  ),
  schedule_stats AS (
    SELECT
      loan_id,
      COUNT(*) FILTER (WHERE status = 'paid')::integer AS payments_made,
      MIN(due_date) FILTER (WHERE status IN ('pending', 'overdue', 'partial')) AS next_payment_date,
      MIN(due_date) FILTER (WHERE due_date < p_restart_date AND status IN ('pending', 'overdue', 'partial')) AS oldest_overdue_due_date
    FROM public.repayment_schedules
    GROUP BY loan_id
  ),
  recalc AS (
    SELECT
      l.id,
      l.status AS current_status,
      COALESCE(rt.total_paid, 0)::numeric AS total_paid,
      COALESCE(rt.principal_paid, 0)::numeric AS principal_paid,
      COALESCE(rt.interest_paid, 0)::numeric AS interest_paid,
      GREATEST(COALESCE(l.principal_amount, 0) - COALESCE(rt.principal_paid, 0), 0)::numeric AS outstanding_principal,
      GREATEST(COALESCE(l.total_interest, 0) - COALESCE(rt.interest_paid, 0), 0)::numeric AS outstanding_interest,
      COALESCE(pt.accrued_penalties, 0)::numeric AS accrued_penalties,
      COALESCE(ss.payments_made, 0)::integer AS payments_made,
      GREATEST(COALESCE(l.term_months, 0) - COALESCE(ss.payments_made, 0), 0)::integer AS payments_remaining,
      rt.last_payment_date,
      ss.next_payment_date,
      COALESCE(
        GREATEST((p_restart_date - ss.oldest_overdue_due_date)::integer, 0),
        0
      )::integer AS days_overdue,
      COALESCE(l.grace_period_days, 5)::integer AS grace_days
    FROM public.loans l
    LEFT JOIN repayment_totals rt ON rt.loan_id = l.id
    LEFT JOIN penalty_totals pt ON pt.loan_id = l.id
    LEFT JOIN schedule_stats ss ON ss.loan_id = l.id
    WHERE l.deleted_at IS NULL
  ),
  calc AS (
    SELECT
      r.*,
      (r.outstanding_principal + r.outstanding_interest + r.accrued_penalties)::numeric AS total_outstanding,
      CASE
        WHEN r.current_status = 'defaulted' THEN 'defaulted'
        WHEN r.current_status = 'written_off' THEN 'written_off'
        WHEN r.current_status = 'cancelled' THEN 'cancelled'
        WHEN (r.outstanding_principal + r.outstanding_interest + r.accrued_penalties) <= 0 AND r.payments_remaining = 0 THEN 'completed'
        WHEN r.days_overdue <= 0 THEN 'active'
        WHEN r.days_overdue BETWEEN 1 AND r.grace_days THEN 'grace_period'
        ELSE 'penalized'
      END AS status_calc
    FROM recalc r
  )
  UPDATE public.loans l
  SET
    total_paid = c.total_paid,
    principal_paid = c.principal_paid,
    interest_paid = c.interest_paid,
    outstanding_principal = c.outstanding_principal,
    outstanding_interest = c.outstanding_interest,
    accrued_penalties = c.accrued_penalties,
    total_outstanding = c.total_outstanding,
    payments_made = c.payments_made,
    payments_remaining = c.payments_remaining,
    last_payment_date = c.last_payment_date,
    next_payment_date = c.next_payment_date,
    days_overdue = c.days_overdue,
    status = c.status_calc,
    final_notice_date = CASE WHEN c.status_calc = 'defaulted' THEN l.final_notice_date ELSE NULL END,
    final_notice_expiry_date = CASE WHEN c.status_calc = 'defaulted' THEN l.final_notice_expiry_date ELSE NULL END,
    updated_at = NOW()
  FROM calc c
  WHERE l.id = c.id;

  GET DIAGNOSTICS v_recomputed_loans = ROW_COUNT;

  -- Keep secured PAR view aligned.
  REFRESH MATERIALIZED VIEW public.mv_par30;

  RETURN jsonb_build_object(
    'deleted_repayments', v_deleted_repayments,
    'reset_schedules', v_reset_schedules,
    'deleted_penalties', v_deleted_penalties,
    'deleted_notices', v_deleted_notices,
    'recomputed_loans', v_recomputed_loans,
    'restart_date', p_restart_date
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_simulation_derived_state(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_simulation_derived_state(date) TO authenticated;
