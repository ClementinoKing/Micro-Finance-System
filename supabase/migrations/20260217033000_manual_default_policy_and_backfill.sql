-- Create RPC function for daily loan evaluation
-- This function evaluates all active loans, updates statuses, applies monthly penalties for missed repayments,
-- and generates notices.

CREATE OR REPLACE FUNCTION evaluate_loans_daily()
RETURNS TABLE (
  loans_processed INTEGER,
  status_changes INTEGER,
  penalty_accruals INTEGER,
  notices_generated INTEGER,
  threshold_flags INTEGER,
  errors TEXT[]
) AS $$
DECLARE
  v_loan RECORD;
  v_days_past_due INTEGER;
  v_new_status VARCHAR(50);
  v_old_status VARCHAR(50);
  v_effective_penalty_rate NUMERIC(5, 2);
  v_effective_grace_days INTEGER;
  v_outstanding_balance NUMERIC(15, 2);
  v_monthly_penalty NUMERIC(15, 2);
  v_total_exposure NUMERIC(15, 2);
  v_total_collateral_value NUMERIC(15, 2);
  v_threshold_value NUMERIC(15, 2);
  v_processed_count INTEGER := 0;
  v_status_change_count INTEGER := 0;
  v_penalty_count INTEGER := 0;
  v_notice_count INTEGER := 0;
  v_threshold_count INTEGER := 0;
  v_error_messages TEXT[] := ARRAY[]::TEXT[];
  v_today DATE := public.get_business_date();
  v_grace_period_end DATE;
  v_accrual_exists BOOLEAN;
  v_oldest_missed_due_date DATE;
  v_missed_repayments INTEGER;
BEGIN
  -- Process active/delinquent loans
  FOR v_loan IN
    SELECT
      l.id,
      l.loan_number,
      l.status,
      l.contractual_due_date,
      l.product_id,
      l.penalty_rate,
      l.grace_period_days,
      l.grace_period_end_date,
      l.outstanding_principal,
      l.outstanding_interest,
      l.accrued_penalties,
      l.total_outstanding,
      l.exposure_threshold_flag,
      l.final_notice_date,
      l.final_notice_expiry_date,
      l.application_id,
      p.penalty_rate AS product_penalty_rate,
      p.grace_period_days AS product_grace_period_days
    FROM public.loans l
    LEFT JOIN public.loan_products p ON p.id = l.product_id
    WHERE l.status IN ('active', 'grace_period', 'penalized', 'defaulted')
      AND l.deleted_at IS NULL
  LOOP
    BEGIN
      v_processed_count := v_processed_count + 1;
      v_old_status := v_loan.status;
      v_effective_penalty_rate := COALESCE(v_loan.product_penalty_rate, v_loan.penalty_rate, 5.0);
      v_effective_grace_days := COALESCE(v_loan.product_grace_period_days, v_loan.grace_period_days, 5);

      -- Determine missed repayments (overdue schedule rows)
      SELECT
        MIN(due_date),
        COALESCE(SUM(GREATEST(total_amount - COALESCE(paid_amount, 0), 0)), 0),
        COUNT(*)
      INTO
        v_oldest_missed_due_date,
        v_outstanding_balance,
        v_missed_repayments
      FROM public.repayment_schedules
      WHERE loan_id = v_loan.id
        AND due_date < v_today
        AND status IN ('pending', 'overdue', 'partial');

      -- Days past due is based on oldest missed repayment (not loan maturity)
      IF v_oldest_missed_due_date IS NOT NULL THEN
        v_days_past_due := v_today - v_oldest_missed_due_date;
      ELSE
        v_days_past_due := 0;
      END IF;

      -- Determine new status from missed repayment aging.
      -- High-overdue loans remain penalized until an admin manually defaults them.
      IF v_days_past_due <= 0 THEN
        v_new_status := 'active';
      ELSIF v_days_past_due BETWEEN 1 AND v_effective_grace_days THEN
        v_new_status := 'grace_period';
      ELSIF v_days_past_due >= (v_effective_grace_days + 1) THEN
        v_new_status := 'penalized';
      END IF;

      -- Preserve manual defaults: evaluator must never auto-downgrade defaulted loans.
      IF v_old_status = 'defaulted' THEN
        v_new_status := 'defaulted';
      END IF;

      IF v_new_status != v_old_status AND v_old_status <> 'defaulted' THEN
        UPDATE public.loans
        SET
          status = v_new_status,
          updated_at = NOW()
        WHERE id = v_loan.id;

        v_status_change_count := v_status_change_count + 1;

        INSERT INTO public.loan_audit_logs (
          loan_id,
          event_type,
          event_description,
          old_value,
          new_value
        ) VALUES (
          v_loan.id,
          'status_change',
          format('Loan status changed from %s to %s (days past due from missed repayment: %s)',
            v_old_status, v_new_status, v_days_past_due),
          jsonb_build_object('status', v_old_status, 'days_past_due', v_days_past_due),
          jsonb_build_object('status', v_new_status, 'days_past_due', v_days_past_due)
        );
      END IF;

      -- Grace-period end anchored to oldest missed repayment when available
      IF v_oldest_missed_due_date IS NOT NULL THEN
        v_grace_period_end := v_oldest_missed_due_date + (v_effective_grace_days || ' days')::INTERVAL;
        UPDATE public.loans
        SET
          grace_period_days = v_effective_grace_days,
          grace_period_end_date = v_grace_period_end
        WHERE id = v_loan.id;
      END IF;

      -- Monthly penalty: once per calendar month, based on missed repayment balance
      IF v_days_past_due > v_effective_grace_days
         AND v_missed_repayments > 0
         AND v_outstanding_balance > 0 THEN

        -- Monthly penalty amount: missed outstanding x monthly penalty rate
        v_monthly_penalty := (v_outstanding_balance * v_effective_penalty_rate / 100.0);

        -- Prevent duplicate accrual in the same month
        SELECT EXISTS (
          SELECT 1
          FROM public.penalty_accruals
          WHERE loan_id = v_loan.id
            AND date_trunc('month', accrual_date) = date_trunc('month', v_today)
        ) INTO v_accrual_exists;

        IF NOT v_accrual_exists AND v_monthly_penalty > 0 THEN
          INSERT INTO public.penalty_accruals (
            loan_id,
            accrual_date,
            outstanding_balance,
            penalty_rate,
            penalty_amount,
            days_past_due
          ) VALUES (
            v_loan.id,
            v_today,
            v_outstanding_balance,
            v_effective_penalty_rate,
            v_monthly_penalty,
            v_days_past_due
          );

          UPDATE public.loans
          SET
            penalty_rate = v_effective_penalty_rate,
            accrued_penalties = COALESCE(accrued_penalties, 0) + v_monthly_penalty,
            total_outstanding = COALESCE(total_outstanding, 0) + v_monthly_penalty,
            updated_at = NOW()
          WHERE id = v_loan.id;

          v_penalty_count := v_penalty_count + 1;

          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            old_value,
            new_value
          ) VALUES (
            v_loan.id,
            'penalty_accrual',
            format('Monthly penalty accrued: %s (missed repayments: %s, missed balance: %s, rate: %s%%, days overdue: %s)',
              v_monthly_penalty, v_missed_repayments, v_outstanding_balance, v_effective_penalty_rate, v_days_past_due),
            jsonb_build_object('accrued_penalties', v_loan.accrued_penalties),
            jsonb_build_object('accrued_penalties', COALESCE(v_loan.accrued_penalties, 0) + v_monthly_penalty)
          );
        END IF;
      END IF;

      -- Collateral exposure threshold checks
      v_total_exposure := COALESCE(v_loan.outstanding_principal, 0) +
                         COALESCE(v_loan.outstanding_interest, 0) +
                         COALESCE(v_loan.accrued_penalties, 0);

      SELECT COALESCE(SUM(assessed_value), 0)
      INTO v_total_collateral_value
      FROM public.collaterals
      WHERE application_id = v_loan.application_id;

      IF v_total_collateral_value > 0 THEN
        v_threshold_value := v_total_collateral_value * 0.8;

        IF v_total_exposure >= v_threshold_value AND NOT COALESCE(v_loan.exposure_threshold_flag, false) THEN
          UPDATE public.loans
          SET
            exposure_threshold_flag = true,
            updated_at = NOW()
          WHERE id = v_loan.id;

          v_threshold_count := v_threshold_count + 1;

          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            old_value,
            new_value
          ) VALUES (
            v_loan.id,
            'threshold_flag',
            format('Exposure threshold reached: %s (80%% of collateral value: %s)',
              v_total_exposure, v_threshold_value),
            jsonb_build_object('exposure_threshold_flag', false),
            jsonb_build_object('exposure_threshold_flag', true, 'exposure', v_total_exposure, 'threshold', v_threshold_value)
          );
        END IF;
      END IF;

      -- Notice generation by overdue thresholds (independent of defaulted status)
      IF v_days_past_due >= 30 THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.loan_notices
          WHERE loan_id = v_loan.id AND notice_type = 'initial'
        ) THEN
          INSERT INTO public.loan_notices (
            loan_id,
            notice_type,
            notice_date,
            delivery_status
          ) VALUES (
            v_loan.id,
            'initial',
            v_today,
            'pending'
          );

          v_notice_count := v_notice_count + 1;

          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            new_value
          ) VALUES (
            v_loan.id,
            'notice_issued',
            format('Initial Notice of Sale issued (%s days overdue threshold reached)', v_days_past_due),
            jsonb_build_object('notice_type', 'initial', 'notice_date', v_today::text)
          );
        END IF;

        IF v_days_past_due >= 60 AND v_loan.final_notice_date IS NULL THEN
          UPDATE public.loans
          SET
            final_notice_date = v_today,
            final_notice_expiry_date = v_today + INTERVAL '7 days',
            updated_at = NOW()
          WHERE id = v_loan.id;

          INSERT INTO public.loan_notices (
            loan_id,
            notice_type,
            notice_date,
            delivery_status
          ) VALUES (
            v_loan.id,
            'final_7day',
            v_today,
            'pending'
          );

          v_notice_count := v_notice_count + 1;

          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            new_value
          ) VALUES (
            v_loan.id,
            'notice_issued',
            format('Final 7-day Notice of Sale issued (%s days overdue threshold reached)', v_days_past_due),
            jsonb_build_object('notice_type', 'final_7day', 'notice_date', v_today::text, 'expiry_date', (v_today + INTERVAL '7 days')::text)
          );
        END IF;
      END IF;

    EXCEPTION WHEN OTHERS THEN
      v_error_messages := array_append(v_error_messages,
        format('Loan %s: %s', v_loan.loan_number, SQLERRM));
    END;
  END LOOP;

  RETURN QUERY SELECT
    v_processed_count,
    v_status_change_count,
    v_penalty_count,
    v_notice_count,
    v_threshold_count,
    v_error_messages;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION evaluate_loans_daily() IS 'Daily evaluation for loans. Status uses oldest missed repayment aging. Loans are never auto-defaulted; defaulting is manual. Penalties accrue monthly based on missed repayment balances after grace period.';

-- Manual admin action to default a loan.
CREATE OR REPLACE FUNCTION public.mark_loan_defaulted(
  p_loan_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS public.loans
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_actor uuid := auth.uid();
  v_today date := public.get_business_date();
  v_is_admin boolean := false;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.role IN ('admin', 'super_admin')
      AND u.status = 'active'
      AND u.deleted_at IS NULL
  )
  INTO v_is_admin;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Only admins can mark loans as defaulted';
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF v_loan.status IN ('completed', 'cancelled', 'written_off') THEN
    RAISE EXCEPTION 'Loan in status % cannot be defaulted', v_loan.status;
  END IF;

  IF v_loan.status = 'defaulted' THEN
    RETURN v_loan;
  END IF;

  UPDATE public.loans
  SET
    status = 'defaulted',
    updated_at = NOW()
  WHERE id = p_loan_id;

  INSERT INTO public.loan_audit_logs (
    loan_id,
    event_type,
    event_description,
    old_value,
    new_value,
    changed_by_user_id
  ) VALUES (
    p_loan_id,
    'status_change',
    format(
      'Loan status changed from %s to defaulted (manual admin action%s)',
      v_loan.status,
      CASE WHEN COALESCE(NULLIF(TRIM(p_reason), ''), '') = '' THEN '' ELSE format(': %s', TRIM(p_reason)) END
    ),
    jsonb_build_object('status', v_loan.status),
    jsonb_build_object('status', 'defaulted', 'reason', NULLIF(TRIM(p_reason), '')),
    v_actor
  );

  INSERT INTO public.loan_audit_logs (
    loan_id,
    event_type,
    event_description,
    new_value,
    changed_by_user_id
  ) VALUES (
    p_loan_id,
    'manual_override',
    'Loan manually marked as defaulted by admin',
    jsonb_build_object('status', 'defaulted', 'reason', NULLIF(TRIM(p_reason), '')),
    v_actor
  );

  IF NOT EXISTS (
    SELECT 1
    FROM public.loan_notices
    WHERE loan_id = p_loan_id
      AND notice_type = 'initial'
  ) THEN
    INSERT INTO public.loan_notices (
      loan_id,
      notice_type,
      notice_date,
      delivery_status,
      notes,
      created_by_user_id
    ) VALUES (
      p_loan_id,
      'initial',
      v_today,
      'pending',
      'Generated by manual default action',
      v_actor
    );

    INSERT INTO public.loan_audit_logs (
      loan_id,
      event_type,
      event_description,
      new_value,
      changed_by_user_id
    ) VALUES (
      p_loan_id,
      'notice_issued',
      'Initial Notice of Sale issued from manual default action',
      jsonb_build_object('notice_type', 'initial', 'notice_date', v_today::text),
      v_actor
    );
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id;

  RETURN v_loan;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_loan_defaulted(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_loan_defaulted(uuid, text) TO authenticated;

-- Backfill: revert legacy auto-defaulted loans to penalized.
-- Preview candidates before update:
-- SELECT l.id, l.loan_number
-- FROM public.loans l
-- WHERE l.status = 'defaulted'
--   AND l.deleted_at IS NULL
--   AND EXISTS (
--     SELECT 1
--     FROM public.loan_audit_logs al
--     WHERE al.loan_id = l.id
--       AND al.event_type = 'status_change'
--       AND al.event_description ILIKE '%days past due from missed repayment%'
--       AND al.event_description ILIKE '% to defaulted%'
--   )
--   AND NOT EXISTS (
--     SELECT 1
--     FROM public.loan_audit_logs man
--     WHERE man.loan_id = l.id
--       AND man.event_type = 'manual_override'
--       AND man.event_description ILIKE '%defaulted%'
--   );

BEGIN;

WITH legacy_auto_defaulted AS (
  SELECT l.id, l.loan_number
  FROM public.loans l
  WHERE l.status = 'defaulted'
    AND l.deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.loan_audit_logs al
      WHERE al.loan_id = l.id
        AND al.event_type = 'status_change'
        AND al.event_description ILIKE '%days past due from missed repayment%'
        AND al.event_description ILIKE '% to defaulted%'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.loan_audit_logs man
      WHERE man.loan_id = l.id
        AND man.event_type = 'manual_override'
        AND man.event_description ILIKE '%defaulted%'
    )
),
updated AS (
  UPDATE public.loans l
  SET
    status = 'penalized',
    updated_at = NOW()
  FROM legacy_auto_defaulted d
  WHERE l.id = d.id
  RETURNING l.id, d.loan_number
)
INSERT INTO public.loan_audit_logs (
  loan_id,
  event_type,
  event_description,
  old_value,
  new_value
)
SELECT
  u.id,
  'status_change',
  'Reverted from legacy auto-default policy',
  jsonb_build_object('status', 'defaulted'),
  jsonb_build_object('status', 'penalized')
FROM updated u;

COMMIT;
