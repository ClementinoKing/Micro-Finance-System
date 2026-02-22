-- Maturity-based penalty policy.
-- Penalties accrue on unpaid principal + interest only, after maturity + grace.
-- Overdue/grace/penalized lifecycle uses contractual due date aging.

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
  v_due_schedule RECORD;
  v_days_past_due INTEGER;
  v_new_status VARCHAR(50);
  v_old_status VARCHAR(50);
  v_effective_penalty_rate NUMERIC(15, 4);
  v_effective_grace_days INTEGER;
  v_penalty_base NUMERIC(15, 2);
  v_monthly_penalty NUMERIC(15, 2);
  v_current_accrued_penalties NUMERIC(15, 2);
  v_accrued_penalties_from_history NUMERIC(15, 2);
  v_current_outstanding_principal NUMERIC(15, 2);
  v_current_outstanding_interest NUMERIC(15, 2);
  v_principal_interest_outstanding NUMERIC(15, 2);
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

  v_remaining_amount NUMERIC(15, 2);
  v_remaining_principal NUMERIC(15, 2);
  v_remaining_interest NUMERIC(15, 2);
  v_remaining_penalty NUMERIC(15, 2);
  v_repayment_number TEXT;
  v_loan_row RECORD;
  v_new_total_paid NUMERIC(15, 2);
  v_new_principal_paid NUMERIC(15, 2);
  v_new_interest_paid NUMERIC(15, 2);
  v_new_outstanding_principal NUMERIC(15, 2);
  v_new_outstanding_interest NUMERIC(15, 2);
  v_new_accrued_penalties NUMERIC(15, 2);
  v_new_total_outstanding NUMERIC(15, 2);
  v_new_payments_made INTEGER;
  v_new_payments_remaining INTEGER;
  v_next_payment_date DATE;
  v_current_status VARCHAR(50);
BEGIN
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
      p.type AS product_type,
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

      IF v_loan.product_type = 'civil' AND v_old_status <> 'defaulted' THEN
        FOR v_due_schedule IN
          SELECT id, payment_number, due_date, total_amount, principal_amount, interest_amount, penalty_amount, paid_amount, status
          FROM public.repayment_schedules
          WHERE loan_id = v_loan.id
            AND due_date <= v_today
            AND status IN ('pending', 'overdue', 'partial')
          ORDER BY due_date ASC, payment_number ASC
        LOOP
          v_remaining_amount := GREATEST(COALESCE(v_due_schedule.total_amount, 0) - COALESCE(v_due_schedule.paid_amount, 0), 0);
          IF v_remaining_amount <= 0 THEN
            CONTINUE;
          END IF;

          IF COALESCE(v_due_schedule.total_amount, 0) > 0 THEN
            v_remaining_principal := GREATEST(
              COALESCE(v_due_schedule.principal_amount, 0)
              - (COALESCE(v_due_schedule.paid_amount, 0) * COALESCE(v_due_schedule.principal_amount, 0) / NULLIF(v_due_schedule.total_amount, 0)),
              0
            );
            v_remaining_interest := GREATEST(
              COALESCE(v_due_schedule.interest_amount, 0)
              - (COALESCE(v_due_schedule.paid_amount, 0) * COALESCE(v_due_schedule.interest_amount, 0) / NULLIF(v_due_schedule.total_amount, 0)),
              0
            );
            v_remaining_penalty := GREATEST(
              COALESCE(v_due_schedule.penalty_amount, 0)
              - (COALESCE(v_due_schedule.paid_amount, 0) * COALESCE(v_due_schedule.penalty_amount, 0) / NULLIF(v_due_schedule.total_amount, 0)),
              0
            );
          ELSE
            v_remaining_principal := 0;
            v_remaining_interest := 0;
            v_remaining_penalty := 0;
          END IF;

          v_repayment_number := 'AUTO-' || replace(gen_random_uuid()::text, '-', '');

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
            confirmed_by_user_id,
            notes
          ) VALUES (
            v_repayment_number,
            v_loan.id,
            v_due_schedule.id,
            v_today,
            v_remaining_amount,
            v_remaining_principal,
            v_remaining_interest,
            v_remaining_penalty,
            'payroll_deduction',
            format('PAYROLL-%s', to_char(v_today, 'YYYYMMDD')),
            NULL,
            'confirmed',
            NULL,
            NULL,
            'Auto payroll deduction for civil-servant loan'
          );

          UPDATE public.repayment_schedules
          SET
            status = 'paid',
            paid_date = v_today,
            paid_amount = COALESCE(total_amount, 0),
            updated_at = NOW()
          WHERE id = v_due_schedule.id;

          SELECT
            status,
            total_paid,
            principal_paid,
            interest_paid,
            outstanding_principal,
            outstanding_interest,
            total_outstanding,
            payments_made,
            payments_remaining,
            total_interest,
            accrued_penalties
          INTO v_loan_row
          FROM public.loans
          WHERE id = v_loan.id;

          v_new_total_paid := COALESCE(v_loan_row.total_paid, 0) + v_remaining_amount;
          v_new_principal_paid := COALESCE(v_loan_row.principal_paid, 0) + v_remaining_principal;
          v_new_interest_paid := COALESCE(v_loan_row.interest_paid, 0) + v_remaining_interest;
          v_new_outstanding_principal := GREATEST(0, COALESCE(v_loan_row.outstanding_principal, 0) - v_remaining_principal);
          v_new_outstanding_interest := GREATEST(0, COALESCE(v_loan_row.total_interest, 0) - v_new_interest_paid);
          v_new_accrued_penalties := GREATEST(0, COALESCE(v_loan_row.accrued_penalties, 0) - LEAST(COALESCE(v_loan_row.accrued_penalties, 0), v_remaining_penalty));
          v_new_total_outstanding := v_new_outstanding_principal + v_new_outstanding_interest + v_new_accrued_penalties;
          v_new_payments_made := COALESCE(v_loan_row.payments_made, 0) + 1;
          v_new_payments_remaining := GREATEST(0, COALESCE(v_loan_row.payments_remaining, 0) - 1);

          SELECT MIN(due_date)
          INTO v_next_payment_date
          FROM public.repayment_schedules
          WHERE loan_id = v_loan.id
            AND status IN ('pending', 'overdue', 'partial');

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
            payments_remaining = v_new_payments_remaining,
            last_payment_date = v_today,
            next_payment_date = v_next_payment_date,
            days_overdue = 0,
            status = CASE
              WHEN v_new_total_outstanding <= 0 AND v_new_payments_remaining = 0 AND v_new_accrued_penalties <= 0
                THEN 'completed'
              ELSE status
            END,
            updated_at = NOW()
          WHERE id = v_loan.id;

          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            new_value
          ) VALUES (
            v_loan.id,
            'repayment',
            format('Auto payroll repayment posted for schedule #%s (due %s)', v_due_schedule.payment_number, v_due_schedule.due_date),
            jsonb_build_object(
              'payment_method', 'payroll_deduction',
              'payment_date', v_today,
              'amount', v_remaining_amount,
              'schedule_id', v_due_schedule.id
            )
          );
        END LOOP;
      END IF;

      SELECT status
      INTO v_current_status
      FROM public.loans
      WHERE id = v_loan.id;
      v_old_status := COALESCE(v_current_status, v_old_status);

      IF v_old_status IN ('completed', 'cancelled', 'written_off') THEN
        CONTINUE;
      END IF;

      SELECT
        COALESCE(l.outstanding_principal, 0),
        COALESCE(l.outstanding_interest, 0),
        COALESCE(l.accrued_penalties, 0)
      INTO
        v_current_outstanding_principal,
        v_current_outstanding_interest,
        v_current_accrued_penalties
      FROM public.loans l
      WHERE l.id = v_loan.id;

      SELECT COALESCE(SUM(pa.penalty_amount), 0)
      INTO v_accrued_penalties_from_history
      FROM public.penalty_accruals pa
      WHERE pa.loan_id = v_loan.id;

      v_current_accrued_penalties := GREATEST(
        COALESCE(v_current_accrued_penalties, 0),
        COALESCE(v_accrued_penalties_from_history, 0)
      );

      v_principal_interest_outstanding := v_current_outstanding_principal + v_current_outstanding_interest;

      IF v_principal_interest_outstanding <= 0 OR v_loan.contractual_due_date IS NULL OR v_today < v_loan.contractual_due_date THEN
        v_days_past_due := 0;
      ELSE
        v_days_past_due := GREATEST(v_today - v_loan.contractual_due_date, 0);
      END IF;

      IF v_loan.contractual_due_date IS NOT NULL THEN
        v_grace_period_end := (v_loan.contractual_due_date + (v_effective_grace_days || ' days')::INTERVAL)::date;
      ELSE
        v_grace_period_end := NULL;
      END IF;

      IF v_principal_interest_outstanding <= 0 OR v_loan.contractual_due_date IS NULL OR v_today < v_loan.contractual_due_date THEN
        v_new_status := 'active';
      ELSIF v_days_past_due < v_effective_grace_days THEN
        v_new_status := 'grace_period';
      ELSE
        v_new_status := 'penalized';
      END IF;

      IF v_old_status = 'defaulted' THEN
        v_new_status := 'defaulted';
      END IF;

      IF v_new_status != v_old_status AND v_old_status <> 'defaulted' THEN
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
          format('Loan status changed from %s to %s (days past due from contractual due date: %s)',
            v_old_status, v_new_status, v_days_past_due),
          jsonb_build_object('status', v_old_status, 'days_past_due', v_days_past_due),
          jsonb_build_object('status', v_new_status, 'days_past_due', v_days_past_due)
        );
      END IF;

      UPDATE public.loans
      SET
        status = v_new_status,
        days_overdue = v_days_past_due,
        grace_period_days = v_effective_grace_days,
        grace_period_end_date = v_grace_period_end,
        updated_at = NOW()
      WHERE id = v_loan.id;

      IF v_new_status <> 'defaulted'
         AND v_days_past_due >= v_effective_grace_days
         AND v_principal_interest_outstanding > 0 THEN
        v_penalty_base := v_principal_interest_outstanding + COALESCE(v_current_accrued_penalties, 0);
        v_monthly_penalty := (v_penalty_base * v_effective_penalty_rate / 100.0);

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
            v_penalty_base,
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
            format('Monthly penalty accrued (compounded base): %s (principal+interest: %s, previous accrued penalties: %s, compounded base: %s, rate: %s%%, days overdue: %s)',
              v_monthly_penalty, v_principal_interest_outstanding, COALESCE(v_current_accrued_penalties, 0), v_penalty_base, v_effective_penalty_rate, v_days_past_due),
            jsonb_build_object('accrued_penalties', COALESCE(v_current_accrued_penalties, 0)),
            jsonb_build_object(
              'accrued_penalties', COALESCE(v_current_accrued_penalties, 0) + v_monthly_penalty,
              'penalty_base', v_penalty_base
            )
          );
        END IF;
      END IF;

      v_total_exposure := v_principal_interest_outstanding + COALESCE(v_current_accrued_penalties, 0);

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

COMMENT ON FUNCTION evaluate_loans_daily() IS 'Daily evaluation for loans. Overdue/grace/penalized state is based on contractual due date. Penalties accrue monthly on compounded outstanding base (principal+interest outstanding + accrued penalties) after grace. Loans are never auto-defaulted; defaulting is manual.';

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
  v_remaining_days_overdue integer := 0;
  v_effective_grace_days integer := 5;
  v_new_status text;
  v_is_fully_paid_by_outstanding boolean := false;
  v_is_fully_paid_by_total boolean := false;
  v_effective_payment_date date;
  v_principal_interest_outstanding numeric := 0;
  v_grace_period_end_date date := NULL;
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
  v_principal_interest_outstanding := v_new_outstanding_principal + v_new_outstanding_interest;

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
    grace_period_days = v_effective_grace_days,
    grace_period_end_date = CASE
      WHEN v_loan.contractual_due_date IS NOT NULL THEN v_grace_period_end_date
      ELSE grace_period_end_date
    END,
    updated_at = NOW()
  WHERE id = v_repayment.loan_id;
END;
$$;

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

  DELETE FROM public.penalty_accruals
  WHERE accrual_date >= p_restart_date;
  GET DIAGNOSTICS v_deleted_penalties = ROW_COUNT;

  DELETE FROM public.loan_notices
  WHERE notice_type IN ('initial', 'final_7day')
    AND notice_date >= p_restart_date;
  GET DIAGNOSTICS v_deleted_notices = ROW_COUNT;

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
      MIN(due_date) FILTER (WHERE status IN ('pending', 'overdue', 'partial')) AS next_payment_date
    FROM public.repayment_schedules
    GROUP BY loan_id
  ),
  recalc AS (
    SELECT
      l.id,
      l.status AS current_status,
      l.contractual_due_date,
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
      (r.outstanding_principal + r.outstanding_interest) AS principal_interest_outstanding,
      (r.outstanding_principal + r.outstanding_interest + r.accrued_penalties)::numeric AS total_outstanding,
      CASE
        WHEN (r.outstanding_principal + r.outstanding_interest) <= 0
          OR r.contractual_due_date IS NULL
          OR p_restart_date < r.contractual_due_date
          THEN 0
        ELSE GREATEST((p_restart_date - r.contractual_due_date)::integer, 0)
      END::integer AS days_overdue,
      CASE
        WHEN r.contractual_due_date IS NULL THEN false
        WHEN p_restart_date >= r.contractual_due_date THEN true
        ELSE false
      END AS due_reached,
      CASE
        WHEN r.contractual_due_date IS NULL THEN NULL
        ELSE (r.contractual_due_date + (r.grace_days || ' days')::INTERVAL)::date
      END AS grace_period_end_date_calc
    FROM recalc r
  ),
  final_calc AS (
    SELECT
      c.*,
      CASE
        WHEN c.current_status = 'defaulted' THEN 'defaulted'
        WHEN c.current_status = 'written_off' THEN 'written_off'
        WHEN c.current_status = 'cancelled' THEN 'cancelled'
        WHEN c.total_outstanding <= 0 AND c.payments_remaining = 0 THEN 'completed'
        WHEN c.principal_interest_outstanding <= 0 THEN 'active'
        WHEN NOT c.due_reached THEN 'active'
        WHEN c.days_overdue < c.grace_days THEN 'grace_period'
        ELSE 'penalized'
      END AS status_calc
    FROM calc c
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
    grace_period_days = c.grace_days,
    grace_period_end_date = c.grace_period_end_date_calc,
    status = c.status_calc,
    final_notice_date = CASE WHEN c.status_calc = 'defaulted' THEN l.final_notice_date ELSE NULL END,
    final_notice_expiry_date = CASE WHEN c.status_calc = 'defaulted' THEN l.final_notice_expiry_date ELSE NULL END,
    updated_at = NOW()
  FROM final_calc c
  WHERE l.id = c.id;

  GET DIAGNOSTICS v_recomputed_loans = ROW_COUNT;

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
