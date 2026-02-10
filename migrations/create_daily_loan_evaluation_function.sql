-- Create RPC function for daily loan evaluation
-- This function evaluates all active loans, calculates penalties, updates statuses, and generates notices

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
  v_daily_penalty NUMERIC(15, 2);
  v_total_exposure NUMERIC(15, 2);
  v_total_collateral_value NUMERIC(15, 2);
  v_threshold_value NUMERIC(15, 2);
  v_processed_count INTEGER := 0;
  v_status_change_count INTEGER := 0;
  v_penalty_count INTEGER := 0;
  v_notice_count INTEGER := 0;
  v_threshold_count INTEGER := 0;
  v_error_messages TEXT[] := ARRAY[]::TEXT[];
  v_today DATE := CURRENT_DATE;
  v_grace_period_end DATE;
  v_accrual_exists BOOLEAN;
BEGIN
  -- Process all active loans (status IN ('active', 'grace_period', 'penalized', 'defaulted'))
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
      AND l.contractual_due_date IS NOT NULL
  LOOP
    BEGIN
      v_processed_count := v_processed_count + 1;
      v_old_status := v_loan.status;
      v_effective_penalty_rate := COALESCE(v_loan.product_penalty_rate, v_loan.penalty_rate, 5.0);
      v_effective_grace_days := COALESCE(v_loan.product_grace_period_days, v_loan.grace_period_days, 5);
      
      -- Calculate days past due (calendar days)
      v_days_past_due := v_today - v_loan.contractual_due_date;
      
      -- Determine new status based on days overdue
      IF v_days_past_due <= 0 THEN
        v_new_status := 'active';
      ELSIF v_days_past_due BETWEEN 1 AND v_effective_grace_days THEN
        v_new_status := 'grace_period';
      ELSIF v_days_past_due BETWEEN (v_effective_grace_days + 1) AND 29 THEN
        v_new_status := 'penalized';
      ELSE
        v_new_status := 'defaulted';
      END IF;
      
      -- Update status if changed
      IF v_new_status != v_old_status THEN
        UPDATE public.loans
        SET 
          status = v_new_status,
          updated_at = NOW()
        WHERE id = v_loan.id;
        
        v_status_change_count := v_status_change_count + 1;
        
        -- Log status change
        INSERT INTO public.loan_audit_logs (
          loan_id,
          event_type,
          event_description,
          old_value,
          new_value
        ) VALUES (
          v_loan.id,
          'status_change',
          format('Loan status changed from %s to %s (days past due: %s)', 
            v_old_status, v_new_status, v_days_past_due),
          jsonb_build_object('status', v_old_status, 'days_past_due', v_days_past_due),
          jsonb_build_object('status', v_new_status, 'days_past_due', v_days_past_due)
        );
      END IF;
      
      -- Calculate grace period end date if not set
      IF v_loan.grace_period_end_date IS NULL AND v_loan.contractual_due_date IS NOT NULL THEN
        v_grace_period_end := v_loan.contractual_due_date + (v_effective_grace_days || ' days')::INTERVAL;
        UPDATE public.loans
        SET
          grace_period_days = v_effective_grace_days,
          grace_period_end_date = v_grace_period_end
        WHERE id = v_loan.id;
      END IF;
      
      -- Apply penalties if past grace period (6+ days overdue)
      IF v_days_past_due > v_effective_grace_days THEN
        -- Calculate outstanding balance base (principal + interest only, non-compounding)
        v_outstanding_balance := COALESCE(v_loan.outstanding_principal, 0) + 
                                COALESCE(v_loan.outstanding_interest, 0);
        
        -- Calculate daily penalty: (outstanding_balance * penalty_rate / 100) / 365
        v_daily_penalty := (v_outstanding_balance * v_effective_penalty_rate / 100.0) / 365.0;
        
        -- Check if accrual already exists for today (prevent duplicates)
        SELECT EXISTS (
          SELECT 1 FROM public.penalty_accruals
          WHERE loan_id = v_loan.id AND accrual_date = v_today
        ) INTO v_accrual_exists;
        
        IF NOT v_accrual_exists AND v_daily_penalty > 0 THEN
          -- Insert penalty accrual record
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
            v_daily_penalty,
            v_days_past_due
          );
          
          -- Update loan accrued_penalties and total_outstanding
          UPDATE public.loans
          SET 
            penalty_rate = v_effective_penalty_rate,
            accrued_penalties = COALESCE(accrued_penalties, 0) + v_daily_penalty,
            total_outstanding = COALESCE(total_outstanding, 0) + v_daily_penalty,
            updated_at = NOW()
          WHERE id = v_loan.id;
          
          v_penalty_count := v_penalty_count + 1;
          
          -- Log penalty accrual
          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            old_value,
            new_value
          ) VALUES (
            v_loan.id,
            'penalty_accrual',
            format('Penalty accrued: %s (outstanding balance: %s, rate: %s%%, days overdue: %s)',
              v_daily_penalty, v_outstanding_balance, v_effective_penalty_rate, v_days_past_due),
            jsonb_build_object('accrued_penalties', v_loan.accrued_penalties),
            jsonb_build_object('accrued_penalties', COALESCE(v_loan.accrued_penalties, 0) + v_daily_penalty)
          );
        END IF;
      END IF;
      
      -- Calculate exposure and check collateral threshold
      v_total_exposure := COALESCE(v_loan.outstanding_principal, 0) + 
                         COALESCE(v_loan.outstanding_interest, 0) + 
                         COALESCE(v_loan.accrued_penalties, 0);
      
      -- Get total assessed collateral value
      SELECT COALESCE(SUM(assessed_value), 0)
      INTO v_total_collateral_value
      FROM public.collaterals
      WHERE application_id = v_loan.application_id;
      
      -- Check if exposure reaches 80% threshold
      IF v_total_collateral_value > 0 THEN
        v_threshold_value := v_total_collateral_value * 0.8;
        
        IF v_total_exposure >= v_threshold_value AND NOT COALESCE(v_loan.exposure_threshold_flag, false) THEN
          -- Set threshold flag
          UPDATE public.loans
          SET 
            exposure_threshold_flag = true,
            updated_at = NOW()
          WHERE id = v_loan.id;
          
          v_threshold_count := v_threshold_count + 1;
          
          -- Log threshold flag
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
      
      -- Generate Notice of Sale if DEFAULT status and no initial notice exists
      IF v_new_status = 'defaulted' THEN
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
          
          -- Log notice issuance
          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            new_value
          ) VALUES (
            v_loan.id,
            'notice_issued',
            format('Initial Notice of Sale issued (loan reached DEFAULT status, %s days overdue)', v_days_past_due),
            jsonb_build_object('notice_type', 'initial', 'notice_date', v_today::text)
          );
        END IF;
        
        -- Generate final 7-day notice if 30 days after DEFAULT (60 days total overdue)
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
          
          -- Log final notice issuance
          INSERT INTO public.loan_audit_logs (
            loan_id,
            event_type,
            event_description,
            new_value
          ) VALUES (
            v_loan.id,
            'notice_issued',
            format('Final 7-day Notice of Sale issued (%s days overdue)', v_days_past_due),
            jsonb_build_object('notice_type', 'final_7day', 'notice_date', v_today::text, 'expiry_date', (v_today + INTERVAL '7 days')::text)
          );
        END IF;
      END IF;
      
    EXCEPTION WHEN OTHERS THEN
      -- Collect errors but continue processing other loans
      v_error_messages := array_append(v_error_messages, 
        format('Loan %s: %s', v_loan.loan_number, SQLERRM));
    END;
  END LOOP;
  
  -- Return summary
  RETURN QUERY SELECT 
    v_processed_count,
    v_status_change_count,
    v_penalty_count,
    v_notice_count,
    v_threshold_count,
    v_error_messages;
END;
$$ LANGUAGE plpgsql;

-- Add comment
COMMENT ON FUNCTION evaluate_loans_daily() IS 'Daily evaluation function for all active loans. Calculates penalties, updates statuses, generates notices, and monitors exposure thresholds. Runs via cron job daily.';
