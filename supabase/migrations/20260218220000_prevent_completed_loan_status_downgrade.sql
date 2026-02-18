-- Compound monthly penalties on a reducing-balance base during daily evaluation.
-- Penalty base = missed schedule outstanding + existing accrued penalties.
-- Keeps civil auto-pay and manual-default policy unchanged.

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
  v_outstanding_balance NUMERIC(15, 2);
  v_penalty_base NUMERIC(15, 2);
  v_monthly_penalty NUMERIC(15, 2);
  v_current_accrued_penalties NUMERIC(15, 2);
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

      -- Civil-servant loans are payroll-deducted: auto-repay due schedules.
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

      -- Refresh status after any auto-repayment updates (prevents completed loans from being downgraded).
      SELECT status
      INTO v_current_status
      FROM public.loans
      WHERE id = v_loan.id;
      v_old_status := COALESCE(v_current_status, v_old_status);

      -- Never reclassify terminal loans inside this run.
      IF v_old_status IN ('completed', 'cancelled', 'written_off') THEN
        CONTINUE;
      END IF;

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

      -- Monthly penalty: once per calendar month, based on compounded overdue base.
      IF v_days_past_due > v_effective_grace_days
         AND v_missed_repayments > 0
         AND v_outstanding_balance > 0 THEN
        -- Read the latest accrued penalties from loans to avoid stale values after
        -- auto-repayments or other in-run updates.
        SELECT COALESCE(accrued_penalties, 0)
        INTO v_current_accrued_penalties
        FROM public.loans
        WHERE id = v_loan.id;

        v_penalty_base := v_outstanding_balance + COALESCE(v_current_accrued_penalties, 0);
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
            format('Monthly penalty accrued (compounded base): %s (missed repayments: %s, missed balance: %s, previous accrued penalties: %s, compounded base: %s, rate: %s%%, days overdue: %s)',
              v_monthly_penalty, v_missed_repayments, v_outstanding_balance, COALESCE(v_current_accrued_penalties, 0), v_penalty_base, v_effective_penalty_rate, v_days_past_due),
            jsonb_build_object('accrued_penalties', COALESCE(v_current_accrued_penalties, 0)),
            jsonb_build_object(
              'accrued_penalties', COALESCE(v_current_accrued_penalties, 0) + v_monthly_penalty,
              'missed_balance', v_outstanding_balance,
              'compounded_base', v_penalty_base
            )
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

COMMENT ON FUNCTION evaluate_loans_daily() IS 'Daily evaluation for loans. Civil loans auto-repay via payroll deduction on due schedules; non-civil delinquency continues. Penalties accrue monthly on compounded overdue base (missed schedule outstanding + accrued penalties). Loans are never auto-defaulted; defaulting is manual.';
