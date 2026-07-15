


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE OR REPLACE FUNCTION "public"."get_business_date"() RETURNS "date"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  simulation_enabled_raw text;
  simulation_enabled boolean := false;
  simulation_date_raw text;
  simulation_date date;
BEGIN
  SELECT setting_value
  INTO simulation_enabled_raw
  FROM public.simulation_settings
  WHERE setting_key = 'simulation.enabled'
  LIMIT 1;

  simulation_enabled := COALESCE(LOWER(simulation_enabled_raw), 'false') IN ('true', '1', 'yes', 'on');

  IF simulation_enabled THEN
    SELECT setting_value
    INTO simulation_date_raw
    FROM public.simulation_settings
    WHERE setting_key = 'simulation.current_business_date'
    LIMIT 1;

    BEGIN
      simulation_date := simulation_date_raw::date;
    EXCEPTION WHEN others THEN
      simulation_date := CURRENT_DATE;
    END;

    RETURN COALESCE(simulation_date, CURRENT_DATE);
  END IF;

  RETURN CURRENT_DATE;
END;
$$;


ALTER FUNCTION "public"."get_business_date"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."accrue_reducing_balance_penalties_monthly"("p_business_date" "date" DEFAULT "public"."get_business_date"()) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
      AND NOT COALESCE(l.is_backdated, false)
      AND COALESCE(lp.penalty_rate, l.penalty_rate, 0) > 0
      AND l.contractual_due_date IS NOT NULL
  LOOP
    IF p_business_date < (v_loan.contractual_due_date + v_loan.effective_grace_days) THEN
      CONTINUE;
    END IF;

    v_start_month := date_trunc('month', (v_loan.contractual_due_date + v_loan.effective_grace_days))::date;
    v_end_month := v_business_month;

    IF v_start_month > v_end_month THEN
      CONTINUE;
    END IF;

    SELECT ROUND(COALESCE(pa.outstanding_balance, 0) + COALESCE(pa.penalty_amount, 0), 2)::numeric(15, 2)
    INTO v_seed_total
    FROM public.penalty_accruals pa
    WHERE pa.loan_id = v_loan.loan_id
      AND pa.accrual_date < v_start_month
    ORDER BY pa.accrual_date DESC, pa.created_at DESC
    LIMIT 1;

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
            status,
            provenance,
            amount,
            days_past_due
          ) VALUES (
            v_loan.loan_id,
            v_month,
            ROUND(v_running_total, 2)::numeric(15, 2),
            v_loan.effective_penalty_rate,
            v_penalty_amount,
            'accrued',
            'system_accrual',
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


ALTER FUNCTION "public"."accrue_reducing_balance_penalties_monthly"("p_business_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."advance_business_days"("p_days" integer DEFAULT 1) RETURNS "date"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  business_date date;
  i integer;
begin
  if p_days is null or p_days < 1 then
    raise exception 'p_days must be >= 1';
  end if;

  -- Admin authorization is already enforced in edge function simulation-control
  business_date := public.get_business_date();

  for i in 1..p_days loop
    business_date := business_date + 1;
    while extract(dow from business_date) = 0 loop
      business_date := business_date + 1;
    end loop;
  end loop;

  insert into public.simulation_settings (setting_key, setting_value, setting_type, category, description, is_public, updated_at)
  values
    ('simulation.enabled', 'true', 'boolean', 'simulation', 'Enable business-date simulation mode', false, now()),
    ('simulation.current_business_date', business_date::text, 'string', 'simulation', 'Current simulated business date (YYYY-MM-DD)', false, now()),
    ('simulation.last_advanced_at', now()::text, 'string', 'simulation', 'Last timestamp simulation was advanced', false, now())
  on conflict (setting_key)
  do update set
    setting_value = excluded.setting_value,
    updated_at = now();

  return business_date;
end;
$$;


ALTER FUNCTION "public"."advance_business_days"("p_days" integer) OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."loan_applications" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "application_number" character varying(50) NOT NULL,
    "client_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "amount" numeric(18,2) NOT NULL,
    "term" integer NOT NULL,
    "interest_rate" numeric(10,6) NOT NULL,
    "processing_fee" numeric(18,2) NOT NULL,
    "monthly_payment" numeric(18,2) NOT NULL,
    "total_interest" numeric(18,2) NOT NULL,
    "total_amount" numeric(18,2) NOT NULL,
    "employee_number" character varying(100),
    "national_id" character varying(100),
    "psm_verified" boolean DEFAULT false,
    "payroll_deduction" boolean DEFAULT false,
    "employer_id" character varying(255),
    "disbursement_destination" character varying(255),
    "collateral_type" character varying(255),
    "collateral_value" numeric(18,2),
    "group_deposit" numeric(18,2),
    "status" character varying(20) DEFAULT 'draft'::character varying NOT NULL,
    "submitted_at" timestamp without time zone,
    "reviewed_at" timestamp without time zone,
    "approved_at" timestamp without time zone,
    "rejected_at" timestamp without time zone,
    "rejection_reason" "text",
    "submitted_by_user_id" "uuid",
    "reviewed_by_user_id" "uuid",
    "approved_by_user_id" "uuid",
    "rejected_by_user_id" "uuid",
    "notes" "text",
    "internal_notes" "text",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "deleted_at" timestamp without time zone,
    "group_name" character varying(255),
    "reviewed" boolean DEFAULT false,
    "created_by_user_id" "uuid",
    "cheque_number" character varying(50),
    "administration_fee" numeric(12,2),
    "crb_fee" numeric(12,2),
    "psm_fee" numeric(12,2),
    "disbursement_date" timestamp without time zone,
    "disbursement_method" character varying(20),
    "financial_statements_frequency" integer,
    "received_by_user_id" "uuid",
    "issued_by_user_id" "uuid",
    "collateral_location" "text",
    "collateral_registration_number" character varying(100),
    "agreeable_surety_value" numeric(12,2),
    "repayment_start_date" "date",
    "repayment_end_date" "date",
    CONSTRAINT "check_disbursement_method" CHECK (((("disbursement_method")::"text" = ANY ((ARRAY['cheque'::character varying, 'bank_transfer'::character varying, 'mobile_money'::character varying, 'cash'::character varying])::"text"[])) OR ("disbursement_method" IS NULL))),
    CONSTRAINT "loan_applications_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'submitted'::character varying, 'under_review'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."loan_applications" OWNER TO "postgres";


COMMENT ON COLUMN "public"."loan_applications"."reviewed" IS 'Indicates whether the assigned reviewer has completed their review';



COMMENT ON COLUMN "public"."loan_applications"."created_by_user_id" IS 'User ID of the person who created this loan application';



COMMENT ON COLUMN "public"."loan_applications"."cheque_number" IS 'Cheque number for disbursement (if disbursement_method is cheque)';



COMMENT ON COLUMN "public"."loan_applications"."administration_fee" IS 'Administration fees charged on the loan';



COMMENT ON COLUMN "public"."loan_applications"."crb_fee" IS 'Credit Reference Bureau fees';



COMMENT ON COLUMN "public"."loan_applications"."psm_fee" IS 'PSM verification fees';



COMMENT ON COLUMN "public"."loan_applications"."disbursement_date" IS 'Actual date when loan was disbursed';



COMMENT ON COLUMN "public"."loan_applications"."disbursement_method" IS 'Method of disbursement: cheque, bank_transfer, mobile_money, or cash';



COMMENT ON COLUMN "public"."loan_applications"."financial_statements_frequency" IS 'Frequency in months for required financial statements';



COMMENT ON COLUMN "public"."loan_applications"."received_by_user_id" IS 'User who received the loan acknowledgment';



COMMENT ON COLUMN "public"."loan_applications"."issued_by_user_id" IS 'User who issued the loan document';



COMMENT ON COLUMN "public"."loan_applications"."collateral_location" IS 'Physical location of collateral (may differ from client address)';



COMMENT ON COLUMN "public"."loan_applications"."collateral_registration_number" IS 'Registration number for the collateral';



COMMENT ON COLUMN "public"."loan_applications"."agreeable_surety_value" IS 'Agreed surety value after valuation';



COMMENT ON COLUMN "public"."loan_applications"."repayment_start_date" IS 'Start date of loan repayment';



COMMENT ON COLUMN "public"."loan_applications"."repayment_end_date" IS 'End date of loan repayment';



CREATE OR REPLACE FUNCTION "public"."approve_application"("p_application_id" "uuid") RETURNS "public"."loan_applications"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text := public.current_user_role();
  v_app public.loan_applications%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR COALESCE(v_actor_role, '') NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'User is not allowed to approve applications';
  END IF;

  UPDATE public.loan_applications
  SET
    status = 'approved',
    approved_at = NOW(),
    approved_by_user_id = v_actor,
    updated_at = NOW()
  WHERE id = p_application_id
    AND deleted_at IS NULL
    AND status = 'under_review'
    AND reviewed = true
  RETURNING * INTO v_app;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application must be under review and marked reviewed before approval';
  END IF;

  RETURN v_app;
END;
$$;


ALTER FUNCTION "public"."approve_application"("p_application_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."auth_user_credit_officer_loan_type_fallback"("p_user_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  SELECT COALESCE(
    NULLIF(au.raw_user_meta_data->>'credit_officer_loan_type', ''),
    NULLIF(au.raw_app_meta_data->>'credit_officer_loan_type', ''),
    NULLIF(au.raw_user_meta_data->>'loan_type', ''),
    NULLIF(au.raw_app_meta_data->>'loan_type', '')
  )
  FROM auth.users au
  WHERE au.id = p_user_id
  LIMIT 1;
$$;


ALTER FUNCTION "public"."auth_user_credit_officer_loan_type_fallback"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."auth_user_role_fallback"("p_user_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  SELECT COALESCE(
    NULLIF(au.raw_user_meta_data->>'role', ''),
    NULLIF(au.raw_user_meta_data->>'app_role', ''),
    NULLIF(au.raw_app_meta_data->>'app_role', ''),
    NULLIF(au.raw_app_meta_data->>'role', ''),
    public.infer_app_role_from_email(au.email)
  )
  FROM auth.users au
  WHERE au.id = p_user_id
  LIMIT 1;
$$;


ALTER FUNCTION "public"."auth_user_role_fallback"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."auth_user_status_fallback"("p_user_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  SELECT COALESCE(
    NULLIF(au.raw_user_meta_data->>'status', ''),
    NULLIF(au.raw_app_meta_data->>'status', ''),
    'active'
  )
  FROM auth.users au
  WHERE au.id = p_user_id
  LIMIT 1;
$$;


ALTER FUNCTION "public"."auth_user_status_fallback"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."auto_populate_document_application_id"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  -- If application_id is not set and entity_type is 'application', use entity_id
  IF NEW.application_id IS NULL AND NEW.entity_type = 'application' THEN
    NEW.application_id := NEW.entity_id;
  END IF;
  
  -- If application_id is still NULL and entity_type is 'client', find latest application
  IF NEW.application_id IS NULL AND NEW.entity_type = 'client' THEN
    SELECT la.id INTO NEW.application_id
    FROM public.loan_applications la
    WHERE la.client_id = NEW.entity_id
    ORDER BY la.created_at DESC
    LIMIT 1;
  END IF;
  
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."auto_populate_document_application_id"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."auto_populate_document_application_id"() IS 'Auto-populates application_id based on entity_type and entity_id when inserting documents';



CREATE OR REPLACE FUNCTION "public"."calculate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_interest_method" character varying, "p_repayment_start_delay" integer, "p_start_date" "date") RETURNS TABLE("payment_number" integer, "due_date" "date", "principal_amount" numeric, "interest_amount" numeric, "total_amount" numeric, "balance_after_payment" numeric)
    LANGUAGE "plpgsql"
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


ALTER FUNCTION "public"."calculate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_interest_method" character varying, "p_repayment_start_delay" integer, "p_start_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_credit_officer_access_product"("p_type" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE
    WHEN public.is_credit_officer_only_user() THEN COALESCE(p_type, '') = COALESCE(public.current_user_credit_officer_loan_type(), '')
    ELSE true
  END;
$$;


ALTER FUNCTION "public"."can_credit_officer_access_product"("p_type" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."clear_mfa_recovery_codes"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.user_mfa_recovery_codes
  SET replaced_at = now()
  WHERE user_id = auth.uid()
    AND used_at IS NULL
    AND replaced_at IS NULL;
END;
$$;


ALTER FUNCTION "public"."clear_mfa_recovery_codes"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."repayments" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "repayment_number" character varying(50) NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "schedule_id" "uuid",
    "payment_date" "date" NOT NULL,
    "amount" numeric(18,2) NOT NULL,
    "principal_amount" numeric(18,2) NOT NULL,
    "interest_amount" numeric(18,2) NOT NULL,
    "penalty_amount" numeric(18,2) DEFAULT 0 NOT NULL,
    "payment_method" character varying(20) NOT NULL,
    "reference_number" character varying(255),
    "receipt_number" character varying(255),
    "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "recorded_by_user_id" "uuid",
    "confirmed_by_user_id" "uuid",
    "notes" "text",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "deleted_at" timestamp without time zone,
    "payment_state" "text" DEFAULT 'full'::"text" NOT NULL,
    "received_amount" numeric(14,2) DEFAULT 0,
    "loan_sync_applied_at" timestamp with time zone,
    CONSTRAINT "repayments_payment_method_check" CHECK ((("payment_method")::"text" = ANY ((ARRAY['bank_transfer'::character varying, 'mobile_money'::character varying, 'cash'::character varying, 'cheque'::character varying, 'payroll_deduction'::character varying])::"text"[]))),
    CONSTRAINT "repayments_payment_state_check" CHECK (("payment_state" = ANY (ARRAY['full'::"text", 'partial'::"text"]))),
    CONSTRAINT "repayments_received_amount_nonnegative" CHECK (("received_amount" >= (0)::numeric)),
    CONSTRAINT "repayments_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'confirmed'::character varying, 'reversed'::character varying, 'failed'::character varying])::"text"[])))
);


ALTER TABLE "public"."repayments" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."confirm_repayment"("p_repayment_id" "uuid") RETURNS "public"."repayments"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_repayment public.repayments%ROWTYPE;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin')
      AND u.deleted_at IS NULL
  )
  INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'User is not allowed to confirm repayments';
  END IF;

  UPDATE public.repayments
  SET
    status = 'confirmed',
    confirmed_by_user_id = v_actor,
    updated_at = NOW()
  WHERE id = p_repayment_id
    AND deleted_at IS NULL
    AND status <> 'confirmed'
  RETURNING * INTO v_repayment;

  IF NOT FOUND THEN
    SELECT *
    INTO v_repayment
    FROM public.repayments r
    WHERE r.id = p_repayment_id
      AND r.deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Repayment not found';
    END IF;
  END IF;

  RETURN v_repayment;
END;
$$;


ALTER FUNCTION "public"."confirm_repayment"("p_repayment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."consume_mfa_recovery_code"("p_code_hash" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_row_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT id
  INTO v_row_id
  FROM public.user_mfa_recovery_codes
  WHERE user_id = auth.uid()
    AND code_hash = p_code_hash
    AND used_at IS NULL
    AND replaced_at IS NULL
  LIMIT 1;

  IF v_row_id IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.user_mfa_recovery_codes
  SET used_at = now()
  WHERE id = v_row_id;

  RETURN TRUE;
END;
$$;


ALTER FUNCTION "public"."consume_mfa_recovery_code"("p_code_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_loan_from_approved_application"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$DECLARE
  v_loan_id UUID;
  v_loan_number TEXT;
  v_product_record RECORD;
  v_application_date DATE;
  v_approved_date DATE;
  v_start_date DATE;
  v_repayment_start_delay INT;
  v_interest_method VARCHAR;
  v_schedule_record RECORD;
BEGIN
  -- Only proceed if status changed to 'approved' and wasn't already approved
  IF NEW.status = 'approved' AND (OLD.status IS NULL OR OLD.status != 'approved') THEN
    -- Check if loan already exists for this application
    SELECT id INTO v_loan_id
    FROM loans
    WHERE application_id = NEW.id
    LIMIT 1;
    
    IF v_loan_id IS NOT NULL THEN
      -- Loan already exists, skip creation
      RETURN NEW;
    END IF;
    
    -- Get product details for interest_method and repayment_start_delay
    SELECT interest_method, repayment_start_delay
    INTO v_product_record
    FROM loan_products
    WHERE id = NEW.product_id;
    
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Loan product not found for application %', NEW.id;
    END IF;
    
    v_interest_method := v_product_record.interest_method;
    v_repayment_start_delay := COALESCE(v_product_record.repayment_start_delay, 1);
    
    -- Generate loan number
    v_loan_number := generate_loan_number();
    
    -- Set dates
    v_application_date := COALESCE(NEW.approved_at::DATE, CURRENT_DATE);
    v_approved_date := COALESCE(NEW.approved_at::DATE, CURRENT_DATE);
    v_start_date := v_approved_date; -- Start date is when approved (can be adjusted)
    
    -- Create the loan record
    INSERT INTO loans (
      loan_number,
      application_id,
      client_id,
      product_id,
      principal_amount,
      interest_rate,
      processing_fee,
      total_interest,
      total_amount,
      monthly_payment,
      term_months,
      interest_method,
      repayment_start_delay,
      application_date,
      approved_date,
      start_date,
      maturity_date,
      next_payment_date,
      status,
      total_paid,
      principal_paid,
      interest_paid,
      outstanding_principal,
      outstanding_interest,
      total_outstanding,
      days_overdue,
      payments_made,
      payments_remaining,
      approved_by_user_id,
      notes,
      internal_notes,
      created_at,
      updated_at
    ) VALUES (
      v_loan_number,
      NEW.id,
      NEW.client_id,
      NEW.product_id,
      NEW.amount,
      NEW.interest_rate,
      NEW.processing_fee,
      NEW.total_interest,
      NEW.total_amount,
      NEW.monthly_payment,
      NEW.term,
      v_interest_method,
      v_repayment_start_delay,
      v_application_date,
      v_approved_date,
      v_start_date,
      (v_start_date + (NEW.term || ' months')::INTERVAL)::DATE,
      (v_start_date + (v_repayment_start_delay || ' months')::INTERVAL)::DATE,
      'pending',
      0,
      0,
      0,
      NEW.amount,
      0,
      NEW.total_amount,
      0,
      0,
      NEW.term,
      NEW.approved_by_user_id,
      NEW.notes,
      NEW.internal_notes,
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP
    )
    RETURNING id INTO v_loan_id;
    
    -- Create repayment schedules
    FOR v_schedule_record IN 
      SELECT * FROM calculate_repayment_schedule(
        NEW.amount,
        NEW.interest_rate,
        NEW.term,
        v_interest_method,
        v_repayment_start_delay,
        v_start_date
      )
    LOOP
      INSERT INTO repayment_schedules (
        loan_id,
        payment_number,
        due_date,
        principal_amount,
        interest_amount,
        total_amount,
        balance_after_payment,
        status,
        paid_amount,
        penalty_amount,
        created_at,
        updated_at
      ) VALUES (
        v_loan_id,
        v_schedule_record.payment_number,
        v_schedule_record.due_date,
        v_schedule_record.principal_amount,
        v_schedule_record.interest_amount,
        v_schedule_record.total_amount,
        v_schedule_record.balance_after_payment,
        'pending',
        0,
        0,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      );
    END LOOP;
    
  END IF;
  
  RETURN NEW;
END;$$;


ALTER FUNCTION "public"."create_loan_from_approved_application"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_repayment_schedule"("p_loan_id" "uuid", "p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_first_due_date" "date", "p_interest_method" "text" DEFAULT 'simple_compound'::"text", "p_repayment_start_delay_days" integer DEFAULT 0, "p_payment_number_offset" integer DEFAULT 0, "p_replace_unpaid" boolean DEFAULT false) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."create_repayment_schedule"("p_loan_id" "uuid", "p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_first_due_date" "date", "p_interest_method" "text", "p_repayment_start_delay_days" integer, "p_payment_number_offset" integer, "p_replace_unpaid" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."current_user_credit_officer_loan_type"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  SELECT COALESCE(
    u.credit_officer_loan_type::text,
    public.auth_user_credit_officer_loan_type_fallback(auth.uid())
  )
  FROM auth.users au
  LEFT JOIN public.users u
    ON u.id = au.id
   AND u.deleted_at IS NULL
  WHERE au.id = auth.uid()
    AND COALESCE(u.status::text, public.auth_user_status_fallback(auth.uid())) = 'active'
  LIMIT 1;
$$;


ALTER FUNCTION "public"."current_user_credit_officer_loan_type"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."current_user_role"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  SELECT COALESCE(
    r.app_role::text,
    u.role::text,
    public.auth_user_role_fallback(auth.uid())
  )
  FROM auth.users au
  LEFT JOIN public.users u
    ON u.id = au.id
   AND u.deleted_at IS NULL
  LEFT JOIN public.roles r
    ON r.id = u.role_id
   AND r.deleted_at IS NULL
  WHERE au.id = auth.uid()
    AND COALESCE(u.status::text, public.auth_user_status_fallback(auth.uid())) = 'active'
  LIMIT 1;
$$;


ALTER FUNCTION "public"."current_user_role"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."penalty_accruals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "accrual_date" "date" NOT NULL,
    "outstanding_balance" numeric(15,2) NOT NULL,
    "penalty_rate" numeric(5,2) NOT NULL,
    "penalty_amount" numeric(15,2) NOT NULL,
    "days_past_due" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'accrued'::"text" NOT NULL,
    "amount" numeric(15,2) DEFAULT 0 NOT NULL,
    "provenance" "text" DEFAULT 'system_accrual'::"text" NOT NULL,
    CONSTRAINT "penalty_accruals_provenance_check" CHECK (((("status" = 'on_time'::"text") AND ("provenance" = 'manual_mark'::"text")) OR (("status" = 'accrued'::"text") AND ("provenance" = 'system_accrual'::"text")))),
    CONSTRAINT "penalty_accruals_status_check" CHECK (("status" = ANY (ARRAY['accrued'::"text", 'on_time'::"text"])))
);


ALTER TABLE "public"."penalty_accruals" OWNER TO "postgres";


COMMENT ON TABLE "public"."penalty_accruals" IS 'Daily penalty accrual records for loans. Immutable records for audit trail and recalculation purposes.';



COMMENT ON COLUMN "public"."penalty_accruals"."loan_id" IS 'Reference to the loan';



COMMENT ON COLUMN "public"."penalty_accruals"."accrual_date" IS 'Date when penalty was accrued (calendar date)';



COMMENT ON COLUMN "public"."penalty_accruals"."outstanding_balance" IS 'Outstanding balance at the time of accrual (used for calculation)';



COMMENT ON COLUMN "public"."penalty_accruals"."penalty_rate" IS 'Penalty rate used for calculation (typically 5%)';



COMMENT ON COLUMN "public"."penalty_accruals"."penalty_amount" IS 'Daily penalty amount accrued';



COMMENT ON COLUMN "public"."penalty_accruals"."days_past_due" IS 'Number of days past due on the accrual date';



COMMENT ON COLUMN "public"."penalty_accruals"."status" IS 'Penalty handling state for the month (accrued or on_time)';



COMMENT ON COLUMN "public"."penalty_accruals"."amount" IS 'Recorded handled amount for the month; zero for on_time months';



COMMENT ON COLUMN "public"."penalty_accruals"."provenance" IS 'Where the penalty handling decision came from (manual_mark or system_accrual)';



CREATE OR REPLACE FUNCTION "public"."delete_penalty_accrual"("p_penalty_accrual_id" "uuid", "p_reason" "text" DEFAULT NULL::"text") RETURNS "public"."penalty_accruals"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_penalty public.penalty_accruals%ROWTYPE;
  v_latest_penalty_id uuid;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin', 'credit_officer')
      AND u.deleted_at IS NULL
  )
  INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'User is not allowed to delete penalty accruals';
  END IF;

  SELECT *
  INTO v_penalty
  FROM public.penalty_accruals pa
  WHERE pa.id = p_penalty_accrual_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Penalty accrual not found';
  END IF;

  SELECT pa.id
  INTO v_latest_penalty_id
  FROM public.penalty_accruals pa
  WHERE pa.loan_id = v_penalty.loan_id
  ORDER BY pa.accrual_date DESC, pa.created_at DESC, pa.id DESC
  LIMIT 1;

  IF v_latest_penalty_id IS DISTINCT FROM v_penalty.id THEN
    RAISE EXCEPTION 'Delete the most recent penalty month first to preserve compounded history';
  END IF;

  DELETE FROM public.penalty_accruals
  WHERE id = v_penalty.id;

  INSERT INTO public.loan_audit_logs (
    loan_id,
    event_type,
    event_description,
    old_value,
    new_value,
    changed_by_user_id
  ) VALUES (
    v_penalty.loan_id,
    'manual_override',
    format(
      'Deleted penalty accrual for %s%s',
      to_char(v_penalty.accrual_date, 'YYYY-MM-DD'),
      CASE WHEN NULLIF(trim(p_reason), '') IS NOT NULL THEN format(' (%s)', NULLIF(trim(p_reason), '')) ELSE '' END
    ),
    jsonb_build_object(
      'accrual_date', v_penalty.accrual_date,
      'outstanding_balance', v_penalty.outstanding_balance,
      'penalty_amount', v_penalty.penalty_amount,
      'amount', v_penalty.amount,
      'status', v_penalty.status,
      'days_past_due', v_penalty.days_past_due
    ),
    jsonb_build_object(
      'deleted', true,
      'deleted_reason', NULLIF(trim(p_reason), '')
    ),
    v_actor
  );

  PERFORM public.reconcile_loan_from_factual_tables(
    v_penalty.loan_id,
    public.get_business_date()
  );

  RETURN v_penalty;
END;
$$;


ALTER FUNCTION "public"."delete_penalty_accrual"("p_penalty_accrual_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."dispatch_pending_emails"("api_key" "text", "from_email" "text", "limit_count" integer DEFAULT 25) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  r record;
  sent_count int := 0;
begin
  for r in
    select id, recipient_email, subject, body
    from public.email_notification_queue
    where status = 'pending'
    order by created_at asc
    limit limit_count
  loop
    begin
      perform net.http_post(
        url := 'https://api.resend.com/emails',
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || api_key,
          'Content-Type', 'application/json'
        ),
        body := jsonb_build_object(
          'from', from_email,
          'to', jsonb_build_array(r.recipient_email),
          'subject', r.subject,
          'text', r.body
        )
      );

      update public.email_notification_queue
      set status = 'sent'
      where id = r.id;

      sent_count := sent_count + 1;
    exception
      when others then
        update public.email_notification_queue
        set status = 'failed',
            metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('error', sqlerrm)
        where id = r.id;
    end;
  end loop;

  return sent_count;
end;
$$;


ALTER FUNCTION "public"."dispatch_pending_emails"("api_key" "text", "from_email" "text", "limit_count" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_application_approval_actor"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text := public.current_user_role();
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('approved', 'rejected') AND COALESCE(OLD.status, '') <> NEW.status THEN
    IF v_actor IS NULL THEN
      RAISE EXCEPTION 'Authenticated actor required for decision';
    END IF;

    IF COALESCE(v_actor_role, '') NOT IN ('admin', 'super_admin') THEN
      RAISE EXCEPTION 'Only super admins and admins can approve or reject applications';
    END IF;
  END IF;

  IF NEW.status = 'approved' AND COALESCE(OLD.status, '') <> 'approved' THEN
    IF NEW.reviewed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Application must be reviewed before approval';
    END IF;

    IF NEW.approved_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'approved_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  IF NEW.status = 'rejected' AND COALESCE(OLD.status, '') <> 'rejected' THEN
    IF COALESCE(OLD.status, '') <> 'under_review' THEN
      RAISE EXCEPTION 'Only applications under review can be rejected';
    END IF;

    IF NEW.rejected_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'rejected_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_application_approval_actor"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_application_creator_for_submit_and_assignment"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text := public.current_user_role();
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Submit action: creator OR super_admin OR admin OR head_of_credit.
  IF NEW.status = 'submitted' AND COALESCE(OLD.status, '') <> 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can submit this application';
    END IF;

    IF OLD.created_by_user_id <> v_actor
       AND COALESCE(v_actor_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can submit this application';
    END IF;

    IF NEW.submitted_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'submitted_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  -- Reviewer assignment: creator OR super_admin OR admin OR head_of_credit.
  IF NEW.status = 'under_review' AND COALESCE(OLD.status, '') = 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can assign a reviewer';
    END IF;

    IF OLD.created_by_user_id <> v_actor
       AND COALESCE(v_actor_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can assign a reviewer';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_application_creator_for_submit_and_assignment"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_application_document_uploader_is_creator"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text := public.current_user_role();
  v_application_id uuid;
  v_application_creator uuid;
  v_uploaded_by_role text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  IF NEW.entity_type <> 'application' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_application_id := NEW.entity_id::uuid;
  EXCEPTION
    WHEN others THEN
      RAISE EXCEPTION 'Invalid application id for application document';
  END;

  SELECT la.created_by_user_id
  INTO v_application_creator
  FROM public.loan_applications la
  WHERE la.id = v_application_id
    AND la.deleted_at IS NULL;

  IF v_application_creator IS NULL THEN
    RAISE EXCEPTION 'Application not found for document upload';
  END IF;

  IF auth.role() = 'service_role' THEN
    IF NEW.uploaded_by_user_id IS NULL THEN
      RAISE EXCEPTION 'uploaded_by_user_id is required for service role application uploads';
    END IF;

    SELECT public.user_app_role(NEW.uploaded_by_user_id)
    INTO v_uploaded_by_role;

    IF NEW.uploaded_by_user_id <> v_application_creator
       AND COALESCE(v_uploaded_by_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Application document uploader must be creator, super admin, admin, or head of credit';
    END IF;
    RETURN NEW;
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authenticated actor required for application document upload';
  END IF;

  IF v_actor <> v_application_creator
     AND COALESCE(v_actor_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
    RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can upload application documents';
  END IF;

  IF NEW.uploaded_by_user_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'uploaded_by_user_id must be the current authenticated actor';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_application_document_uploader_is_creator"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."evaluate_loans_daily"() RETURNS TABLE("loans_processed" integer, "status_changes" integer, "penalty_accruals" integer, "notices_generated" integer, "threshold_flags" integer, "errors" "text"[])
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_result RECORD;
  v_monthly_rows INTEGER := 0;
  v_removed_backdated_rows INTEGER := 0;
BEGIN
  IF to_regprocedure('public.evaluate_loans_daily_base()') IS NULL THEN
    RAISE EXCEPTION 'evaluate_loans_daily_base() not found';
  END IF;

  SELECT *
  INTO v_result
  FROM public.evaluate_loans_daily_base();

  v_monthly_rows := COALESCE(public.accrue_reducing_balance_penalties_monthly(public.get_business_date()), 0);
  v_removed_backdated_rows := COALESCE(public.remove_system_backdated_penalty_accruals(public.get_business_date()), 0);

  PERFORM public.reconcile_reducing_balance_penalty_totals(public.get_business_date());
  PERFORM public.reconcile_backdated_manual_penalty_totals(public.get_business_date());

  RETURN QUERY
  SELECT
    COALESCE(v_result.loans_processed, 0),
    COALESCE(v_result.status_changes, 0),
    GREATEST(COALESCE(v_result.penalty_accruals, 0) + v_monthly_rows - v_removed_backdated_rows, 0),
    COALESCE(v_result.notices_generated, 0),
    COALESCE(v_result.threshold_flags, 0),
    COALESCE(v_result.errors, ARRAY[]::TEXT[]);
END;
$$;


ALTER FUNCTION "public"."evaluate_loans_daily"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."evaluate_loans_daily"() IS 'Daily evaluation wrapper. Runs base evaluator, recomputes reducing-balance monthly compounded penalties (base before penalty + monthly penalty), then reconciles total_outstanding as latest_base + latest_penalty as-of business date.';



CREATE OR REPLACE FUNCTION "public"."evaluate_loans_daily_base"() RETURNS TABLE("loans_processed" integer, "status_changes" integer, "penalty_accruals" integer, "notices_generated" integer, "threshold_flags" integer, "errors" "text"[])
    LANGUAGE "plpgsql"
    AS $$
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
$$;


ALTER FUNCTION "public"."evaluate_loans_daily_base"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."evaluate_loans_daily_base"() IS 'Daily evaluation for loans. Overdue/grace/penalized state is based on contractual due date. Penalties accrue monthly on compounded outstanding base (principal+interest outstanding + accrued penalties) after grace. Loans are never auto-defaulted; defaulting is manual.';



CREATE OR REPLACE FUNCTION "public"."finalize_payment_intent"("p_tx_ref" "text", "p_verification" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_intent payment_intents%ROWTYPE;
  v_verification_status TEXT;
  v_amount NUMERIC;
  v_currency TEXT;
BEGIN
  SELECT * INTO v_intent
  FROM payment_intents
  WHERE tx_ref = p_tx_ref
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment intent not found for tx_ref %', p_tx_ref;
  END IF;

  IF v_intent.status = 'completed' THEN
    RETURN jsonb_build_object(
      'status', 'completed',
      'already_processed', true,
      'tx_ref', v_intent.tx_ref,
      'intent_kind', v_intent.intent_kind
    );
  END IF;

  v_verification_status := LOWER(COALESCE(p_verification->>'status', ''));
  v_currency := UPPER(COALESCE(p_verification->'data'->>'currency', p_verification->>'currency', ''));

  IF v_verification_status <> 'success' THEN
    UPDATE payment_intents
    SET
      status = 'failed',
      verification_response = COALESCE(p_verification, '{}'::jsonb),
      error_message = 'Payment verification failed'
    WHERE tx_ref = p_tx_ref;

    RETURN jsonb_build_object(
      'status', 'failed',
      'already_processed', false,
      'tx_ref', p_tx_ref,
      'reason', 'verification_failed'
    );
  END IF;

  IF v_currency = '' THEN
    v_currency := v_intent.currency;
  END IF;

  v_amount := NULL;
  BEGIN
    v_amount := NULLIF(COALESCE(p_verification->'data'->>'amount', p_verification->>'amount', ''), '')::NUMERIC;
  EXCEPTION
    WHEN others THEN
      v_amount := NULL;
  END;

  IF v_amount IS NOT NULL AND v_amount < v_intent.amount THEN
    UPDATE payment_intents
    SET
      status = 'failed',
      verification_response = COALESCE(p_verification, '{}'::jsonb),
      error_message = format('Payment amount mismatch: expected %s, got %s', v_intent.amount, v_amount)
    WHERE tx_ref = p_tx_ref;

    RETURN jsonb_build_object(
      'status', 'failed',
      'already_processed', false,
      'tx_ref', p_tx_ref,
      'reason', 'amount_mismatch'
    );
  END IF;

  IF v_currency <> '' AND v_currency <> UPPER(v_intent.currency) THEN
    UPDATE payment_intents
    SET
      status = 'failed',
      verification_response = COALESCE(p_verification, '{}'::jsonb),
      error_message = format('Payment currency mismatch: expected %s, got %s', v_intent.currency, v_currency)
    WHERE tx_ref = p_tx_ref;

    RETURN jsonb_build_object(
      'status', 'failed',
      'already_processed', false,
      'tx_ref', p_tx_ref,
      'reason', 'currency_mismatch'
    );
  END IF;

  UPDATE payment_intents
  SET
    status = 'processing',
    verification_response = COALESCE(p_verification, '{}'::jsonb),
    error_message = NULL
  WHERE tx_ref = p_tx_ref;

  UPDATE payment_intents
  SET
    status = 'completed',
    verification_response = COALESCE(p_verification, '{}'::jsonb),
    completed_at = NOW(),
    error_message = NULL
  WHERE tx_ref = p_tx_ref;

  RETURN jsonb_build_object(
    'status', 'completed',
    'already_processed', false,
    'tx_ref', p_tx_ref,
    'intent_kind', v_intent.intent_kind
  );
END;
$$;


ALTER FUNCTION "public"."finalize_payment_intent"("p_tx_ref" "text", "p_verification" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_audit_logs"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user uuid := NULL;
  v_old jsonb := NULL;
  v_new jsonb := NULL;
  v_entity_id uuid := NULL;
BEGIN
  -- attempt to read session user
  BEGIN
    v_user := current_setting('app.current_user', true)::uuid;
  EXCEPTION WHEN others THEN
    v_user := NULL;
  END;

  IF TG_OP = 'INSERT' THEN
    v_old := NULL;
    v_new := to_jsonb(NEW);
    BEGIN
      v_entity_id := NEW.id;
    EXCEPTION WHEN others THEN
      v_entity_id := NULL;
    END;
  ELSIF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    v_new := to_jsonb(NEW);
    BEGIN
      v_entity_id := COALESCE(NEW.id, OLD.id);
    EXCEPTION WHEN others THEN
      v_entity_id := NULL;
    END;
  ELSIF TG_OP = 'DELETE' THEN
    v_old := to_jsonb(OLD);
    v_new := NULL;
    BEGIN
      v_entity_id := OLD.id;
    EXCEPTION WHEN others THEN
      v_entity_id := NULL;
    END;
  END IF;

  INSERT INTO public.audit_logs (
    user_id,
    action,
    entity_type,
    entity_id,
    old_values,
    new_values,
    ip_address,
    user_agent,
    created_at
  )
  VALUES (
    v_user,
    TG_OP,
    TG_TABLE_NAME,
    v_entity_id,
    v_old,
    v_new,
    current_setting('audit.ip_address', true),
    current_setting('audit.user_agent', true),
    now()
  );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_audit_logs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_create_reversal"("original_journal_id" "uuid", "reason" "text", "requested_by" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_orig RECORD;
  v_rev_journal uuid;
  v_rev_number text;
BEGIN
  SELECT * INTO v_orig FROM public.financial_journal WHERE id = original_journal_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original journal % not found', original_journal_id;
  END IF;

  v_rev_number := concat('J-REV-', to_char(now(),'YYYYMMDD'), '-', substring(gen_random_uuid()::text,1,6));

  INSERT INTO public.financial_journal (
    journal_number, journal_type, related_entity_type, related_entity_id,
    amount, currency, debit_account, credit_account,
    posted, posted_at, created_by_user_id, created_at, metadata
  ) VALUES (
    v_rev_number,
    'reversal',
    v_orig.related_entity_type,
    v_orig.related_entity_id,
    v_orig.amount,
    COALESCE(v_orig.currency, 'MWK'),
    v_orig.credit_account, -- reverse accounts
    v_orig.debit_account,
    TRUE,
    now(),
    requested_by,
    now(),
    jsonb_build_object('reversal_of', original_journal_id::text, 'reason', reason)
  ) RETURNING id INTO v_rev_journal;

  INSERT INTO public.financial_journal_entries (journal_id, entry_type, account, amount, created_at)
  SELECT v_rev_journal,
         CASE WHEN entry_type = 'debit' THEN 'credit' ELSE 'debit' END,
         account,
         amount,
         now()
  FROM public.financial_journal_entries
  WHERE journal_id = original_journal_id;

  RETURN v_rev_journal;
END;
$$;


ALTER FUNCTION "public"."fn_create_reversal"("original_journal_id" "uuid", "reason" "text", "requested_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_on_repayment_confirm"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_loan_row RECORD;
  v_journal_id uuid;
  v_journal_number text;
  v_existing_journal uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status = 'confirmed' AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    SELECT * INTO v_loan_row FROM public.loans WHERE id = NEW.loan_id FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Loan % not found for repayment %', NEW.loan_id, NEW.id;
    END IF;

    SELECT id INTO v_existing_journal
      FROM public.financial_journal
     WHERE metadata->>'repayment_id' = NEW.id::text
     LIMIT 1;

    IF FOUND THEN
      RETURN NEW; -- already posted
    END IF;

    v_journal_number := concat('J-', to_char(now(), 'YYYYMMDD'), '-', substring(gen_random_uuid()::text,1,6));

    INSERT INTO public.financial_journal (
      journal_number,
      journal_type,
      related_entity_type,
      related_entity_id,
      amount,
      currency,
      debit_account,
      credit_account,
      posted,
      posted_at,
      created_by_user_id,
      created_at,
      metadata
    ) VALUES (
      v_journal_number,
      'repayment',
      'repayment',
      NEW.id,
      NEW.amount,
      'MWK',  -- default currency used because loans.currency column does not exist
      'cash',
      'loan_receivable',
      TRUE,
      now(),
      NEW.recorded_by_user_id,
      now(),
      jsonb_build_object('repayment_id', NEW.id::text, 'loan_id', NEW.loan_id::text, 'source', 'trigger')
    )
    RETURNING id INTO v_journal_id;

    INSERT INTO public.financial_journal_entries (journal_id, entry_type, account, amount, created_at)
    VALUES
      (v_journal_id, 'debit', 'cash', NEW.amount, now()),
      (v_journal_id, 'credit', 'loan_receivable', NEW.amount, now());

    UPDATE public.loans
    SET
      total_paid = COALESCE(total_paid,0) + NEW.amount,
      principal_paid = COALESCE(principal_paid,0) + COALESCE(NEW.principal_amount,0),
      interest_paid = COALESCE(interest_paid,0) + COALESCE(NEW.interest_amount,0),
      outstanding_principal = GREATEST(COALESCE(outstanding_principal,0) - COALESCE(NEW.principal_amount,0), 0),
      outstanding_interest = GREATEST(COALESCE(outstanding_interest,0) - COALESCE(NEW.interest_amount,0), 0),
      total_outstanding = GREATEST((COALESCE(outstanding_principal,0) - COALESCE(NEW.principal_amount,0)) + (COALESCE(outstanding_interest,0) - COALESCE(NEW.interest_amount,0)),0),
      payments_made = COALESCE(payments_made,0) + 1,
      payments_remaining = GREATEST(COALESCE(payments_remaining,0) - 1, 0),
      last_payment_date = now()
    WHERE id = NEW.loan_id;

    IF NEW.schedule_id IS NOT NULL THEN
      UPDATE public.repayment_schedules
      SET status = 'paid', paid_date = NEW.payment_date, paid_amount = COALESCE(NEW.amount,0)
      WHERE id = NEW.schedule_id;
    END IF;

  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_on_repayment_confirm"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_populate_validate_repayment_loan"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_schedule_loan_id uuid;
BEGIN
  IF NEW.schedule_id IS NOT NULL THEN
    SELECT loan_id INTO v_schedule_loan_id
    FROM public.repayment_schedules
    WHERE id = NEW.schedule_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid schedule_id: % (no repayment_schedules row found)', NEW.schedule_id;
    END IF;

    IF NEW.loan_id IS NULL THEN
      NEW.loan_id := v_schedule_loan_id;
    ELSIF NEW.loan_id IS DISTINCT FROM v_schedule_loan_id THEN
      RAISE EXCEPTION 'repayments.loan_id (%) does not match repayment_schedules.loan_id (%) for schedule_id %',
        NEW.loan_id, v_schedule_loan_id, NEW.schedule_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_populate_validate_repayment_loan"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_validate_repayment_schedule_match"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_schedule_loan_id uuid;
BEGIN
  -- only validate if a schedule_id is provided
  IF NEW.schedule_id IS NOT NULL THEN
    SELECT loan_id INTO v_schedule_loan_id
    FROM repayment_schedules
    WHERE id = NEW.schedule_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid schedule_id: % (no repayment_schedules row found)', NEW.schedule_id;
    END IF;

    IF v_schedule_loan_id IS DISTINCT FROM NEW.loan_id THEN
      RAISE EXCEPTION 'repayments.loan_id (%) does not match repayment_schedules.loan_id (%) for schedule_id %',
        NEW.loan_id, v_schedule_loan_id, NEW.schedule_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_validate_repayment_schedule_match"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_loan_number"() RETURNS "text"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  year_prefix TEXT;
  last_number TEXT;
  last_sequence INT;
  next_sequence TEXT;
BEGIN
  year_prefix := 'LOAN-' || EXTRACT(YEAR FROM CURRENT_DATE) || '-';
  
  -- Get the latest loan number for this year
  SELECT loan_number INTO last_number
  FROM loans
  WHERE loan_number LIKE year_prefix || '%'
  ORDER BY loan_number DESC
  LIMIT 1;
  
  IF last_number IS NULL THEN
    RETURN year_prefix || '0001';
  END IF;
  
  last_sequence := CAST(SUBSTRING(last_number FROM LENGTH(year_prefix) + 1) AS INT);
  next_sequence := LPAD((last_sequence + 1)::TEXT, 4, '0');
  
  RETURN year_prefix || next_sequence;
END;
$$;


ALTER FUNCTION "public"."generate_loan_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_start_date" "date", "p_repayment_start_delay_days" integer DEFAULT 0, "p_interest_method" "text" DEFAULT 'simple_compound'::"text") RETURNS TABLE("payment_number" integer, "due_date" "date", "principal_amount" numeric, "interest_amount" numeric, "total_amount" numeric, "balance_after_payment" numeric)
    LANGUAGE "plpgsql"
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


ALTER FUNCTION "public"."generate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_start_date" "date", "p_repayment_start_delay_days" integer, "p_interest_method" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_preferences" (
    "user_id" "uuid" NOT NULL,
    "email_notifications" boolean DEFAULT true NOT NULL,
    "whatsapp_notifications" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "session_timeout_minutes" integer DEFAULT 30 NOT NULL,
    CONSTRAINT "user_preferences_session_timeout_minutes_check" CHECK ((("session_timeout_minutes" >= 5) AND ("session_timeout_minutes" <= 480)))
);


ALTER TABLE "public"."user_preferences" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_preferences"() RETURNS "public"."user_preferences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid uuid;
  v_row public.user_preferences;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT *
  INTO v_row
  FROM public.user_preferences
  WHERE user_id = v_uid;

  IF v_row.user_id IS NULL THEN
    INSERT INTO public.user_preferences (user_id)
    VALUES (v_uid)
    RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;


ALTER FUNCTION "public"."get_user_preferences"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_profile"("user_id" "uuid") RETURNS TABLE("id" "uuid", "name" "text", "email" "text", "role" "text", "credit_officer_loan_type" "text", "status" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF auth.uid() = user_id THEN
    RETURN QUERY
    SELECT
      u.id,
      u.name,
      u.email,
      u.role,
      u.credit_officer_loan_type,
      u.status
    FROM users u
    WHERE u.id = user_id
      AND u.deleted_at IS NULL;
  ELSE
    RAISE EXCEPTION 'Unauthorized: You can only fetch your own profile';
  END IF;
END;
$$;


ALTER FUNCTION "public"."get_user_profile"("user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."infer_app_role_from_email"("p_email" "text") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE normalized
    WHEN 'superadmin' THEN 'super_admin'
    WHEN 'admin' THEN 'admin'
    WHEN 'creditofficer' THEN 'credit_officer'
    WHEN 'headofcredit' THEN 'head_of_credit'
    WHEN 'recovery' THEN 'recovery'
    ELSE NULL
  END
  FROM (
    SELECT regexp_replace(lower(split_part(COALESCE(p_email, ''), '@', 1)), '[^a-z0-9]+', '', 'g') AS normalized
  ) email_parts;
$$;


ALTER FUNCTION "public"."infer_app_role_from_email"("p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin_user"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(public.current_user_role(), '') IN ('admin', 'super_admin');
$$;


ALTER FUNCTION "public"."is_admin_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_credit_officer_only_user"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(public.current_user_role(), '') = 'credit_officer'
    AND COALESCE(public.current_user_credit_officer_loan_type(), '') <> '';
$$;


ALTER FUNCTION "public"."is_credit_officer_only_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_credit_officer_user"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(public.current_user_role(), '') IN ('credit_officer', 'head_of_credit');
$$;


ALTER FUNCTION "public"."is_credit_officer_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_head_of_credit_user"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'head_of_credit'
      AND u.deleted_at IS NULL
  );
$$;


ALTER FUNCTION "public"."is_head_of_credit_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."list_assignable_reviewers"() RETURNS TABLE("id" "uuid", "name" "text", "email" "text", "role" "text", "credit_officer_loan_type" "text", "status" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_caller_role text := public.current_user_role();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF COALESCE(v_caller_role, '') NOT IN ('admin', 'super_admin', 'credit_officer', 'head_of_credit') THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.name,
    u.email,
    public.user_app_role(u.id) AS role,
    u.credit_officer_loan_type,
    u.status
  FROM public.users u
  WHERE public.user_app_role(u.id) = 'head_of_credit'
    AND u.status = 'active'
    AND u.deleted_at IS NULL
    AND u.id <> auth.uid()
  ORDER BY u.name ASC;
END;
$$;


ALTER FUNCTION "public"."list_assignable_reviewers"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_collection_case_resolved"("p_loan_id" "uuid", "p_collection_month" "date" DEFAULT ("date_trunc"('month'::"text", "now"()))::"date", "p_resolution_notes" "text" DEFAULT NULL::"text", "p_resolved_by_user_id" "uuid" DEFAULT "auth"."uid"()) RETURNS TABLE("loan_id" "uuid", "collection_month" "date", "status" "text", "resolved_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  INSERT INTO public.collection_case_states (
    loan_id,
    collection_month,
    status,
    resolution_notes,
    resolved_at,
    resolved_by_user_id,
    updated_at
  )
  VALUES (
    p_loan_id,
    date_trunc('month', p_collection_month)::date,
    'resolved',
    p_resolution_notes,
    NOW(),
    p_resolved_by_user_id,
    NOW()
  )
  ON CONFLICT (loan_id, collection_month)
  DO UPDATE SET
    status = 'resolved',
    resolution_notes = EXCLUDED.resolution_notes,
    resolved_at = NOW(),
    resolved_by_user_id = EXCLUDED.resolved_by_user_id,
    updated_at = NOW();

  INSERT INTO public.collection_case_actions (
    loan_id,
    collection_month,
    action_type,
    action_channel,
    action_notes,
    created_by_user_id
  )
  VALUES (
    p_loan_id,
    date_trunc('month', p_collection_month)::date,
    'resolved',
    NULL,
    p_resolution_notes,
    p_resolved_by_user_id
  );

  RETURN QUERY
  SELECT
    ccs.loan_id,
    ccs.collection_month,
    ccs.status,
    ccs.resolved_at
  FROM public.collection_case_states ccs
  WHERE ccs.loan_id = p_loan_id
    AND ccs.collection_month = date_trunc('month', p_collection_month)::date;
END;
$$;


ALTER FUNCTION "public"."mark_collection_case_resolved"("p_loan_id" "uuid", "p_collection_month" "date", "p_resolution_notes" "text", "p_resolved_by_user_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."loans" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "loan_number" character varying(50) NOT NULL,
    "application_id" "uuid" NOT NULL,
    "client_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "principal_amount" numeric(18,2) NOT NULL,
    "interest_rate" numeric(6,4) NOT NULL,
    "processing_fee" numeric(18,2) NOT NULL,
    "total_interest" numeric(18,2) NOT NULL,
    "total_amount" numeric(18,2) NOT NULL,
    "monthly_payment" numeric(18,2) NOT NULL,
    "term_months" integer NOT NULL,
    "interest_method" character varying(20) NOT NULL,
    "repayment_start_delay" integer DEFAULT 1 NOT NULL,
    "application_date" "date" NOT NULL,
    "approved_date" "date",
    "disbursement_date" "date",
    "start_date" "date",
    "maturity_date" "date",
    "next_payment_date" "date",
    "last_payment_date" "date",
    "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "total_paid" numeric(18,2) DEFAULT 0 NOT NULL,
    "principal_paid" numeric(18,2) DEFAULT 0 NOT NULL,
    "interest_paid" numeric(18,2) DEFAULT 0 NOT NULL,
    "outstanding_principal" numeric(18,2) NOT NULL,
    "outstanding_interest" numeric(18,2) DEFAULT 0 NOT NULL,
    "total_outstanding" numeric(18,2) NOT NULL,
    "days_overdue" integer DEFAULT 0 NOT NULL,
    "payments_made" integer DEFAULT 0 NOT NULL,
    "payments_remaining" integer NOT NULL,
    "disbursement_method" character varying(20),
    "disbursement_account" character varying(255),
    "disbursement_reference" character varying(255),
    "approved_by_user_id" "uuid",
    "disbursed_by_user_id" "uuid",
    "notes" "text",
    "internal_notes" "text",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "deleted_at" timestamp without time zone,
    "contractual_due_date" "date",
    "penalty_rate" numeric(5,2) DEFAULT 5.0 NOT NULL,
    "arrangement_fee" numeric(15,2) DEFAULT 0 NOT NULL,
    "accrued_penalties" numeric(15,2) DEFAULT 0 NOT NULL,
    "grace_period_days" integer DEFAULT 5 NOT NULL,
    "grace_period_end_date" "date",
    "exposure_threshold_flag" boolean DEFAULT false NOT NULL,
    "final_notice_date" "date",
    "final_notice_expiry_date" "date",
    "is_backdated" boolean DEFAULT false NOT NULL,
    CONSTRAINT "loans_disbursement_method_check" CHECK ((("disbursement_method")::"text" = ANY ((ARRAY['bank_transfer'::character varying, 'mobile_money'::character varying, 'cash'::character varying, 'cheque'::character varying])::"text"[]))),
    CONSTRAINT "loans_interest_method_check" CHECK ((("interest_method")::"text" = ANY ((ARRAY['simple_compound'::character varying, 'true_compound'::character varying, 'reducing_balance'::character varying])::"text"[]))),
    CONSTRAINT "loans_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'active'::character varying, 'grace_period'::character varying, 'penalized'::character varying, 'completed'::character varying, 'defaulted'::character varying, 'written_off'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."loans" OWNER TO "postgres";


COMMENT ON COLUMN "public"."loans"."contractual_due_date" IS 'Original contractual due date for penalty calculation (calendar days)';



COMMENT ON COLUMN "public"."loans"."penalty_rate" IS 'Penalty rate as percentage (default 5% PrvSec)';



COMMENT ON COLUMN "public"."loans"."arrangement_fee" IS 'Arrangement fee captured at loan creation';



COMMENT ON COLUMN "public"."loans"."accrued_penalties" IS 'Cumulative accrued penalties added to outstanding balance';



COMMENT ON COLUMN "public"."loans"."grace_period_days" IS 'Number of grace period days (default 5)';



COMMENT ON COLUMN "public"."loans"."grace_period_end_date" IS 'End date of grace period (contractual_due_date + grace_period_days)';



COMMENT ON COLUMN "public"."loans"."exposure_threshold_flag" IS 'Flag indicating exposure has reached 80% of collateral assessed value';



COMMENT ON COLUMN "public"."loans"."final_notice_date" IS 'Date when final 7-day Notice of Sale was issued';



COMMENT ON COLUMN "public"."loans"."final_notice_expiry_date" IS 'Date when final notice period expires and enforcement can proceed';



CREATE OR REPLACE FUNCTION "public"."mark_loan_defaulted"("p_loan_id" "uuid", "p_reason" "text" DEFAULT NULL::"text") RETURNS "public"."loans"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."mark_loan_defaulted"("p_loan_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."next_application_number"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_role text;
  v_year integer;
  v_next integer;
  v_prefix text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT u.role::text
  INTO v_role
  FROM public.users u
  WHERE u.id = auth.uid()
    AND u.status = 'active'
    AND u.deleted_at IS NULL
  LIMIT 1;

  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'admin', 'head_of_credit', 'credit_officer') THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  v_year := EXTRACT(YEAR FROM public.get_business_date())::integer;
  v_prefix := format('APP-%s-', v_year);

  -- Serialize allocation within the same year to avoid duplicate numbers.
  PERFORM pg_advisory_xact_lock(hashtext(format('loan_applications_app_number_%s', v_year)));

  SELECT COALESCE(
    MAX((regexp_match(la.application_number, format('^APP-%s-(\d+)$', v_year)))[1]::integer),
    0
  ) + 1
  INTO v_next
  FROM public.loan_applications la
  WHERE la.application_number LIKE (v_prefix || '%');

  RETURN format('%s%s', v_prefix, lpad(v_next::text, 4, '0'));
END;
$_$;


ALTER FUNCTION "public"."next_application_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."on_loan_update_settle_civil_residual"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Fire only when a loan is at/near completion but still has residual outstanding.
  IF NEW.deleted_at IS NULL
     AND COALESCE(NEW.payments_remaining, 0) = 0
     AND COALESCE(NEW.total_outstanding, 0) > 0.01
     AND NEW.status <> 'completed'
  THEN
    PERFORM public.settle_civil_loan_residual(NEW.id, public.get_business_date());
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."on_loan_update_settle_civil_residual"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."on_repayment_confirmed_sync_loan"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'confirmed' AND (OLD.status IS DISTINCT FROM NEW.status) THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."on_repayment_confirmed_sync_loan"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."payment_intents_set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."payment_intents_set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_application_deletion_with_documents"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  -- Check if there are any active documents linked to this application
  IF EXISTS (
    SELECT 1 FROM public.documents
    WHERE application_id = OLD.id
    AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot delete application with existing documents. Please delete or archive documents first. Application ID: %', OLD.id;
  END IF;
  RETURN OLD;
END;
$$;


ALTER FUNCTION "public"."prevent_application_deletion_with_documents"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."prevent_application_deletion_with_documents"() IS 'Prevents deletion of applications that have active documents, ensuring documents are never orphaned';



CREATE OR REPLACE FUNCTION "public"."process_repayment"("p_loan_id" "uuid", "p_schedule_id" "uuid" DEFAULT NULL::"uuid", "p_payment_date" "date" DEFAULT NULL::"date", "p_amount" numeric DEFAULT 0, "p_principal_amount" numeric DEFAULT 0, "p_interest_amount" numeric DEFAULT 0, "p_penalty_amount" numeric DEFAULT 0, "p_payment_method" "text" DEFAULT 'cash'::"text", "p_reference_number" "text" DEFAULT NULL::"text", "p_receipt_number" "text" DEFAULT NULL::"text", "p_notes" "text" DEFAULT NULL::"text") RETURNS "public"."repayments"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_loan public.loans%ROWTYPE;
  v_repayment public.repayments%ROWTYPE;
  v_repayment_number text;
BEGIN
  IF p_payment_date IS NULL THEN
    p_payment_date := public.get_business_date();
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin', 'credit_officer', 'head_of_credit')
      AND u.deleted_at IS NULL
  )
  INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'User is not allowed to process repayments';
  END IF;

  SELECT *
  INTO v_loan
  FROM public.loans l
  WHERE l.id = p_loan_id
    AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  IF v_loan.status IN ('pending', 'cancelled', 'written_off') THEN
    RAISE EXCEPTION 'Cannot process repayment for loan in status %', v_loan.status;
  END IF;

  v_repayment_number := 'REP-' || to_char(NOW(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.repayments (
    repayment_number,
    loan_id,
    schedule_id,
    payment_date,
    amount,
    received_amount,
    principal_amount,
    interest_amount,
    penalty_amount,
    payment_method,
    reference_number,
    receipt_number,
    status,
    recorded_by_user_id,
    notes
  )
  VALUES (
    v_repayment_number,
    p_loan_id,
    p_schedule_id,
    p_payment_date,
    COALESCE(p_amount, 0),
    COALESCE(p_amount, 0),
    COALESCE(p_principal_amount, 0),
    COALESCE(p_interest_amount, 0),
    COALESCE(p_penalty_amount, 0),
    COALESCE(NULLIF(trim(p_payment_method), ''), 'cash'),
    NULLIF(trim(p_reference_number), ''),
    NULLIF(trim(p_receipt_number), ''),
    'pending',
    v_actor,
    NULLIF(trim(p_notes), '')
  )
  RETURNING * INTO v_repayment;

  RETURN v_repayment;
END;
$$;


ALTER FUNCTION "public"."process_repayment"("p_loan_id" "uuid", "p_schedule_id" "uuid", "p_payment_date" "date", "p_amount" numeric, "p_principal_amount" numeric, "p_interest_amount" numeric, "p_penalty_amount" numeric, "p_payment_method" "text", "p_reference_number" "text", "p_receipt_number" "text", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."queue_admin_approval_email_on_review"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $_$
declare
  row_new jsonb := to_jsonb(new);
  row_old jsonb := to_jsonb(old);
  application_id text := coalesce(row_new->>'id', row_new->>'application_id');
  application_ref text := coalesce(
    row_new->>'application_number',
    row_new->>'application_code',
    row_new->>'reference',
    application_id
  );

  review_state text := lower(coalesce(row_new->>'review_status', row_new->>'status', ''));
  old_review_state text := lower(coalesce(row_old->>'review_status', row_old->>'status', ''));
  reviewed_at timestamptz := coalesce(
    nullif(row_new->>'reviewed_at', '')::timestamptz,
    nullif(row_new->>'review_completed_at', '')::timestamptz,
    nullif(row_new->>'reviewed_on', '')::timestamptz
  );
  old_reviewed_at timestamptz := coalesce(
    nullif(row_old->>'reviewed_at', '')::timestamptz,
    nullif(row_old->>'review_completed_at', '')::timestamptz,
    nullif(row_old->>'reviewed_on', '')::timestamptz
  );

  is_reviewed boolean := (
    review_state in ('reviewed', 'review_complete', 'reviewed_by_reviewer')
    or reviewed_at is not null
  );
  was_reviewed boolean := (
    old_review_state in ('reviewed', 'review_complete', 'reviewed_by_reviewer')
    or old_reviewed_at is not null
  );

  assigned_reviewer_id uuid := coalesce(
    nullif(row_new->>'assigned_reviewer_id', '')::uuid,
    nullif(row_new->>'reviewer_id', '')::uuid
  );
  reviewed_by_id uuid := coalesce(
    nullif(row_new->>'reviewed_by_user_id', '')::uuid,
    nullif(row_new->>'reviewed_by', '')::uuid,
    nullif(row_new->>'reviewed_by_id', '')::uuid
  );
  creator_user_id uuid := coalesce(
    nullif(row_new->>'created_by', '')::uuid,
    nullif(row_new->>'applicant_user_id', '')::uuid,
    nullif(row_new->>'owner_id', '')::uuid,
    nullif(row_new->>'user_id', '')::uuid
  );

  creator_name text;
  creator_email text;
  creator_portfolio text;
  admin_role text;

  admin_rec record;
  subject_line text;
  body_line text;
  dedupe text;
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;

  if not is_reviewed or was_reviewed then
    return new;
  end if;

  if assigned_reviewer_id is not null and reviewed_by_id is not null and assigned_reviewer_id <> reviewed_by_id then
    return new;
  end if;

  creator_name := 'Unknown creator';
  creator_email := null;
  creator_portfolio := coalesce(nullif(row_new->>'loan_portfolio', ''), 'N/A');

  if creator_user_id is not null then
    select
      coalesce(
        nullif(u.raw_user_meta_data->>'full_name', ''),
        nullif(u.raw_user_meta_data->>'name', ''),
        'Unknown creator'
      ),
      u.email
    into creator_name, creator_email
    from auth.users u
    where u.id = creator_user_id;

    if to_regclass('public.profiles') is not null then
      execute 'select coalesce(loan_portfolio::text, ''N/A'') from public.profiles where id = $1'
      into creator_portfolio
      using creator_user_id;
    end if;

    creator_portfolio := coalesce(creator_portfolio, 'N/A');
  end if;

  if to_regclass('public.profiles') is not null then
    for admin_rec in
      select p.id as user_id, u.email as email, p.role as role
      from public.profiles p
      join auth.users u on u.id = p.id
      where p.role in ('admin', 'super_admin')
        and u.email is not null
    loop
      subject_line := format('Approval needed: application %s is reviewed', application_ref);
      body_line := format(
        E'Application %s has been reviewed by the assigned reviewer and is ready for approval.\n\nCreator: %s\nCreator email: %s\nCreator loan portfolio: %s\n\nPlease review and approve/reject in the admin panel.',
        application_ref,
        coalesce(creator_name, 'Unknown creator'),
        coalesce(creator_email, 'N/A'),
        coalesce(creator_portfolio, 'N/A')
      );

      dedupe := format(
        'reviewed:%s:%s:%s:%s',
        tg_table_name,
        coalesce(application_id, application_ref),
        coalesce(reviewed_at::text, now()::text),
        admin_rec.user_id::text
      );

      insert into public.email_notification_queue (
        dedupe_key,
        recipient_email,
        recipient_user_id,
        subject,
        body,
        metadata
      )
      values (
        dedupe,
        admin_rec.email,
        admin_rec.user_id,
        subject_line,
        body_line,
        jsonb_build_object(
          'event', 'application_review_completed',
          'table', tg_table_name,
          'application_id', application_id,
          'application_ref', application_ref,
          'creator_user_id', creator_user_id,
          'creator_name', creator_name,
          'creator_email', creator_email,
          'creator_loan_portfolio', creator_portfolio,
          'recipient_role', admin_rec.role
        )
      )
      on conflict (dedupe_key) do nothing;
    end loop;
  else
    for admin_rec in
      select
        u.id as user_id,
        u.email as email,
        coalesce(u.raw_app_meta_data->>'role', u.raw_user_meta_data->>'role') as role
      from auth.users u
      where coalesce(u.raw_app_meta_data->>'role', u.raw_user_meta_data->>'role') in ('admin', 'super_admin')
        and u.email is not null
    loop
      admin_role := coalesce(admin_rec.role, 'admin');

      subject_line := format('Approval needed: application %s is reviewed', application_ref);
      body_line := format(
        E'Application %s has been reviewed by the assigned reviewer and is ready for approval.\n\nCreator: %s\nCreator email: %s\nCreator loan portfolio: %s\n\nPlease review and approve/reject in the admin panel.',
        application_ref,
        coalesce(creator_name, 'Unknown creator'),
        coalesce(creator_email, 'N/A'),
        coalesce(creator_portfolio, 'N/A')
      );

      dedupe := format(
        'reviewed:%s:%s:%s:%s',
        tg_table_name,
        coalesce(application_id, application_ref),
        coalesce(reviewed_at::text, now()::text),
        admin_rec.user_id::text
      );

      insert into public.email_notification_queue (
        dedupe_key,
        recipient_email,
        recipient_user_id,
        subject,
        body,
        metadata
      )
      values (
        dedupe,
        admin_rec.email,
        admin_rec.user_id,
        subject_line,
        body_line,
        jsonb_build_object(
          'event', 'application_review_completed',
          'table', tg_table_name,
          'application_id', application_id,
          'application_ref', application_ref,
          'creator_user_id', creator_user_id,
          'creator_name', creator_name,
          'creator_email', creator_email,
          'creator_loan_portfolio', creator_portfolio,
          'recipient_role', admin_role
        )
      )
      on conflict (dedupe_key) do nothing;
    end loop;
  end if;

  return new;
end;
$_$;


ALTER FUNCTION "public"."queue_admin_approval_email_on_review"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reconcile_backdated_manual_penalty_totals"("p_business_date" "date" DEFAULT "public"."get_business_date"()) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  WITH manual_penalty_totals AS (
    SELECT
      pa.loan_id,
      ROUND(COALESCE(SUM(COALESCE(pa.penalty_amount, 0)), 0), 2)::numeric(15, 2) AS accrued_penalties
    FROM public.penalty_accruals pa
    INNER JOIN public.loans l ON l.id = pa.loan_id
    WHERE COALESCE(l.is_backdated, false)
      AND pa.accrual_date <= p_business_date
      AND pa.provenance = 'manual_mark'
    GROUP BY pa.loan_id
  ),
  latest_manual_row AS (
    SELECT DISTINCT ON (pa.loan_id)
      pa.loan_id,
      ROUND(
        COALESCE(pa.outstanding_balance, 0)
        + COALESCE(pa.penalty_amount, 0)
        - CASE
            WHEN pa.provenance = 'manual_mark' THEN COALESCE(pa.amount, 0)
            ELSE 0
          END,
        2
      )::numeric(15, 2) AS closing_balance
    FROM public.penalty_accruals pa
    INNER JOIN public.loans l ON l.id = pa.loan_id
    WHERE COALESCE(l.is_backdated, false)
      AND pa.accrual_date <= p_business_date
      AND pa.provenance = 'manual_mark'
    ORDER BY pa.loan_id, pa.accrual_date DESC, pa.created_at DESC, pa.id DESC
  ),
  recalculated AS (
    SELECT
      l.id AS loan_id,
      COALESCE(mpt.accrued_penalties, 0)::numeric(15, 2) AS accrued_penalties,
      ROUND(
        COALESCE(
          lmr.closing_balance,
          GREATEST(COALESCE(l.outstanding_principal, 0) + COALESCE(l.outstanding_interest, 0), 0)
        ),
        2
      )::numeric(15, 2) AS total_outstanding
    FROM public.loans l
    LEFT JOIN manual_penalty_totals mpt ON mpt.loan_id = l.id
    LEFT JOIN latest_manual_row lmr ON lmr.loan_id = l.id
    WHERE l.deleted_at IS NULL
      AND COALESCE(l.is_backdated, false)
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


ALTER FUNCTION "public"."reconcile_backdated_manual_penalty_totals"("p_business_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reconcile_loan_from_factual_tables"("p_loan_id" "uuid", "p_as_of_date" "date" DEFAULT "public"."get_business_date"()) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_total_paid numeric := 0;
  v_principal_paid numeric := 0;
  v_interest_paid numeric := 0;
  v_last_payment_date date := NULL;
  v_accrued_penalties numeric := 0;
  v_latest_penalty_closing numeric := NULL;
  v_outstanding_principal numeric := 0;
  v_outstanding_interest numeric := 0;
  v_total_outstanding numeric := 0;
  v_payments_made integer := 0;
  v_payments_remaining integer := 0;
  v_next_payment_date date := NULL;
  v_oldest_past_due_date date := NULL;
  v_remaining_days_overdue integer := 0;
  v_grace_days integer := 5;
  v_grace_period_end_date date := NULL;
  v_new_status text;
BEGIN
  SELECT *
  INTO v_loan
  FROM public.loans l
  WHERE l.id = p_loan_id
    AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  WITH repayment_totals AS (
    SELECT
      r.loan_id,
      COALESCE(SUM(COALESCE(r.received_amount, r.amount, 0)), 0)::numeric AS total_paid,
      COALESCE(SUM(r.principal_amount), 0)::numeric AS principal_paid,
      COALESCE(SUM(r.interest_amount), 0)::numeric AS interest_paid,
      MAX(r.payment_date) AS last_payment_date
    FROM public.repayments r
    WHERE r.loan_id = p_loan_id
      AND r.status = 'confirmed'
      AND r.deleted_at IS NULL
    GROUP BY r.loan_id
  ),
  penalty_totals AS (
    SELECT
      pa.loan_id,
      COALESCE(SUM(pa.penalty_amount), 0)::numeric AS accrued_penalties
    FROM public.penalty_accruals pa
    WHERE pa.loan_id = p_loan_id
    GROUP BY pa.loan_id
  ),
  latest_penalty_row AS (
    SELECT
      ROUND(COALESCE(pa.outstanding_balance, 0) + COALESCE(pa.penalty_amount, 0), 2)::numeric AS closing_balance
    FROM public.penalty_accruals pa
    WHERE pa.loan_id = p_loan_id
      AND pa.accrual_date <= p_as_of_date
    ORDER BY pa.accrual_date DESC, pa.created_at DESC, pa.id DESC
    LIMIT 1
  ),
  schedule_totals AS (
    SELECT
      s.id,
      s.loan_id,
      COALESCE(s.total_amount, 0)::numeric AS total_amount,
      COALESCE(SUM(COALESCE(r.received_amount, r.amount, 0)), 0)::numeric AS confirmed_paid_amount,
      MAX(r.payment_date) AS last_payment_date
    FROM public.repayment_schedules s
    LEFT JOIN public.repayments r
      ON r.schedule_id = s.id
     AND r.loan_id = s.loan_id
     AND r.status = 'confirmed'
     AND r.deleted_at IS NULL
    WHERE s.loan_id = p_loan_id
    GROUP BY s.id, s.loan_id, s.total_amount
  ),
  updated_schedules AS (
    UPDATE public.repayment_schedules s
    SET
      paid_amount = LEAST(COALESCE(st.confirmed_paid_amount, 0), COALESCE(st.total_amount, 0)),
      paid_date = CASE
        WHEN COALESCE(st.confirmed_paid_amount, 0) > 0 THEN st.last_payment_date
        ELSE NULL
      END,
      status = CASE
        WHEN COALESCE(st.total_amount, 0) <= 0 THEN 'paid'
        WHEN COALESCE(st.confirmed_paid_amount, 0) >= COALESCE(st.total_amount, 0) - 0.01 THEN 'paid'
        WHEN COALESCE(st.confirmed_paid_amount, 0) > 0 THEN 'partial'
        WHEN s.due_date < p_as_of_date THEN 'overdue'
        ELSE 'pending'
      END,
      updated_at = NOW()
    FROM schedule_totals st
    WHERE s.id = st.id
      AND s.loan_id = p_loan_id
    RETURNING s.id
  ),
  schedule_stats AS (
    SELECT
      COUNT(*) FILTER (WHERE s.status = 'paid')::integer AS payments_made,
      COUNT(*) FILTER (WHERE s.status IN ('pending', 'overdue', 'partial'))::integer AS payments_remaining,
      MIN(s.due_date) FILTER (WHERE s.status IN ('pending', 'overdue', 'partial')) AS next_payment_date,
      MIN(s.due_date) FILTER (WHERE s.status IN ('pending', 'overdue', 'partial') AND s.due_date < p_as_of_date) AS oldest_past_due_date
    FROM public.repayment_schedules s
    WHERE s.loan_id = p_loan_id
  )
  SELECT
    COALESCE(rt.total_paid, 0)::numeric,
    COALESCE(rt.principal_paid, 0)::numeric,
    COALESCE(rt.interest_paid, 0)::numeric,
    rt.last_payment_date,
    COALESCE(pt.accrued_penalties, 0)::numeric,
    lpr.closing_balance,
    COALESCE(ss.payments_made, 0)::integer,
    COALESCE(ss.payments_remaining, 0)::integer,
    ss.next_payment_date,
    ss.oldest_past_due_date
  INTO
    v_total_paid,
    v_principal_paid,
    v_interest_paid,
    v_last_payment_date,
    v_accrued_penalties,
    v_latest_penalty_closing,
    v_payments_made,
    v_payments_remaining,
    v_next_payment_date,
    v_oldest_past_due_date
  FROM schedule_stats ss
  LEFT JOIN repayment_totals rt
    ON TRUE
  LEFT JOIN penalty_totals pt
    ON pt.loan_id = rt.loan_id
  LEFT JOIN latest_penalty_row lpr
    ON TRUE;

  v_total_paid := COALESCE(v_total_paid, 0);
  v_principal_paid := COALESCE(v_principal_paid, 0);
  v_interest_paid := COALESCE(v_interest_paid, 0);
  v_accrued_penalties := COALESCE(v_accrued_penalties, 0);
  v_payments_made := COALESCE(v_payments_made, 0);
  v_payments_remaining := COALESCE(v_payments_remaining, 0);

  v_outstanding_principal := GREATEST(COALESCE(v_loan.principal_amount, 0) - v_principal_paid, 0);
  v_outstanding_interest := GREATEST(COALESCE(v_loan.total_interest, 0) - v_interest_paid, 0);
  v_total_outstanding := COALESCE(
    v_latest_penalty_closing,
    ROUND((v_outstanding_principal + v_outstanding_interest + v_accrued_penalties)::numeric, 2)
  );
  v_grace_days := COALESCE(v_loan.grace_period_days, 5);

  IF v_loan.contractual_due_date IS NOT NULL THEN
    v_grace_period_end_date := (v_loan.contractual_due_date + (v_grace_days || ' days')::interval)::date;
  END IF;

  IF v_oldest_past_due_date IS NOT NULL THEN
    v_remaining_days_overdue := GREATEST(
      0,
      FLOOR(
        EXTRACT(
          epoch
          FROM (p_as_of_date::timestamp - v_oldest_past_due_date::timestamp)
        ) / 86400
      )::integer
    );
  ELSIF v_loan.contractual_due_date IS NOT NULL AND p_as_of_date >= v_loan.contractual_due_date THEN
    v_remaining_days_overdue := GREATEST(
      0,
      FLOOR(
        EXTRACT(
          epoch
          FROM (p_as_of_date::timestamp - v_loan.contractual_due_date::timestamp)
        ) / 86400
      )::integer
    );
  ELSE
    v_remaining_days_overdue := 0;
  END IF;

  v_new_status := v_loan.status;

  IF v_new_status NOT IN ('defaulted', 'written_off', 'cancelled') THEN
    IF v_total_outstanding <= 0.01 AND v_payments_remaining = 0 THEN
      v_new_status := 'completed';
      v_payments_remaining := 0;
      v_next_payment_date := NULL;
      v_remaining_days_overdue := 0;
    ELSIF v_loan.contractual_due_date IS NULL OR p_as_of_date < v_loan.contractual_due_date OR (v_outstanding_principal + v_outstanding_interest) <= 0 THEN
      v_new_status := 'active';
    ELSIF v_remaining_days_overdue <= v_grace_days THEN
      v_new_status := 'grace_period';
    ELSE
      v_new_status := 'penalized';
    END IF;
  END IF;

  UPDATE public.loans
  SET
    total_paid = COALESCE(v_total_paid, 0),
    principal_paid = COALESCE(v_principal_paid, 0),
    interest_paid = COALESCE(v_interest_paid, 0),
    outstanding_principal = COALESCE(v_outstanding_principal, 0),
    outstanding_interest = COALESCE(v_outstanding_interest, 0),
    accrued_penalties = COALESCE(v_accrued_penalties, 0),
    total_outstanding = COALESCE(v_total_outstanding, 0),
    payments_made = COALESCE(v_payments_made, 0),
    payments_remaining = COALESCE(v_payments_remaining, 0),
    last_payment_date = v_last_payment_date,
    next_payment_date = v_next_payment_date,
    status = v_new_status,
    days_overdue = v_remaining_days_overdue,
    grace_period_days = v_grace_days,
    grace_period_end_date = v_grace_period_end_date,
    updated_at = NOW()
  WHERE id = p_loan_id;
END;
$$;


ALTER FUNCTION "public"."reconcile_loan_from_factual_tables"("p_loan_id" "uuid", "p_as_of_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reconcile_reducing_balance_penalty_totals"("p_business_date" "date" DEFAULT "public"."get_business_date"()) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."reconcile_reducing_balance_penalty_totals"("p_business_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_collection_reminder_sent"("p_loan_id" "uuid", "p_collection_month" "date" DEFAULT ("date_trunc"('month'::"text", "now"()))::"date", "p_channel" "text" DEFAULT 'email'::"text", "p_notes" "text" DEFAULT NULL::"text", "p_created_by_user_id" "uuid" DEFAULT "auth"."uid"()) RETURNS TABLE("loan_id" "uuid", "collection_month" "date", "reminders_sent_count" integer, "last_reminder_sent_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  INSERT INTO public.collection_case_states (
    loan_id,
    collection_month,
    status,
    reminders_sent_count,
    last_reminder_sent_at,
    updated_at
  )
  VALUES (
    p_loan_id,
    date_trunc('month', p_collection_month)::date,
    'open',
    1,
    NOW(),
    NOW()
  )
  ON CONFLICT (loan_id, collection_month)
  DO UPDATE SET
    reminders_sent_count = public.collection_case_states.reminders_sent_count + 1,
    last_reminder_sent_at = NOW(),
    updated_at = NOW();

  INSERT INTO public.collection_case_actions (
    loan_id,
    collection_month,
    action_type,
    action_channel,
    action_notes,
    created_by_user_id
  )
  VALUES (
    p_loan_id,
    date_trunc('month', p_collection_month)::date,
    'reminder_sent',
    p_channel,
    p_notes,
    p_created_by_user_id
  );

  RETURN QUERY
  SELECT
    ccs.loan_id,
    ccs.collection_month,
    ccs.reminders_sent_count,
    ccs.last_reminder_sent_at
  FROM public.collection_case_states ccs
  WHERE ccs.loan_id = p_loan_id
    AND ccs.collection_month = date_trunc('month', p_collection_month)::date;
END;
$$;


ALTER FUNCTION "public"."record_collection_reminder_sent"("p_loan_id" "uuid", "p_collection_month" "date", "p_channel" "text", "p_notes" "text", "p_created_by_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."remove_system_backdated_penalty_accruals"("p_business_date" "date" DEFAULT "public"."get_business_date"()) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  DELETE FROM public.penalty_accruals pa
  USING public.loans l
  WHERE l.id = pa.loan_id
    AND COALESCE(l.is_backdated, false)
    AND pa.accrual_date <= p_business_date
    AND COALESCE(pa.provenance, 'system_accrual') = 'system_accrual';

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;


ALTER FUNCTION "public"."remove_system_backdated_penalty_accruals"("p_business_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."replace_mfa_recovery_codes"("p_code_hashes" "text"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_code_hashes IS NULL OR array_length(p_code_hashes, 1) IS NULL OR array_length(p_code_hashes, 1) = 0 THEN
    RAISE EXCEPTION 'Recovery code hashes are required';
  END IF;

  UPDATE public.user_mfa_recovery_codes
  SET replaced_at = now()
  WHERE user_id = auth.uid()
    AND used_at IS NULL
    AND replaced_at IS NULL;

  INSERT INTO public.user_mfa_recovery_codes (user_id, code_hash)
  SELECT auth.uid(), unnest(p_code_hashes);
END;
$$;


ALTER FUNCTION "public"."replace_mfa_recovery_codes"("p_code_hashes" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reset_simulation_derived_state"("p_restart_date" "date") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."reset_simulation_derived_state"("p_restart_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reverse_repayment"("p_repayment_id" "uuid", "p_reason" "text" DEFAULT NULL::"text") RETURNS "public"."repayments"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_repayment public.repayments%ROWTYPE;
  v_total_amount numeric := 0;
  v_journal_number text;
  v_reversal_journal_id uuid;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin', 'credit_officer')
      AND u.deleted_at IS NULL
  )
  INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'User is not allowed to reverse repayments';
  END IF;

  SELECT *
  INTO v_repayment
  FROM public.repayments r
  WHERE r.id = p_repayment_id
    AND r.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repayment not found';
  END IF;

  IF v_repayment.status = 'reversed' THEN
    RETURN v_repayment;
  END IF;

  v_total_amount := ROUND(
    COALESCE(v_repayment.principal_amount, 0)
    + COALESCE(v_repayment.interest_amount, 0)
    + COALESCE(v_repayment.penalty_amount, 0),
    2
  );

  IF v_repayment.status = 'confirmed' AND v_total_amount > 0 THEN
    v_journal_number := 'JRN-' || to_char(NOW(), 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

    INSERT INTO public.financial_journal (
      journal_number,
      journal_type,
      related_entity_type,
      related_entity_id,
      amount,
      currency,
      debit_account,
      credit_account,
      posted,
      posted_at,
      created_by_user_id,
      metadata
    )
    VALUES (
      v_journal_number,
      'reversal',
      'repayment',
      v_repayment.id,
      v_total_amount,
      'MWK',
      'loan_receivable',
      'cash',
      true,
      NOW(),
      v_actor,
      jsonb_build_object(
        'reverses_repayment_id', v_repayment.id,
        'original_payment_date', v_repayment.payment_date,
        'reason', NULLIF(trim(p_reason), '')
      )
    )
    RETURNING id INTO v_reversal_journal_id;

    INSERT INTO public.financial_journal_entries (
      journal_id,
      entry_type,
      account,
      amount
    )
    VALUES
      (v_reversal_journal_id, 'debit', 'loan_receivable', ROUND(COALESCE(v_repayment.principal_amount, 0), 2)),
      (v_reversal_journal_id, 'debit', 'interest_income', ROUND(COALESCE(v_repayment.interest_amount, 0), 2)),
      (v_reversal_journal_id, 'debit', 'penalty_income', ROUND(COALESCE(v_repayment.penalty_amount, 0), 2)),
      (v_reversal_journal_id, 'credit', 'cash', v_total_amount);
  END IF;

  UPDATE public.repayments
  SET
    status = 'reversed',
    deleted_at = NOW(),
    updated_at = NOW()
  WHERE id = v_repayment.id
  RETURNING * INTO v_repayment;

  PERFORM public.reconcile_loan_from_factual_tables(
    v_repayment.loan_id,
    COALESCE(v_repayment.payment_date, public.get_business_date())
  );

  RETURN v_repayment;
END;
$$;


ALTER FUNCTION "public"."reverse_repayment"("p_repayment_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_backdated_month_end_penalty_row"("p_loan_id" "uuid", "p_target_month" "date", "p_accrual_date" "date", "p_outstanding_balance" numeric, "p_penalty_rate" numeric, "p_penalty_amount" numeric, "p_status" "text" DEFAULT 'accrued'::"text", "p_days_past_due" integer DEFAULT 0, "p_amount" numeric DEFAULT 0, "p_business_date" "date" DEFAULT "public"."get_business_date"()) RETURNS TABLE("inserted_count" integer, "selected_month" "date")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_month_start date := date_trunc('month', COALESCE(p_target_month, p_accrual_date))::date;
  v_accrual_date date := COALESCE(p_accrual_date, (date_trunc('month', COALESCE(p_target_month, p_accrual_date)) + INTERVAL '1 month - 1 day')::date);
  v_existing_id uuid := NULL;
  v_normalized_status text := CASE WHEN p_status = 'on_time' THEN 'on_time' ELSE 'accrued' END;
  v_outstanding_balance numeric(15, 2) := ROUND(GREATEST(COALESCE(p_outstanding_balance, 0), 0), 2)::numeric(15, 2);
  v_penalty_rate numeric(15, 4) := ROUND(GREATEST(COALESCE(p_penalty_rate, 0), 0), 4)::numeric(15, 4);
  v_penalty_amount numeric(15, 2) := ROUND(GREATEST(COALESCE(p_penalty_amount, 0), 0), 2)::numeric(15, 2);
  v_amount numeric(15, 2) := ROUND(GREATEST(COALESCE(p_amount, 0), 0), 2)::numeric(15, 2);
  v_days_past_due integer := GREATEST(COALESCE(p_days_past_due, 0), 0);
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin', 'credit_officer', 'head_of_credit')
      AND u.deleted_at IS NULL
  )
  INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'User is not allowed to save penalty accruals';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.loans l
    WHERE l.id = p_loan_id
      AND l.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Loan not found';
  END IF;

  SELECT pa.id
  INTO v_existing_id
  FROM public.penalty_accruals pa
  WHERE pa.loan_id = p_loan_id
    AND date_trunc('month', pa.accrual_date) = v_month_start
  ORDER BY pa.accrual_date DESC, pa.created_at DESC, pa.id DESC
  LIMIT 1;

  IF FOUND THEN
    UPDATE public.penalty_accruals
    SET
      accrual_date = v_accrual_date,
      outstanding_balance = v_outstanding_balance,
      penalty_rate = v_penalty_rate,
      penalty_amount = CASE WHEN v_normalized_status = 'on_time' THEN 0 ELSE v_penalty_amount END,
      amount = v_amount,
      status = v_normalized_status,
      provenance = 'manual_mark',
      days_past_due = v_days_past_due
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.penalty_accruals (
      loan_id,
      accrual_date,
      outstanding_balance,
      penalty_rate,
      penalty_amount,
      amount,
      status,
      provenance,
      days_past_due
    ) VALUES (
      p_loan_id,
      v_accrual_date,
      v_outstanding_balance,
      v_penalty_rate,
      CASE WHEN v_normalized_status = 'on_time' THEN 0 ELSE v_penalty_amount END,
      v_amount,
      v_normalized_status,
      'manual_mark',
      v_days_past_due
    )
    RETURNING id INTO v_existing_id;
  END IF;

  DELETE FROM public.penalty_accruals
  WHERE loan_id = p_loan_id
    AND date_trunc('month', accrual_date) = v_month_start
    AND id <> v_existing_id;

  PERFORM public.reconcile_backdated_manual_penalty_totals(p_business_date);

  inserted_count := 1;
  selected_month := v_month_start;
  RETURN NEXT;
END;
$$;


ALTER FUNCTION "public"."save_backdated_month_end_penalty_row"("p_loan_id" "uuid", "p_target_month" "date", "p_accrual_date" "date", "p_outstanding_balance" numeric, "p_penalty_rate" numeric, "p_penalty_amount" numeric, "p_status" "text", "p_days_past_due" integer, "p_amount" numeric, "p_business_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_document_signatures_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_document_signatures_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_document_upload_links_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_document_upload_links_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_review_assignments_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_review_assignments_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_user_preferences_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_user_preferences_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."settle_civil_loan_residual"("p_loan_id" "uuid", "p_payment_date" "date" DEFAULT "public"."get_business_date"()) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_product_type text;
  v_unpaid_count integer := 0;
  v_residual_principal numeric := 0;
  v_residual_interest numeric := 0;
  v_residual_penalty numeric := 0;
  v_residual_total numeric := 0;
  v_repayment_number text;
BEGIN
  SELECT l.*
  INTO v_loan
  FROM public.loans l
  WHERE l.id = p_loan_id
    AND l.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT p.type
  INTO v_product_type
  FROM public.loan_products p
  WHERE p.id = v_loan.product_id;

  IF v_product_type IS DISTINCT FROM 'civil' THEN
    RETURN false;
  END IF;

  -- Only true-up once the contractual schedule is exhausted.
  IF COALESCE(v_loan.payments_remaining, 0) > 0 THEN
    RETURN false;
  END IF;

  SELECT COUNT(*)
  INTO v_unpaid_count
  FROM public.repayment_schedules s
  WHERE s.loan_id = v_loan.id
    AND s.status IN ('pending', 'overdue', 'partial');

  IF v_unpaid_count > 0 THEN
    RETURN false;
  END IF;

  v_residual_principal := GREATEST(0, COALESCE(v_loan.outstanding_principal, 0));
  v_residual_interest := GREATEST(0, COALESCE(v_loan.outstanding_interest, 0));
  v_residual_penalty := GREATEST(0, COALESCE(v_loan.accrued_penalties, 0));
  v_residual_total := v_residual_principal + v_residual_interest + v_residual_penalty;

  IF v_residual_total <= 0.01 THEN
    RETURN false;
  END IF;

  v_repayment_number := 'AUTO-TRUEUP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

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
    NULL,
    p_payment_date,
    v_residual_total,
    v_residual_principal,
    v_residual_interest,
    v_residual_penalty,
    'payroll_deduction',
    format('PAYROLL-TRUEUP-%s', to_char(p_payment_date, 'YYYYMMDD')),
    NULL,
    'confirmed',
    NULL,
    NULL,
    'Auto payroll true-up to settle residual principal/interest/penalty after final schedule payment'
  );

  UPDATE public.loans
  SET
    total_paid = COALESCE(total_paid, 0) + v_residual_total,
    principal_paid = COALESCE(principal_paid, 0) + v_residual_principal,
    interest_paid = COALESCE(interest_paid, 0) + v_residual_interest,
    outstanding_principal = 0,
    outstanding_interest = 0,
    accrued_penalties = 0,
    total_outstanding = 0,
    status = 'completed',
    next_payment_date = NULL,
    days_overdue = 0,
    last_payment_date = p_payment_date,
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
    'Auto payroll true-up settled residual outstanding after final installment',
    jsonb_build_object(
      'payment_method', 'payroll_deduction',
      'payment_date', p_payment_date,
      'amount', v_residual_total,
      'principal_amount', v_residual_principal,
      'interest_amount', v_residual_interest,
      'penalty_amount', v_residual_penalty,
      'auto_true_up', true
    )
  );

  RETURN true;
END;
$$;


ALTER FUNCTION "public"."settle_civil_loan_residual"("p_loan_id" "uuid", "p_payment_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_collection_from_confirmed_repayment"("p_repayment_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_repayment public.repayments%ROWTYPE;
  v_client_id uuid;
  v_collection_id uuid;
BEGIN
  SELECT r.*
  INTO v_repayment
  FROM public.repayments r
  WHERE r.id = p_repayment_id
    AND r.status = 'confirmed'
    AND r.deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT l.client_id
  INTO v_client_id
  FROM public.loans l
  WHERE l.id = v_repayment.loan_id
    AND l.deleted_at IS NULL;

  IF v_client_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.collections (
    repayment_id,
    loan_id,
    client_id,
    collection_date,
    amount,
    principal_amount,
    interest_amount,
    penalty_amount,
    payment_state,
    recorded_by_user_id,
    confirmed_by_user_id,
    metadata,
    deleted_at,
    updated_at
  ) VALUES (
    v_repayment.id,
    v_repayment.loan_id,
    v_client_id,
    COALESCE(v_repayment.payment_date, public.get_business_date()),
    GREATEST(0, COALESCE(v_repayment.received_amount, v_repayment.amount, 0)),
    GREATEST(0, COALESCE(v_repayment.principal_amount, 0)),
    GREATEST(0, COALESCE(v_repayment.interest_amount, 0)),
    GREATEST(0, COALESCE(v_repayment.penalty_amount, 0)),
    CASE
      WHEN COALESCE(NULLIF(trim(v_repayment.payment_state), ''), 'full') IN ('full', 'partial')
        THEN COALESCE(NULLIF(trim(v_repayment.payment_state), ''), 'full')
      ELSE 'full'
    END,
    v_repayment.recorded_by_user_id,
    v_repayment.confirmed_by_user_id,
    jsonb_build_object(
      'source', 'repayments',
      'repayment_number', v_repayment.repayment_number,
      'reference_number', v_repayment.reference_number,
      'receipt_number', v_repayment.receipt_number
    ),
    NULL,
    now()
  )
  ON CONFLICT (repayment_id)
  DO UPDATE SET
    loan_id = EXCLUDED.loan_id,
    client_id = EXCLUDED.client_id,
    collection_date = EXCLUDED.collection_date,
    amount = EXCLUDED.amount,
    principal_amount = EXCLUDED.principal_amount,
    interest_amount = EXCLUDED.interest_amount,
    penalty_amount = EXCLUDED.penalty_amount,
    payment_state = EXCLUDED.payment_state,
    recorded_by_user_id = EXCLUDED.recorded_by_user_id,
    confirmed_by_user_id = EXCLUDED.confirmed_by_user_id,
    metadata = EXCLUDED.metadata,
    deleted_at = NULL,
    updated_at = now()
  RETURNING id INTO v_collection_id;

  RETURN v_collection_id;
END;
$$;


ALTER FUNCTION "public"."sync_collection_from_confirmed_repayment"("p_repayment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_loan_from_confirmed_repayment"("p_repayment_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_repayment public.repayments%ROWTYPE;
  v_loan public.loans%ROWTYPE;
  v_received_amount numeric := 0;
  v_remaining_allocation numeric := 0;
  v_penalty_paid numeric := 0;
  v_interest_paid numeric := 0;
  v_principal_paid numeric := 0;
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
  v_schedule_total_amount numeric := 0;
  v_schedule_paid_amount numeric := 0;
  v_schedule_new_paid_amount numeric := 0;
  v_schedule_status text := 'paid';
  v_repayment_state text := 'full';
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

  IF v_repayment.loan_sync_applied_at IS NOT NULL THEN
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
  v_received_amount := GREATEST(0, COALESCE(v_repayment.received_amount, v_repayment.amount, 0));

  IF v_repayment.schedule_id IS NOT NULL THEN
    SELECT COALESCE(s.total_amount, 0), COALESCE(s.paid_amount, 0)
    INTO v_schedule_total_amount, v_schedule_paid_amount
    FROM public.repayment_schedules s
    WHERE s.id = v_repayment.schedule_id
      AND s.loan_id = v_repayment.loan_id
    FOR UPDATE;

    IF FOUND THEN
      v_schedule_new_paid_amount := LEAST(v_schedule_total_amount, v_schedule_paid_amount + v_received_amount);

      IF v_schedule_total_amount <= 0 OR v_schedule_new_paid_amount >= (v_schedule_total_amount - 0.01) THEN
        v_schedule_status := 'paid';
        v_repayment_state := 'full';
      ELSE
        v_schedule_status := 'partial';
        v_repayment_state := 'partial';
      END IF;

      UPDATE public.repayment_schedules
      SET
        status = v_schedule_status,
        paid_date = v_effective_payment_date,
        paid_amount = v_schedule_new_paid_amount,
        updated_at = NOW()
      WHERE id = v_repayment.schedule_id
        AND loan_id = v_repayment.loan_id;
    END IF;
  END IF;

  IF v_repayment_state NOT IN ('full', 'partial') THEN
    v_repayment_state := CASE
      WHEN v_received_amount < COALESCE(v_repayment.amount, 0) - 0.01 THEN 'partial'
      ELSE 'full'
    END;
  END IF;

  v_remaining_allocation := v_received_amount;
  v_penalty_paid := LEAST(COALESCE(v_loan.accrued_penalties, 0), v_remaining_allocation);
  v_remaining_allocation := GREATEST(0, v_remaining_allocation - v_penalty_paid);
  v_interest_paid := LEAST(COALESCE(v_loan.outstanding_interest, 0), v_remaining_allocation);
  v_remaining_allocation := GREATEST(0, v_remaining_allocation - v_interest_paid);
  v_principal_paid := LEAST(COALESCE(v_loan.outstanding_principal, 0), v_remaining_allocation);

  v_new_total_paid := COALESCE(v_loan.total_paid, 0) + v_received_amount;
  v_new_principal_paid := COALESCE(v_loan.principal_paid, 0) + v_principal_paid;
  v_new_interest_paid := COALESCE(v_loan.interest_paid, 0) + v_interest_paid;
  v_new_outstanding_principal := GREATEST(0, COALESCE(v_loan.outstanding_principal, 0) - v_principal_paid);
  v_new_outstanding_interest := GREATEST(0, COALESCE(v_loan.outstanding_interest, 0) - v_interest_paid);
  v_new_accrued_penalties := GREATEST(0, COALESCE(v_loan.accrued_penalties, 0) - v_penalty_paid);
  v_new_total_outstanding := v_new_outstanding_principal + v_new_outstanding_interest + v_new_accrued_penalties;
  v_principal_interest_outstanding := v_new_outstanding_principal + v_new_outstanding_interest;

  SELECT
    COUNT(*) FILTER (WHERE s.status = 'paid')::integer,
    COUNT(*) FILTER (WHERE s.status IN ('pending', 'overdue', 'partial'))::integer,
    MIN(s.due_date) FILTER (WHERE s.status IN ('pending', 'overdue', 'partial'))
  INTO
    v_new_payments_made,
    v_new_payments_remaining,
    v_next_payment_date
  FROM public.repayment_schedules s
  WHERE s.loan_id = v_repayment.loan_id;

  IF v_principal_interest_outstanding <= 0
     OR v_loan.contractual_due_date IS NULL
     OR v_effective_payment_date < v_loan.contractual_due_date THEN
    v_remaining_days_overdue := 0;
  ELSE
    v_remaining_days_overdue := GREATEST(
      0,
      floor(extract(epoch FROM (v_effective_payment_date::timestamp - v_loan.contractual_due_date::timestamp)) / 86400)::integer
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

  UPDATE public.repayments
  SET
    payment_state = v_repayment_state,
    principal_amount = v_principal_paid,
    interest_amount = v_interest_paid,
    penalty_amount = v_penalty_paid,
    loan_sync_applied_at = NOW(),
    updated_at = NOW()
  WHERE id = v_repayment.id;

  UPDATE public.loans
  SET
    total_paid = v_new_total_paid,
    principal_paid = v_new_principal_paid,
    interest_paid = v_new_interest_paid,
    outstanding_principal = v_new_outstanding_principal,
    outstanding_interest = v_new_outstanding_interest,
    accrued_penalties = v_new_accrued_penalties,
    total_outstanding = v_new_total_outstanding,
    payments_made = COALESCE(v_new_payments_made, 0),
    payments_remaining = COALESCE(v_final_payments_remaining, 0),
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


ALTER FUNCTION "public"."sync_loan_from_confirmed_repayment"("p_repayment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."trg_repayments_sync_collection"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.status = 'confirmed' AND NEW.deleted_at IS NULL THEN
    PERFORM public.sync_collection_from_confirmed_repayment(NEW.id);
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."trg_repayments_sync_collection"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_user_profile"("user_id" "uuid", "new_name" "text") RETURNS TABLE("id" "uuid", "name" "text", "email" "text", "role" "text", "credit_officer_loan_type" "text", "status" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF auth.uid() = user_id THEN
    UPDATE users
    SET
      name = new_name,
      updated_at = NOW()
    WHERE id = user_id
      AND deleted_at IS NULL;

    RETURN QUERY
    SELECT
      u.id,
      u.name,
      u.email,
      u.role,
      u.credit_officer_loan_type,
      u.status
    FROM users u
    WHERE u.id = user_id
      AND u.deleted_at IS NULL;
  ELSE
    RAISE EXCEPTION 'Unauthorized: You can only update your own profile';
  END IF;
END;
$$;


ALTER FUNCTION "public"."update_user_profile"("user_id" "uuid", "new_name" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_intents" (
    "tx_ref" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "intent_kind" "text" NOT NULL,
    "status" "text" DEFAULT 'initiated'::"text" NOT NULL,
    "amount" numeric(12,2) NOT NULL,
    "currency" "text" NOT NULL,
    "context" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "provider_payload" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "provider_response" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "verification_response" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "checkout_url" "text",
    "error_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone,
    CONSTRAINT "payment_intents_intent_kind_check" CHECK (("intent_kind" = ANY (ARRAY['subscription'::"text", 'boost_purchase'::"text", 'tickets'::"text"]))),
    CONSTRAINT "payment_intents_status_check" CHECK (("status" = ANY (ARRAY['initiated'::"text", 'processing'::"text", 'completed'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."payment_intents" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_payment_intent"("p_tx_ref" "text", "p_user_id" "uuid", "p_intent_kind" "text", "p_amount" numeric, "p_currency" "text", "p_context" "jsonb" DEFAULT '{}'::"jsonb", "p_provider_payload" "jsonb" DEFAULT '{}'::"jsonb", "p_checkout_url" "text" DEFAULT NULL::"text", "p_provider_response" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "public"."payment_intents"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_intent payment_intents%ROWTYPE;
BEGIN
  INSERT INTO payment_intents (
    tx_ref,
    user_id,
    intent_kind,
    status,
    amount,
    currency,
    context,
    provider_payload,
    provider_response,
    checkout_url
  )
  VALUES (
    p_tx_ref,
    p_user_id,
    p_intent_kind,
    'initiated',
    p_amount,
    p_currency,
    COALESCE(p_context, '{}'::jsonb),
    COALESCE(p_provider_payload, '{}'::jsonb),
    COALESCE(p_provider_response, '{}'::jsonb),
    p_checkout_url
  )
  ON CONFLICT (tx_ref) DO UPDATE
  SET
    user_id = EXCLUDED.user_id,
    intent_kind = EXCLUDED.intent_kind,
    amount = EXCLUDED.amount,
    currency = EXCLUDED.currency,
    context = EXCLUDED.context,
    provider_payload = EXCLUDED.provider_payload,
    provider_response = CASE
      WHEN payment_intents.status = 'completed' THEN payment_intents.provider_response
      ELSE EXCLUDED.provider_response
    END,
    checkout_url = COALESCE(EXCLUDED.checkout_url, payment_intents.checkout_url),
    status = CASE
      WHEN payment_intents.status = 'completed' THEN payment_intents.status
      ELSE 'initiated'
    END
  WHERE payment_intents.status <> 'completed'
  RETURNING * INTO v_intent;

  IF NOT FOUND THEN
    SELECT * INTO v_intent
    FROM payment_intents
    WHERE tx_ref = p_tx_ref;
  END IF;

  RETURN v_intent;
END;
$$;


ALTER FUNCTION "public"."upsert_payment_intent"("p_tx_ref" "text", "p_user_id" "uuid", "p_intent_kind" "text", "p_amount" numeric, "p_currency" "text", "p_context" "jsonb", "p_provider_payload" "jsonb", "p_checkout_url" "text", "p_provider_response" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_user_preferences"("p_email_notifications" boolean, "p_whatsapp_notifications" boolean, "p_session_timeout_minutes" integer) RETURNS "public"."user_preferences"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid uuid;
  v_row public.user_preferences;
  v_session_timeout_minutes integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_session_timeout_minutes := LEAST(GREATEST(COALESCE(p_session_timeout_minutes, 30), 5), 480);

  INSERT INTO public.user_preferences (
    user_id,
    email_notifications,
    whatsapp_notifications,
    session_timeout_minutes
  )
  VALUES (
    v_uid,
    COALESCE(p_email_notifications, true),
    COALESCE(p_whatsapp_notifications, false),
    v_session_timeout_minutes
  )
  ON CONFLICT (user_id) DO UPDATE
    SET email_notifications = EXCLUDED.email_notifications,
        whatsapp_notifications = EXCLUDED.whatsapp_notifications,
        session_timeout_minutes = EXCLUDED.session_timeout_minutes,
        updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;


ALTER FUNCTION "public"."upsert_user_preferences"("p_email_notifications" boolean, "p_whatsapp_notifications" boolean, "p_session_timeout_minutes" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."user_app_role"("p_user_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'auth'
    AS $$
  SELECT COALESCE(
    r.app_role::text,
    u.role::text,
    public.auth_user_role_fallback(p_user_id)
  )
  FROM auth.users au
  LEFT JOIN public.users u
    ON u.id = au.id
   AND u.deleted_at IS NULL
  LEFT JOIN public.roles r
    ON r.id = u.role_id
   AND r.deleted_at IS NULL
  WHERE au.id = p_user_id
    AND COALESCE(u.status::text, public.auth_user_status_fallback(p_user_id)) = 'active'
  LIMIT 1;
$$;


ALTER FUNCTION "public"."user_app_role"("p_user_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."amortization_statement_access_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "link_id" "uuid" NOT NULL,
    "event_type" "text" NOT NULL,
    "ip" "text",
    "user_agent" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "amortization_statement_access_logs_event_type_check" CHECK (("event_type" = ANY (ARRAY['view'::"text", 'pdf_download'::"text", 'revoked'::"text", 'expired_attempt'::"text", 'invalid_attempt'::"text"])))
);


ALTER TABLE "public"."amortization_statement_access_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."amortization_statement_links" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "client_id" "uuid" NOT NULL,
    "token_hash" "text" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "revoked_at" timestamp with time zone,
    "revoked_by_user_id" "uuid",
    "created_by_user_id" "uuid" NOT NULL,
    "last_accessed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."amortization_statement_links" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "user_id" "uuid",
    "action" character varying(100) NOT NULL,
    "entity_type" character varying(50),
    "entity_id" "uuid",
    "old_values" "jsonb",
    "new_values" "jsonb",
    "ip_address" character varying(45),
    "user_agent" "text",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE "public"."audit_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."client_communications" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "client_id" "uuid" NOT NULL,
    "loan_id" "uuid",
    "communication_type" character varying(20) NOT NULL,
    "subject" character varying(255),
    "message" "text" NOT NULL,
    "direction" character varying(10) NOT NULL,
    "sent_at" timestamp without time zone,
    "created_by_user_id" "uuid",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "client_communications_communication_type_check" CHECK ((("communication_type")::"text" = ANY ((ARRAY['email'::character varying, 'sms'::character varying, 'whatsapp'::character varying, 'phone'::character varying, 'in_person'::character varying, 'letter'::character varying])::"text"[]))),
    CONSTRAINT "client_communications_direction_check" CHECK ((("direction")::"text" = ANY ((ARRAY['inbound'::character varying, 'outbound'::character varying])::"text"[])))
);


ALTER TABLE "public"."client_communications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."clients" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "email" character varying(255) NOT NULL,
    "main_phone" character varying(50) NOT NULL,
    "address" "text",
    "date_of_birth" "date",
    "status" character varying(20) DEFAULT 'active'::character varying NOT NULL,
    "employment_company" character varying(255),
    "employment_position" character varying(255),
    "employment_employee_number" character varying(100),
    "employment_start_date" "date",
    "emergency_contact_name" character varying(255),
    "emergency_contact_phone" character varying(50),
    "preferred_contact_method" character varying(10) DEFAULT 'email'::character varying,
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "deleted_at" timestamp without time zone,
    "created_by_user_id" "uuid",
    "first_name" character varying(255) NOT NULL,
    "last_name" character varying(255) NOT NULL,
    "id_type" character varying(20),
    "id_number" character varying(100),
    "marital_status" character varying(20),
    "dependents" integer DEFAULT 0 NOT NULL,
    "home_phone" character varying(50),
    "nationality" character varying(100) DEFAULT 'Malawian'::character varying,
    "latitude" double precision,
    "longitude" double precision,
    "title" character varying(10),
    "gender" character varying(10),
    "bank_account_number" character varying(50),
    "bank_name" character varying(100),
    "bank_branch" character varying(100),
    "gross_monthly_income" numeric(15,2),
    "other_income" numeric(15,2),
    "total_gross_income" numeric(15,2),
    "net_take_home_pay" numeric(15,2),
    CONSTRAINT "check_gender" CHECK (((("gender")::"text" = ANY ((ARRAY['male'::character varying, 'female'::character varying, 'other'::character varying])::"text"[])) OR ("gender" IS NULL))),
    CONSTRAINT "check_title" CHECK (((("title")::"text" = ANY ((ARRAY['Prof'::character varying, 'Dr'::character varying, 'Mr'::character varying, 'Mrs'::character varying, 'Ms'::character varying])::"text"[])) OR ("title" IS NULL))),
    CONSTRAINT "clients_dependents_check" CHECK (("dependents" >= 0)),
    CONSTRAINT "clients_id_type_check" CHECK ((("id_type")::"text" = ANY ((ARRAY['national_id'::character varying, 'passport'::character varying, 'drivers_license'::character varying])::"text"[]))),
    CONSTRAINT "clients_marital_status_check" CHECK ((("marital_status")::"text" = ANY ((ARRAY['single'::character varying, 'married'::character varying, 'divorced'::character varying, 'widowed'::character varying, 'separated'::character varying])::"text"[]))),
    CONSTRAINT "clients_preferred_contact_method_check" CHECK ((("preferred_contact_method")::"text" = ANY ((ARRAY['email'::character varying, 'phone'::character varying, 'sms'::character varying])::"text"[]))),
    CONSTRAINT "clients_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['active'::character varying, 'inactive'::character varying, 'blacklisted'::character varying])::"text"[])))
);


ALTER TABLE "public"."clients" OWNER TO "postgres";


COMMENT ON COLUMN "public"."clients"."latitude" IS 'Geographic latitude coordinate of client address';



COMMENT ON COLUMN "public"."clients"."longitude" IS 'Geographic longitude coordinate of client address';



COMMENT ON COLUMN "public"."clients"."title" IS 'Salutation title: Prof, Dr, Mr, Mrs, or Ms';



COMMENT ON COLUMN "public"."clients"."gender" IS 'Gender: male, female, or other';



COMMENT ON COLUMN "public"."clients"."bank_account_number" IS 'Bank account number for loan disbursement';



COMMENT ON COLUMN "public"."clients"."bank_name" IS 'Name of the bank';



COMMENT ON COLUMN "public"."clients"."bank_branch" IS 'Branch name of the bank';



CREATE TABLE IF NOT EXISTS "public"."collaterals" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "application_id" "uuid" NOT NULL,
    "collateral_type" character varying(100) NOT NULL,
    "description" "text",
    "assessed_value" numeric(15,2) NOT NULL,
    "endorsed" boolean DEFAULT false NOT NULL,
    "endorsement_date" "date",
    "location" character varying(255),
    "registration_number" character varying(100),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."collaterals" OWNER TO "postgres";


COMMENT ON TABLE "public"."collaterals" IS 'Collateral information for loan applications. Images are stored as documents with type=''collateral'' linked via application_id.';



COMMENT ON COLUMN "public"."collaterals"."application_id" IS 'Reference to the loan application';



COMMENT ON COLUMN "public"."collaterals"."collateral_type" IS 'Type of collateral (e.g., vehicle, property, equipment, other)';



COMMENT ON COLUMN "public"."collaterals"."description" IS 'Detailed description of the collateral';



COMMENT ON COLUMN "public"."collaterals"."assessed_value" IS 'Assessed value of the collateral for exposure monitoring';



COMMENT ON COLUMN "public"."collaterals"."endorsed" IS 'Whether the collateral has been endorsed. All collaterals must be endorsed before loan disbursement.';



COMMENT ON COLUMN "public"."collaterals"."endorsement_date" IS 'Date when the collateral was endorsed';



COMMENT ON COLUMN "public"."collaterals"."location" IS 'Physical location of the collateral';



COMMENT ON COLUMN "public"."collaterals"."registration_number" IS 'Registration or identification number for the collateral';



CREATE TABLE IF NOT EXISTS "public"."collection_case_actions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "collection_month" "date" NOT NULL,
    "action_type" "text" NOT NULL,
    "action_channel" "text",
    "action_notes" "text",
    "created_by_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "collection_case_actions_action_type_check" CHECK (("action_type" = ANY (ARRAY['reminder_sent'::"text", 'resolved'::"text", 'reopened'::"text"])))
);


ALTER TABLE "public"."collection_case_actions" OWNER TO "postgres";


COMMENT ON TABLE "public"."collection_case_actions" IS 'Audit trail of collection actions (reminders, resolved, reopened).';



CREATE TABLE IF NOT EXISTS "public"."collection_case_states" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "collection_month" "date" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "resolution_notes" "text",
    "resolved_at" timestamp with time zone,
    "resolved_by_user_id" "uuid",
    "last_reminder_sent_at" timestamp with time zone,
    "reminders_sent_count" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "collection_case_states_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'resolved'::"text"])))
);


ALTER TABLE "public"."collection_case_states" OWNER TO "postgres";


COMMENT ON TABLE "public"."collection_case_states" IS 'Persistent state for collection cases per loan/month (open/resolved, reminder counters).';



CREATE TABLE IF NOT EXISTS "public"."collections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "repayment_id" "uuid",
    "loan_id" "uuid" NOT NULL,
    "client_id" "uuid" NOT NULL,
    "collection_date" "date" NOT NULL,
    "amount" numeric(14,2) NOT NULL,
    "principal_amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "interest_amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "penalty_amount" numeric(14,2) DEFAULT 0 NOT NULL,
    "payment_state" "text" DEFAULT 'full'::"text" NOT NULL,
    "recorded_by_user_id" "uuid",
    "confirmed_by_user_id" "uuid",
    "notes" "text",
    "metadata" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "collections_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "collections_interest_amount_check" CHECK (("interest_amount" >= (0)::numeric)),
    CONSTRAINT "collections_payment_state_check" CHECK (("payment_state" = ANY (ARRAY['full'::"text", 'partial'::"text"]))),
    CONSTRAINT "collections_penalty_amount_check" CHECK (("penalty_amount" >= (0)::numeric)),
    CONSTRAINT "collections_principal_amount_check" CHECK (("principal_amount" >= (0)::numeric))
);


ALTER TABLE "public"."collections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."document_signatures" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "document_id" "uuid" NOT NULL,
    "client_full_name" "text" NOT NULL,
    "client_id_number" "text",
    "signature_data_url" "text" NOT NULL,
    "signature_hash" "text" NOT NULL,
    "captured_by_user_id" "uuid",
    "signed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."document_signatures" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."document_upload_links" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "token_hash" "text" NOT NULL,
    "entity_type" "text" NOT NULL,
    "entity_id" "uuid" NOT NULL,
    "application_id" "uuid",
    "document_type" "text" NOT NULL,
    "description" "text",
    "id_type" "text",
    "expiry_date" "date",
    "allowed_mime_patterns" "text"[] DEFAULT ARRAY['image/*'::"text", 'application/pdf'::"text"] NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "max_uploads" integer DEFAULT 1 NOT NULL,
    "uploads_count" integer DEFAULT 0 NOT NULL,
    "created_by_user_id" "uuid" NOT NULL,
    "used_at" timestamp with time zone,
    "used_ip" "text",
    "used_user_agent" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "document_upload_links_entity_type_check" CHECK (("entity_type" = ANY (ARRAY['client'::"text", 'application'::"text", 'loan'::"text"]))),
    CONSTRAINT "document_upload_links_max_uploads_check" CHECK (("max_uploads" > 0)),
    CONSTRAINT "document_upload_links_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'used'::"text", 'expired'::"text", 'revoked'::"text"]))),
    CONSTRAINT "document_upload_links_uploads_count_check" CHECK (("uploads_count" >= 0))
);


ALTER TABLE "public"."document_upload_links" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."documents" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "entity_type" character varying(20) NOT NULL,
    "entity_id" "uuid" NOT NULL,
    "document_type" character varying(30) NOT NULL,
    "name" character varying(255) NOT NULL,
    "file_path" character varying(500) NOT NULL,
    "file_name" character varying(255) NOT NULL,
    "file_size" integer NOT NULL,
    "mime_type" character varying(100),
    "uploaded_by_user_id" "uuid",
    "description" "text",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "deleted_at" timestamp without time zone,
    "expiry_date" timestamp without time zone,
    "application_id" "uuid",
    "id_type" character varying(20),
    CONSTRAINT "documents_document_type_check" CHECK ((("document_type")::"text" = ANY ((ARRAY['id'::character varying, 'payslip'::character varying, 'verification'::character varying, 'psm'::character varying, 'business_certificate'::character varying, 'bank_statement'::character varying, 'lpo'::character varying, 'mou'::character varying, 'collateral'::character varying, 'loan_application_form'::character varying, 'facility_offer_letter'::character varying, 'loan_agreement_form'::character varying, 'loan_acknowledgement_form'::character varying, 'pledge_of_surety'::character varying, 'other'::character varying])::"text"[]))),
    CONSTRAINT "documents_entity_type_check" CHECK ((("entity_type")::"text" = ANY ((ARRAY['client'::character varying, 'application'::character varying, 'loan'::character varying])::"text"[]))),
    CONSTRAINT "documents_id_type_check" CHECK ((("id_type" IS NULL) OR (("id_type")::"text" = ANY ((ARRAY['national_id'::character varying, 'passport'::character varying, 'drivers_license'::character varying])::"text"[]))))
);


ALTER TABLE "public"."documents" OWNER TO "postgres";


COMMENT ON COLUMN "public"."documents"."expiry_date" IS 'Expiry date for documents that have expiration (e.g., ID cards, passports, driver licenses)';



COMMENT ON COLUMN "public"."documents"."application_id" IS 'Foreign key to loan_applications. Every document must be linked to an application to prevent data loss.';



COMMENT ON COLUMN "public"."documents"."id_type" IS 'Type of ID document: national_id, passport, or drivers_license. Only applicable when document_type is "id".';



CREATE TABLE IF NOT EXISTS "public"."email_notification_queue" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "dedupe_key" "text",
    "recipient_email" "text" NOT NULL,
    "recipient_user_id" "uuid",
    "subject" "text" NOT NULL,
    "body" "text" NOT NULL,
    "metadata" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    CONSTRAINT "email_notification_queue_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'sent'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."email_notification_queue" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."financial_journal" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "journal_number" character varying NOT NULL,
    "journal_type" character varying NOT NULL,
    "related_entity_type" character varying,
    "related_entity_id" "uuid",
    "amount" numeric(18,2) NOT NULL,
    "currency" character varying(3) DEFAULT 'MWK'::character varying,
    "debit_account" character varying NOT NULL,
    "credit_account" character varying NOT NULL,
    "posted" boolean DEFAULT false NOT NULL,
    "posted_at" timestamp without time zone,
    "created_by_user_id" "uuid",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "metadata" "jsonb",
    CONSTRAINT "financial_journal_journal_type_check" CHECK ((("journal_type")::"text" = ANY ((ARRAY['disbursement'::character varying, 'repayment'::character varying, 'fee'::character varying, 'penalty'::character varying, 'reversal'::character varying, 'commission'::character varying, 'settlement'::character varying, 'other'::character varying])::"text"[]))),
    CONSTRAINT "financial_journal_related_entity_type_check" CHECK ((("related_entity_type")::"text" = ANY ((ARRAY['loan'::character varying, 'repayment'::character varying, 'application'::character varying, 'client'::character varying, 'commission'::character varying])::"text"[])))
);


ALTER TABLE "public"."financial_journal" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."financial_journal_entries" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "journal_id" "uuid" NOT NULL,
    "entry_type" character varying NOT NULL,
    "account" character varying NOT NULL,
    "amount" numeric(18,2) NOT NULL,
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "financial_journal_entries_entry_type_check" CHECK ((("entry_type")::"text" = ANY ((ARRAY['debit'::character varying, 'credit'::character varying])::"text"[])))
);


ALTER TABLE "public"."financial_journal_entries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."group_members" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "application_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "national_id" character varying(100) NOT NULL,
    "amount" numeric(15,2) NOT NULL,
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


ALTER TABLE "public"."group_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."loan_application_status_history" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "application_id" "uuid" NOT NULL,
    "status" character varying(20) NOT NULL,
    "changed_by_user_id" "uuid",
    "notes" "text",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "loan_application_status_history_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['draft'::character varying, 'submitted'::character varying, 'under_review'::character varying, 'approved'::character varying, 'rejected'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."loan_application_status_history" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."loan_audit_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "event_type" character varying(100) NOT NULL,
    "event_description" "text" NOT NULL,
    "old_value" "jsonb",
    "new_value" "jsonb",
    "changed_by_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "loan_audit_logs_event_type_check" CHECK ((("event_type")::"text" = ANY ((ARRAY['penalty_accrual'::character varying, 'status_change'::character varying, 'notice_issued'::character varying, 'threshold_flag'::character varying, 'manual_override'::character varying, 'collateral_endorsed'::character varying, 'disbursement'::character varying, 'repayment'::character varying, 'extension'::character varying, 'other'::character varying])::"text"[])))
);


ALTER TABLE "public"."loan_audit_logs" OWNER TO "postgres";


COMMENT ON TABLE "public"."loan_audit_logs" IS 'Immutable audit trail for all key loan system events. Records cannot be updated or deleted for regulatory compliance.';



COMMENT ON COLUMN "public"."loan_audit_logs"."loan_id" IS 'Reference to the loan';



COMMENT ON COLUMN "public"."loan_audit_logs"."event_type" IS 'Type of event: penalty_accrual, status_change, notice_issued, threshold_flag, manual_override, etc.';



COMMENT ON COLUMN "public"."loan_audit_logs"."event_description" IS 'Human-readable description of the event';



COMMENT ON COLUMN "public"."loan_audit_logs"."old_value" IS 'Previous state before change (stored as JSONB)';



COMMENT ON COLUMN "public"."loan_audit_logs"."new_value" IS 'New state after change (stored as JSONB)';



COMMENT ON COLUMN "public"."loan_audit_logs"."changed_by_user_id" IS 'User who triggered the event (nullable for system-generated events)';



COMMENT ON COLUMN "public"."loan_audit_logs"."created_at" IS 'Immutable timestamp when event occurred';



CREATE TABLE IF NOT EXISTS "public"."loan_extension_requests" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "original_term" integer NOT NULL,
    "new_term" integer NOT NULL,
    "reason" "text" NOT NULL,
    "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "requested_date" "date" NOT NULL,
    "approved_date" "date",
    "approved_by_user_id" "uuid",
    "rejected_by_user_id" "uuid",
    "rejection_reason" "text",
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "loan_extension_requests_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::"text"[])))
);


ALTER TABLE "public"."loan_extension_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."loan_notices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "notice_type" character varying(50) NOT NULL,
    "notice_date" "date" NOT NULL,
    "delivery_status" character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    "delivery_date" "date",
    "delivery_method" character varying(100),
    "notes" "text",
    "created_by_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "loan_notices_delivery_status_check" CHECK ((("delivery_status")::"text" = ANY ((ARRAY['pending'::character varying, 'delivered'::character varying, 'failed'::character varying])::"text"[]))),
    CONSTRAINT "loan_notices_notice_type_check" CHECK ((("notice_type")::"text" = ANY ((ARRAY['initial'::character varying, 'final_7day'::character varying])::"text"[])))
);


ALTER TABLE "public"."loan_notices" OWNER TO "postgres";


COMMENT ON TABLE "public"."loan_notices" IS 'Notice of Sale records for loans. Tracks initial notices and final 7-day notices.';



COMMENT ON COLUMN "public"."loan_notices"."loan_id" IS 'Reference to the loan';



COMMENT ON COLUMN "public"."loan_notices"."notice_type" IS 'Type of notice: initial (at DEFAULT status) or final_7day (30 days after DEFAULT)';



COMMENT ON COLUMN "public"."loan_notices"."notice_date" IS 'Date when notice was issued';



COMMENT ON COLUMN "public"."loan_notices"."delivery_status" IS 'Status of notice delivery: pending, delivered, or failed';



COMMENT ON COLUMN "public"."loan_notices"."delivery_date" IS 'Date when notice was delivered';



COMMENT ON COLUMN "public"."loan_notices"."delivery_method" IS 'Method used to deliver notice (e.g., email, postal, hand-delivered)';



COMMENT ON COLUMN "public"."loan_notices"."notes" IS 'Additional notes about the notice';



COMMENT ON COLUMN "public"."loan_notices"."created_by_user_id" IS 'User who created/issued the notice';



CREATE TABLE IF NOT EXISTS "public"."loan_products" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "type" character varying(20) NOT NULL,
    "name" character varying(255) NOT NULL,
    "code" character varying(50) NOT NULL,
    "interest_rate" numeric(6,4) NOT NULL,
    "processing_fee" numeric(18,2) NOT NULL,
    "interest_method" character varying(20) NOT NULL,
    "min_amount" numeric(18,2) NOT NULL,
    "max_amount" numeric(18,2) NOT NULL,
    "min_term" integer NOT NULL,
    "max_term" integer NOT NULL,
    "repayment_start_delay" integer DEFAULT 1 NOT NULL,
    "status" character varying(20) DEFAULT 'active'::character varying NOT NULL,
    "requires_employee_number" boolean DEFAULT false NOT NULL,
    "requires_psm_verification" boolean DEFAULT false NOT NULL,
    "requires_business_certificate" boolean DEFAULT false NOT NULL,
    "requires_mou" boolean DEFAULT false NOT NULL,
    "requires_collateral" boolean DEFAULT false NOT NULL,
    "collateral_threshold" numeric(18,2),
    "requires_group" boolean DEFAULT false NOT NULL,
    "min_group_size" integer,
    "max_group_size" integer,
    "requires_deposit" boolean DEFAULT false NOT NULL,
    "deposit_percentage" numeric(6,4),
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "deleted_at" timestamp without time zone,
    "penalty_rate" numeric(5,2) DEFAULT 5.0 NOT NULL,
    "grace_period_days" integer DEFAULT 5 NOT NULL,
    CONSTRAINT "loan_products_check" CHECK (("max_amount" >= "min_amount")),
    CONSTRAINT "loan_products_check1" CHECK (("max_term" >= "min_term")),
    CONSTRAINT "loan_products_interest_method_check" CHECK ((("interest_method")::"text" = ANY ((ARRAY['simple_compound'::character varying, 'true_compound'::character varying, 'reducing_balance'::character varying])::"text"[]))),
    CONSTRAINT "loan_products_interest_rate_check" CHECK (("interest_rate" >= (0)::numeric)),
    CONSTRAINT "loan_products_min_amount_check" CHECK (("min_amount" > (0)::numeric)),
    CONSTRAINT "loan_products_min_term_check" CHECK (("min_term" > 0)),
    CONSTRAINT "loan_products_processing_fee_check" CHECK (("processing_fee" >= (0)::numeric)),
    CONSTRAINT "loan_products_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['active'::character varying, 'inactive'::character varying])::"text"[]))),
    CONSTRAINT "loan_products_type_check" CHECK ((("type")::"text" = ANY ((ARRAY['civil'::character varying, 'business'::character varying, 'contract'::character varying, 'private_employee'::character varying, 'group'::character varying])::"text"[])))
);


ALTER TABLE "public"."loan_products" OWNER TO "postgres";


COMMENT ON COLUMN "public"."loan_products"."penalty_rate" IS 'Default penalty rate (%) applied to loans created from this product';



COMMENT ON COLUMN "public"."loan_products"."grace_period_days" IS 'Default grace period days applied to loans created from this product';



CREATE TABLE IF NOT EXISTS "public"."repayment_schedules" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "loan_id" "uuid" NOT NULL,
    "payment_number" integer NOT NULL,
    "due_date" "date" NOT NULL,
    "principal_amount" numeric(18,2) NOT NULL,
    "interest_amount" numeric(18,2) NOT NULL,
    "total_amount" numeric(18,2) NOT NULL,
    "balance_after_payment" numeric(18,2) NOT NULL,
    "status" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "paid_date" "date",
    "paid_amount" numeric(18,2) DEFAULT 0 NOT NULL,
    "penalty_amount" numeric(18,2) DEFAULT 0 NOT NULL,
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "repayment_schedules_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'paid'::character varying, 'overdue'::character varying, 'skipped'::character varying, 'partial'::character varying])::"text"[])))
);


ALTER TABLE "public"."repayment_schedules" OWNER TO "postgres";


CREATE MATERIALIZED VIEW "public"."mv_par30" AS
 SELECT "l"."id" AS "loan_id",
    "l"."client_id",
    "l"."product_id",
    "sum"(
        CASE
            WHEN (("rs"."due_date" <= ("public"."get_business_date"() - 30)) AND (("rs"."status")::"text" <> 'paid'::"text")) THEN "rs"."total_amount"
            ELSE (0)::numeric
        END) AS "past_due_amount",
    "sum"(
        CASE
            WHEN ("rs"."due_date" <= ("public"."get_business_date"() - 30)) THEN 1
            ELSE 0
        END) AS "past_due_count",
    "public"."get_business_date"() AS "as_of"
   FROM ("public"."loans" "l"
     JOIN "public"."repayment_schedules" "rs" ON (("rs"."loan_id" = "l"."id")))
  GROUP BY "l"."id", "l"."client_id", "l"."product_id"
  WITH NO DATA;


ALTER MATERIALIZED VIEW "public"."mv_par30" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "extensions"."uuid_generate_v4"() NOT NULL,
    "user_id" "uuid",
    "notification_type" character varying(30) NOT NULL,
    "title" character varying(255) NOT NULL,
    "message" "text" NOT NULL,
    "entity_type" character varying(20),
    "entity_id" "uuid",
    "is_read" boolean DEFAULT false NOT NULL,
    "read_at" timestamp without time zone,
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "notifications_entity_type_check" CHECK ((("entity_type")::"text" = ANY ((ARRAY['application'::character varying, 'loan'::character varying, 'repayment'::character varying, 'commission'::character varying, 'system'::character varying])::"text"[]))),
    CONSTRAINT "notifications_notification_type_check" CHECK ((("notification_type")::"text" = ANY ((ARRAY['application_submitted'::character varying, 'application_approved'::character varying, 'application_rejected'::character varying, 'loan_disbursed'::character varying, 'payment_due'::character varying, 'payment_overdue'::character varying, 'payment_received'::character varying, 'commission_earned'::character varying, 'commission_paid'::character varying, 'system_announcement'::character varying, 'other'::character varying])::"text"[])))
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ops_job_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "job_name" "text" NOT NULL,
    "job_category" "text" NOT NULL,
    "status" "text" NOT NULL,
    "message" "text" NOT NULL,
    "business_date" "date",
    "details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ops_job_events_job_category_check" CHECK (("job_category" = ANY (ARRAY['cron'::"text", 'rpc'::"text", 'reconciliation'::"text"]))),
    CONSTRAINT "ops_job_events_status_check" CHECK (("status" = ANY (ARRAY['success'::"text", 'warning'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."ops_job_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."ops_job_events" IS 'Operational monitoring ledger for cron, RPC, and reconciliation events.';



CREATE TABLE IF NOT EXISTS "public"."payment_reconciliation" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "provider_event_id" character varying NOT NULL,
    "payment_provider_event_id" "uuid",
    "matched_financial_journal_id" "uuid",
    "matched_repayment_id" "uuid",
    "match_score" numeric(6,4),
    "status" character varying DEFAULT 'unmatched'::character varying NOT NULL,
    "matched_at" timestamp without time zone,
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT "payment_reconciliation_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['unmatched'::character varying, 'auto_matched'::character varying, 'manual_review'::character varying, 'matched'::character varying, 'reconciled'::character varying])::"text"[])))
);


ALTER TABLE "public"."payment_reconciliation" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."permissions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "category" "text" NOT NULL
);


ALTER TABLE "public"."permissions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "report_code" "text" NOT NULL,
    "report_name" "text" NOT NULL,
    "category" "text" NOT NULL,
    "date_from" "date" NOT NULL,
    "date_to" "date" NOT NULL,
    "format" "text" DEFAULT 'pdf'::"text" NOT NULL,
    "file_name" "text" NOT NULL,
    "generated_by_user_id" "uuid",
    "generated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "reports_category_check" CHECK (("category" = ANY (ARRAY['portfolio'::"text", 'performance'::"text", 'collection'::"text", 'financial'::"text"]))),
    CONSTRAINT "reports_date_range_check" CHECK (("date_from" <= "date_to")),
    CONSTRAINT "reports_format_check" CHECK (("format" = 'pdf'::"text"))
);


ALTER TABLE "public"."reports" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."review_assignments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "application_id" "uuid" NOT NULL,
    "reviewer_user_id" "uuid" NOT NULL,
    "assigned_by_user_id" "uuid",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "assigned_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "completed_at" timestamp with time zone,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "review_assignments_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'completed'::"text", 'reassigned'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."review_assignments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."role_permissions" (
    "role_id" "uuid" NOT NULL,
    "permission_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."role_permissions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."roles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "app_role" "text" NOT NULL,
    "loan_type" "text",
    "is_system" boolean DEFAULT false NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "loan_types" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    CONSTRAINT "roles_app_role_check" CHECK (("app_role" = ANY (ARRAY['super_admin'::"text", 'admin'::"text", 'credit_officer'::"text", 'head_of_credit'::"text"]))),
    CONSTRAINT "roles_loan_type_check" CHECK (("loan_type" = ANY (ARRAY['civil'::"text", 'business'::"text", 'contract'::"text", 'private_employee'::"text", 'group'::"text"]))),
    CONSTRAINT "roles_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'inactive'::"text"])))
);


ALTER TABLE "public"."roles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."simulation_job_runs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sim_date" "date" NOT NULL,
    "job_name" "text" NOT NULL,
    "status" "text" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "finished_at" timestamp with time zone,
    "error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "simulation_job_runs_status_check" CHECK (("status" = ANY (ARRAY['running'::"text", 'success'::"text", 'failed'::"text", 'skipped'::"text"])))
);


ALTER TABLE "public"."simulation_job_runs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."simulation_settings" (
    "setting_key" "text" NOT NULL,
    "setting_value" "text",
    "setting_type" "text" DEFAULT 'string'::"text" NOT NULL,
    "category" "text" DEFAULT 'simulation'::"text" NOT NULL,
    "description" "text",
    "is_public" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."simulation_settings" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."simulation_state" WITH ("security_invoker"='true', "security_barrier"='true') AS
 SELECT COALESCE(( SELECT ("lower"("simulation_settings"."setting_value") = ANY (ARRAY['true'::"text", '1'::"text", 'yes'::"text", 'on'::"text"]))
           FROM "public"."simulation_settings"
          WHERE ("simulation_settings"."setting_key" = 'simulation.enabled'::"text")
         LIMIT 1), false) AS "enabled",
    COALESCE(( SELECT ("simulation_settings"."setting_value")::"date" AS "setting_value"
           FROM "public"."simulation_settings"
          WHERE ("simulation_settings"."setting_key" = 'simulation.current_business_date'::"text")
         LIMIT 1), CURRENT_DATE) AS "current_business_date",
    ( SELECT ("simulation_settings"."setting_value")::timestamp with time zone AS "setting_value"
           FROM "public"."simulation_settings"
          WHERE ("simulation_settings"."setting_key" = 'simulation.last_advanced_at'::"text")
         LIMIT 1) AS "last_advanced_at",
    COALESCE(( SELECT ("simulation_settings"."setting_value")::integer AS "setting_value"
           FROM "public"."simulation_settings"
          WHERE ("simulation_settings"."setting_key" = 'simulation.version'::"text")
         LIMIT 1), 1) AS "version";


ALTER VIEW "public"."simulation_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_mfa_recovery_codes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "code_hash" "text" NOT NULL,
    "used_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "replaced_at" timestamp with time zone
);


ALTER TABLE "public"."user_mfa_recovery_codes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_roles" (
    "user_id" "uuid" NOT NULL,
    "role_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_roles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "email" character varying(255) NOT NULL,
    "role" character varying(20) DEFAULT 'agent'::character varying NOT NULL,
    "credit_officer_loan_type" character varying(20),
    "status" character varying(20) DEFAULT 'active'::character varying NOT NULL,
    "last_login_at" timestamp without time zone,
    "created_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "updated_at" timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    "deleted_at" timestamp without time zone,
    "role_id" "uuid",
    CONSTRAINT "users_credit_officer_loan_type_check" CHECK ((("credit_officer_loan_type")::"text" = ANY ((ARRAY['civil'::character varying, 'business'::character varying, 'contract'::character varying, 'private_employee'::character varying, 'group'::character varying])::"text"[]))),
    CONSTRAINT "users_role_check" CHECK ((("role")::"text" = ANY ((ARRAY['admin'::character varying, 'credit_officer'::character varying, 'head_of_credit'::character varying, 'super_admin'::character varying])::"text"[]))),
    CONSTRAINT "users_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['active'::character varying, 'inactive'::character varying, 'suspended'::character varying])::"text"[])))
);


ALTER TABLE "public"."users" OWNER TO "postgres";


COMMENT ON COLUMN "public"."users"."id" IS 'References auth.users.id - one-to-one relationship';



CREATE OR REPLACE VIEW "public"."vw_par30_secure" WITH ("security_barrier"='true') AS
 SELECT "loan_id",
    "client_id",
    "product_id",
    "past_due_amount",
    "past_due_count",
    "as_of"
   FROM "public"."mv_par30" "m"
  WHERE ("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND (EXISTS ( SELECT 1
           FROM "public"."loans" "l"
          WHERE (("l"."id" = "m"."loan_id") AND ("l"."deleted_at" IS NULL))))));


ALTER VIEW "public"."vw_par30_secure" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."witnesses" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "application_id" "uuid" NOT NULL,
    "name" character varying(255) NOT NULL,
    "signature" "text",
    "occupation" character varying(100),
    "phone" character varying(20),
    "address" "text",
    "date" "date",
    "created_at" timestamp without time zone DEFAULT "now"(),
    "updated_at" timestamp without time zone DEFAULT "now"()
);


ALTER TABLE "public"."witnesses" OWNER TO "postgres";


COMMENT ON TABLE "public"."witnesses" IS 'Witness information for loan application documents';



COMMENT ON COLUMN "public"."witnesses"."application_id" IS 'Reference to the loan application';



COMMENT ON COLUMN "public"."witnesses"."name" IS 'Full name of the witness';



COMMENT ON COLUMN "public"."witnesses"."signature" IS 'Digital signature or file reference (future implementation)';



COMMENT ON COLUMN "public"."witnesses"."occupation" IS 'Occupation of the witness';



COMMENT ON COLUMN "public"."witnesses"."phone" IS 'Phone number of the witness';



COMMENT ON COLUMN "public"."witnesses"."address" IS 'Residential address of the witness';



COMMENT ON COLUMN "public"."witnesses"."date" IS 'Date when witness signed';



ALTER TABLE ONLY "public"."amortization_statement_access_logs"
    ADD CONSTRAINT "amortization_statement_access_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."amortization_statement_links"
    ADD CONSTRAINT "amortization_statement_links_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."amortization_statement_links"
    ADD CONSTRAINT "amortization_statement_links_token_hash_key" UNIQUE ("token_hash");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."client_communications"
    ADD CONSTRAINT "client_communications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."clients"
    ADD CONSTRAINT "clients_id_number_key" UNIQUE ("id_number");



ALTER TABLE ONLY "public"."clients"
    ADD CONSTRAINT "clients_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."collaterals"
    ADD CONSTRAINT "collaterals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."collection_case_actions"
    ADD CONSTRAINT "collection_case_actions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."collection_case_states"
    ADD CONSTRAINT "collection_case_states_loan_id_collection_month_key" UNIQUE ("loan_id", "collection_month");



ALTER TABLE ONLY "public"."collection_case_states"
    ADD CONSTRAINT "collection_case_states_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."collections"
    ADD CONSTRAINT "collections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."collections"
    ADD CONSTRAINT "collections_repayment_id_key" UNIQUE ("repayment_id");



ALTER TABLE ONLY "public"."document_signatures"
    ADD CONSTRAINT "document_signatures_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."document_upload_links"
    ADD CONSTRAINT "document_upload_links_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."document_upload_links"
    ADD CONSTRAINT "document_upload_links_token_hash_key" UNIQUE ("token_hash");



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."email_notification_queue"
    ADD CONSTRAINT "email_notification_queue_dedupe_key_key" UNIQUE ("dedupe_key");



ALTER TABLE ONLY "public"."email_notification_queue"
    ADD CONSTRAINT "email_notification_queue_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."financial_journal_entries"
    ADD CONSTRAINT "financial_journal_entries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."financial_journal"
    ADD CONSTRAINT "financial_journal_journal_number_key" UNIQUE ("journal_number");



ALTER TABLE ONLY "public"."financial_journal"
    ADD CONSTRAINT "financial_journal_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loan_application_status_history"
    ADD CONSTRAINT "loan_application_status_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_application_number_key" UNIQUE ("application_number");



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loan_audit_logs"
    ADD CONSTRAINT "loan_audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loan_extension_requests"
    ADD CONSTRAINT "loan_extension_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loan_notices"
    ADD CONSTRAINT "loan_notices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loan_products"
    ADD CONSTRAINT "loan_products_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."loan_products"
    ADD CONSTRAINT "loan_products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."loans"
    ADD CONSTRAINT "loans_loan_number_key" UNIQUE ("loan_number");



ALTER TABLE ONLY "public"."loans"
    ADD CONSTRAINT "loans_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."ops_job_events"
    ADD CONSTRAINT "ops_job_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_intents"
    ADD CONSTRAINT "payment_intents_pkey" PRIMARY KEY ("tx_ref");



ALTER TABLE ONLY "public"."payment_reconciliation"
    ADD CONSTRAINT "payment_reconciliation_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."penalty_accruals"
    ADD CONSTRAINT "penalty_accruals_loan_date_unique" UNIQUE ("loan_id", "accrual_date");



COMMENT ON CONSTRAINT "penalty_accruals_loan_date_unique" ON "public"."penalty_accruals" IS 'Prevents duplicate penalty accruals for the same loan on the same date';



ALTER TABLE ONLY "public"."penalty_accruals"
    ADD CONSTRAINT "penalty_accruals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."permissions"
    ADD CONSTRAINT "permissions_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."permissions"
    ADD CONSTRAINT "permissions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."repayment_schedules"
    ADD CONSTRAINT "repayment_schedules_loan_id_payment_number_key" UNIQUE ("loan_id", "payment_number");



ALTER TABLE ONLY "public"."repayment_schedules"
    ADD CONSTRAINT "repayment_schedules_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."repayments"
    ADD CONSTRAINT "repayments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."repayments"
    ADD CONSTRAINT "repayments_repayment_number_key" UNIQUE ("repayment_number");



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."review_assignments"
    ADD CONSTRAINT "review_assignments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_id");



ALTER TABLE ONLY "public"."roles"
    ADD CONSTRAINT "roles_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."roles"
    ADD CONSTRAINT "roles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."simulation_job_runs"
    ADD CONSTRAINT "simulation_job_runs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."simulation_job_runs"
    ADD CONSTRAINT "simulation_job_runs_sim_date_job_name_key" UNIQUE ("sim_date", "job_name");



ALTER TABLE ONLY "public"."simulation_settings"
    ADD CONSTRAINT "simulation_settings_pkey" PRIMARY KEY ("setting_key");



ALTER TABLE ONLY "public"."user_mfa_recovery_codes"
    ADD CONSTRAINT "user_mfa_recovery_codes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_preferences"
    ADD CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_pkey" PRIMARY KEY ("user_id", "role_id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."witnesses"
    ADD CONSTRAINT "witnesses_pkey" PRIMARY KEY ("id");



CREATE INDEX "financial_journal_related_idx" ON "public"."financial_journal" USING "btree" ("related_entity_type", "related_entity_id");



CREATE INDEX "idx_amortization_statement_access_logs_link_created_at" ON "public"."amortization_statement_access_logs" USING "btree" ("link_id", "created_at" DESC);



CREATE INDEX "idx_amortization_statement_links_active_expiry" ON "public"."amortization_statement_links" USING "btree" ("expires_at") WHERE ("revoked_at" IS NULL);



CREATE INDEX "idx_amortization_statement_links_loan_client_created_at" ON "public"."amortization_statement_links" USING "btree" ("loan_id", "client_id", "created_at" DESC);



CREATE INDEX "idx_amortization_statement_links_token_hash" ON "public"."amortization_statement_links" USING "btree" ("token_hash");



CREATE INDEX "idx_applications_client_status" ON "public"."loan_applications" USING "btree" ("client_id", "status");



CREATE INDEX "idx_applications_product_status" ON "public"."loan_applications" USING "btree" ("product_id", "status");



CREATE INDEX "idx_audit_logs_action" ON "public"."audit_logs" USING "btree" ("action");



CREATE INDEX "idx_audit_logs_created_at" ON "public"."audit_logs" USING "btree" ("created_at");



CREATE INDEX "idx_audit_logs_entity" ON "public"."audit_logs" USING "btree" ("entity_type", "entity_id");



CREATE INDEX "idx_audit_logs_user_id" ON "public"."audit_logs" USING "btree" ("user_id");



CREATE INDEX "idx_client_communications_client_id" ON "public"."client_communications" USING "btree" ("client_id");



CREATE INDEX "idx_client_communications_communication_type" ON "public"."client_communications" USING "btree" ("communication_type");



CREATE INDEX "idx_client_communications_created_at" ON "public"."client_communications" USING "btree" ("created_at");



CREATE INDEX "idx_client_communications_loan_id" ON "public"."client_communications" USING "btree" ("loan_id");



CREATE INDEX "idx_clients_bank_account" ON "public"."clients" USING "btree" ("bank_account_number") WHERE ("bank_account_number" IS NOT NULL);



CREATE INDEX "idx_clients_created_by" ON "public"."clients" USING "btree" ("created_by_user_id");



CREATE INDEX "idx_clients_deleted_at" ON "public"."clients" USING "btree" ("deleted_at");



CREATE INDEX "idx_clients_email" ON "public"."clients" USING "btree" ("email");



CREATE INDEX "idx_clients_email_phone" ON "public"."clients" USING "btree" ("email", "main_phone");



CREATE INDEX "idx_clients_first_name" ON "public"."clients" USING "btree" ("first_name");



CREATE INDEX "idx_clients_full_name" ON "public"."clients" USING "btree" ("first_name", "last_name");



CREATE INDEX "idx_clients_home_phone" ON "public"."clients" USING "btree" ("home_phone");



CREATE INDEX "idx_clients_id_number" ON "public"."clients" USING "btree" ("id_number");



CREATE INDEX "idx_clients_id_type" ON "public"."clients" USING "btree" ("id_type");



CREATE INDEX "idx_clients_last_name" ON "public"."clients" USING "btree" ("last_name");



CREATE INDEX "idx_clients_location" ON "public"."clients" USING "gist" ("point"("longitude", "latitude")) WHERE (("latitude" IS NOT NULL) AND ("longitude" IS NOT NULL));



CREATE INDEX "idx_clients_main_phone" ON "public"."clients" USING "btree" ("main_phone");



CREATE INDEX "idx_clients_marital_status" ON "public"."clients" USING "btree" ("marital_status");



CREATE INDEX "idx_clients_nationality" ON "public"."clients" USING "btree" ("nationality");



CREATE INDEX "idx_clients_status" ON "public"."clients" USING "btree" ("status");



CREATE INDEX "idx_collaterals_application_id" ON "public"."collaterals" USING "btree" ("application_id");



CREATE INDEX "idx_collaterals_endorsed" ON "public"."collaterals" USING "btree" ("application_id", "endorsed") WHERE ("endorsed" = false);



CREATE INDEX "idx_collection_case_actions_loan_month" ON "public"."collection_case_actions" USING "btree" ("loan_id", "collection_month");



CREATE INDEX "idx_collection_case_states_loan_id" ON "public"."collection_case_states" USING "btree" ("loan_id");



CREATE INDEX "idx_collection_case_states_month" ON "public"."collection_case_states" USING "btree" ("collection_month");



CREATE INDEX "idx_collections_client_date" ON "public"."collections" USING "btree" ("client_id", "collection_date" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_collections_date" ON "public"."collections" USING "btree" ("collection_date" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_collections_loan_date" ON "public"."collections" USING "btree" ("loan_id", "collection_date" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_document_upload_links_entity" ON "public"."document_upload_links" USING "btree" ("entity_type", "entity_id");



CREATE INDEX "idx_document_upload_links_status_expires" ON "public"."document_upload_links" USING "btree" ("status", "expires_at");



CREATE INDEX "idx_documents_application_id" ON "public"."documents" USING "btree" ("application_id") WHERE ("application_id" IS NOT NULL);



CREATE INDEX "idx_documents_deleted_at" ON "public"."documents" USING "btree" ("deleted_at");



CREATE INDEX "idx_documents_document_type" ON "public"."documents" USING "btree" ("document_type");



CREATE INDEX "idx_documents_entity" ON "public"."documents" USING "btree" ("entity_type", "entity_id");



CREATE INDEX "idx_documents_expiry_date" ON "public"."documents" USING "btree" ("expiry_date") WHERE ("expiry_date" IS NOT NULL);



CREATE INDEX "idx_documents_id_type" ON "public"."documents" USING "btree" ("id_type") WHERE ("id_type" IS NOT NULL);



CREATE INDEX "idx_documents_uploaded_by" ON "public"."documents" USING "btree" ("uploaded_by_user_id");



CREATE INDEX "idx_email_notification_queue_status_created_at" ON "public"."email_notification_queue" USING "btree" ("status", "created_at");



CREATE INDEX "idx_financial_journal_posted" ON "public"."financial_journal" USING "btree" ("posted", "journal_type");



CREATE INDEX "idx_group_members_application_id" ON "public"."group_members" USING "btree" ("application_id");



CREATE INDEX "idx_group_members_national_id" ON "public"."group_members" USING "btree" ("national_id");



CREATE INDEX "idx_loan_application_status_history_application_id" ON "public"."loan_application_status_history" USING "btree" ("application_id");



CREATE INDEX "idx_loan_application_status_history_created_at" ON "public"."loan_application_status_history" USING "btree" ("created_at");



CREATE INDEX "idx_loan_applications_application_number" ON "public"."loan_applications" USING "btree" ("application_number");



CREATE INDEX "idx_loan_applications_client_id" ON "public"."loan_applications" USING "btree" ("client_id");



CREATE INDEX "idx_loan_applications_created_by_user_id" ON "public"."loan_applications" USING "btree" ("created_by_user_id") WHERE ("created_by_user_id" IS NOT NULL);



CREATE INDEX "idx_loan_applications_deleted_at" ON "public"."loan_applications" USING "btree" ("deleted_at");



CREATE INDEX "idx_loan_applications_disbursement_date" ON "public"."loan_applications" USING "btree" ("disbursement_date") WHERE ("disbursement_date" IS NOT NULL);



CREATE INDEX "idx_loan_applications_disbursement_method" ON "public"."loan_applications" USING "btree" ("disbursement_method") WHERE ("disbursement_method" IS NOT NULL);



CREATE INDEX "idx_loan_applications_product_id" ON "public"."loan_applications" USING "btree" ("product_id");



CREATE INDEX "idx_loan_applications_reviewed" ON "public"."loan_applications" USING "btree" ("reviewed") WHERE ("reviewed" = false);



CREATE INDEX "idx_loan_applications_status" ON "public"."loan_applications" USING "btree" ("status");



CREATE INDEX "idx_loan_applications_submitted_at" ON "public"."loan_applications" USING "btree" ("submitted_at");



CREATE INDEX "idx_loan_audit_logs_created_at" ON "public"."loan_audit_logs" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_loan_audit_logs_event_type" ON "public"."loan_audit_logs" USING "btree" ("event_type");



CREATE INDEX "idx_loan_audit_logs_loan_event_date" ON "public"."loan_audit_logs" USING "btree" ("loan_id", "event_type", "created_at" DESC);



CREATE INDEX "idx_loan_audit_logs_loan_id" ON "public"."loan_audit_logs" USING "btree" ("loan_id");



CREATE INDEX "idx_loan_extension_requests_loan_id" ON "public"."loan_extension_requests" USING "btree" ("loan_id");



CREATE INDEX "idx_loan_extension_requests_status" ON "public"."loan_extension_requests" USING "btree" ("status");



CREATE INDEX "idx_loan_notices_delivery_status" ON "public"."loan_notices" USING "btree" ("delivery_status");



CREATE INDEX "idx_loan_notices_loan_id" ON "public"."loan_notices" USING "btree" ("loan_id");



CREATE INDEX "idx_loan_notices_notice_type" ON "public"."loan_notices" USING "btree" ("loan_id", "notice_type");



CREATE INDEX "idx_loan_products_code" ON "public"."loan_products" USING "btree" ("code");



CREATE INDEX "idx_loan_products_deleted_at" ON "public"."loan_products" USING "btree" ("deleted_at");



CREATE INDEX "idx_loan_products_status" ON "public"."loan_products" USING "btree" ("status");



CREATE INDEX "idx_loan_products_type" ON "public"."loan_products" USING "btree" ("type");



CREATE INDEX "idx_loans_application_id" ON "public"."loans" USING "btree" ("application_id");



CREATE INDEX "idx_loans_client_id" ON "public"."loans" USING "btree" ("client_id");



CREATE INDEX "idx_loans_client_status" ON "public"."loans" USING "btree" ("client_id", "status");



CREATE INDEX "idx_loans_days_overdue" ON "public"."loans" USING "btree" ("days_overdue");



CREATE INDEX "idx_loans_deleted_at" ON "public"."loans" USING "btree" ("deleted_at");



CREATE INDEX "idx_loans_disbursement_date" ON "public"."loans" USING "btree" ("disbursement_date");



CREATE INDEX "idx_loans_loan_number" ON "public"."loans" USING "btree" ("loan_number");



CREATE INDEX "idx_loans_next_payment_date" ON "public"."loans" USING "btree" ("next_payment_date");



CREATE INDEX "idx_loans_product" ON "public"."loans" USING "btree" ("product_id");



CREATE INDEX "idx_loans_product_id" ON "public"."loans" USING "btree" ("product_id");



CREATE INDEX "idx_loans_status" ON "public"."loans" USING "btree" ("status");



CREATE INDEX "idx_loans_status_date" ON "public"."loans" USING "btree" ("status", "disbursement_date");



CREATE INDEX "idx_notifications_created_at" ON "public"."notifications" USING "btree" ("created_at");



CREATE INDEX "idx_notifications_is_read" ON "public"."notifications" USING "btree" ("is_read");



CREATE INDEX "idx_notifications_notification_type" ON "public"."notifications" USING "btree" ("notification_type");



CREATE INDEX "idx_notifications_user_id" ON "public"."notifications" USING "btree" ("user_id");



CREATE INDEX "idx_ops_job_events_created_at" ON "public"."ops_job_events" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_ops_job_events_job_name" ON "public"."ops_job_events" USING "btree" ("job_name", "created_at" DESC);



CREATE INDEX "idx_ops_job_events_status" ON "public"."ops_job_events" USING "btree" ("status", "created_at" DESC);



CREATE INDEX "idx_payment_intents_status" ON "public"."payment_intents" USING "btree" ("status");



CREATE INDEX "idx_payment_intents_user_id" ON "public"."payment_intents" USING "btree" ("user_id");



CREATE INDEX "idx_payment_reconciliation_provider_event" ON "public"."payment_reconciliation" USING "btree" ("provider_event_id");



CREATE INDEX "idx_penalty_accruals_accrual_date" ON "public"."penalty_accruals" USING "btree" ("accrual_date");



CREATE INDEX "idx_penalty_accruals_loan_date" ON "public"."penalty_accruals" USING "btree" ("loan_id", "accrual_date");



CREATE INDEX "idx_penalty_accruals_loan_id" ON "public"."penalty_accruals" USING "btree" ("loan_id");



CREATE INDEX "idx_repayment_due_date" ON "public"."repayment_schedules" USING "btree" ("due_date");



CREATE INDEX "idx_repayment_schedule_loan" ON "public"."repayment_schedules" USING "btree" ("loan_id");



CREATE INDEX "idx_repayment_schedules_due_date" ON "public"."repayment_schedules" USING "btree" ("due_date");



CREATE INDEX "idx_repayment_schedules_loan_id" ON "public"."repayment_schedules" USING "btree" ("loan_id");



CREATE INDEX "idx_repayment_schedules_payment_number" ON "public"."repayment_schedules" USING "btree" ("payment_number");



CREATE INDEX "idx_repayment_schedules_status" ON "public"."repayment_schedules" USING "btree" ("status");



CREATE INDEX "idx_repayments_deleted_at" ON "public"."repayments" USING "btree" ("deleted_at");



CREATE INDEX "idx_repayments_loan" ON "public"."repayments" USING "btree" ("loan_id");



CREATE INDEX "idx_repayments_loan_date" ON "public"."repayments" USING "btree" ("loan_id", "payment_date");



CREATE INDEX "idx_repayments_loan_id" ON "public"."repayments" USING "btree" ("loan_id");



CREATE INDEX "idx_repayments_payment_date" ON "public"."repayments" USING "btree" ("payment_date");



CREATE INDEX "idx_repayments_repayment_number" ON "public"."repayments" USING "btree" ("repayment_number");



CREATE INDEX "idx_repayments_schedule_id" ON "public"."repayments" USING "btree" ("schedule_id");



CREATE INDEX "idx_repayments_status" ON "public"."repayments" USING "btree" ("status");



CREATE INDEX "idx_reports_code_generated_at" ON "public"."reports" USING "btree" ("report_code", "generated_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_reports_generated_at_desc" ON "public"."reports" USING "btree" ("generated_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_review_assignments_application_status" ON "public"."review_assignments" USING "btree" ("application_id", "status", "assigned_at" DESC);



CREATE INDEX "idx_review_assignments_reviewer_status" ON "public"."review_assignments" USING "btree" ("reviewer_user_id", "status", "assigned_at" DESC);



CREATE INDEX "idx_schedules_due_date_status" ON "public"."repayment_schedules" USING "btree" ("due_date", "status");



CREATE INDEX "idx_schedules_loan_status" ON "public"."repayment_schedules" USING "btree" ("loan_id", "status");



CREATE INDEX "idx_simulation_job_runs_job_name" ON "public"."simulation_job_runs" USING "btree" ("job_name");



CREATE INDEX "idx_simulation_job_runs_sim_date" ON "public"."simulation_job_runs" USING "btree" ("sim_date");



CREATE UNIQUE INDEX "idx_user_mfa_recovery_codes_active_unique" ON "public"."user_mfa_recovery_codes" USING "btree" ("user_id", "code_hash") WHERE (("used_at" IS NULL) AND ("replaced_at" IS NULL));



CREATE INDEX "idx_user_mfa_recovery_codes_user_active" ON "public"."user_mfa_recovery_codes" USING "btree" ("user_id") WHERE (("used_at" IS NULL) AND ("replaced_at" IS NULL));



CREATE INDEX "idx_user_roles_role_id" ON "public"."user_roles" USING "btree" ("role_id");



CREATE INDEX "idx_users_deleted_at" ON "public"."users" USING "btree" ("deleted_at");



CREATE INDEX "idx_users_email" ON "public"."users" USING "btree" ("email");



CREATE INDEX "idx_users_role" ON "public"."users" USING "btree" ("role");



CREATE INDEX "idx_users_status" ON "public"."users" USING "btree" ("status");



CREATE INDEX "idx_witnesses_application_id" ON "public"."witnesses" USING "btree" ("application_id");



CREATE INDEX "ix_document_signatures_signed_at_desc" ON "public"."document_signatures" USING "btree" ("signed_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE UNIQUE INDEX "uq_review_assignments_application_active" ON "public"."review_assignments" USING "btree" ("application_id") WHERE ("status" = 'active'::"text");



CREATE UNIQUE INDEX "ux_document_signatures_document_active" ON "public"."document_signatures" USING "btree" ("document_id") WHERE ("deleted_at" IS NULL);



CREATE UNIQUE INDEX "ux_loans_application_id_active" ON "public"."loans" USING "btree" ("application_id") WHERE ("deleted_at" IS NULL);



CREATE OR REPLACE TRIGGER "payment_intents_updated_at" BEFORE UPDATE ON "public"."payment_intents" FOR EACH ROW EXECUTE FUNCTION "public"."payment_intents_set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_audit_client_communications" AFTER INSERT OR DELETE OR UPDATE ON "public"."client_communications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_clients" AFTER INSERT OR DELETE OR UPDATE ON "public"."clients" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_documents" AFTER INSERT OR DELETE OR UPDATE ON "public"."documents" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_financial_journal" AFTER INSERT OR DELETE OR UPDATE ON "public"."financial_journal" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_financial_journal_entries" AFTER INSERT OR DELETE OR UPDATE ON "public"."financial_journal_entries" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_group_members" AFTER INSERT OR DELETE OR UPDATE ON "public"."group_members" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_loan_applications" AFTER INSERT OR DELETE OR UPDATE ON "public"."loan_applications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_loan_extension_requests" AFTER INSERT OR DELETE OR UPDATE ON "public"."loan_extension_requests" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_loan_products" AFTER INSERT OR DELETE OR UPDATE ON "public"."loan_products" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_loans" AFTER INSERT OR DELETE OR UPDATE ON "public"."loans" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_notifications" AFTER INSERT OR DELETE OR UPDATE ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_payment_reconciliation" AFTER INSERT OR DELETE OR UPDATE ON "public"."payment_reconciliation" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_repayment_schedules" AFTER INSERT OR DELETE OR UPDATE ON "public"."repayment_schedules" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_repayments" AFTER INSERT OR DELETE OR UPDATE ON "public"."repayments" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_audit_users" AFTER INSERT OR DELETE OR UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."fn_audit_logs"();



CREATE OR REPLACE TRIGGER "trg_auto_populate_document_application_id" BEFORE INSERT ON "public"."documents" FOR EACH ROW EXECUTE FUNCTION "public"."auto_populate_document_application_id"();



CREATE OR REPLACE TRIGGER "trg_document_signatures_set_updated_at" BEFORE UPDATE ON "public"."document_signatures" FOR EACH ROW EXECUTE FUNCTION "public"."set_document_signatures_updated_at"();



CREATE OR REPLACE TRIGGER "trg_document_upload_links_set_updated_at" BEFORE UPDATE ON "public"."document_upload_links" FOR EACH ROW EXECUTE FUNCTION "public"."set_document_upload_links_updated_at"();



CREATE OR REPLACE TRIGGER "trg_enforce_application_approval_actor" BEFORE UPDATE ON "public"."loan_applications" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_application_approval_actor"();



CREATE OR REPLACE TRIGGER "trg_enforce_application_creator_for_submit_and_assignment" BEFORE UPDATE ON "public"."loan_applications" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_application_creator_for_submit_and_assignment"();



CREATE OR REPLACE TRIGGER "trg_enforce_application_document_uploader_is_creator" BEFORE INSERT ON "public"."documents" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_application_document_uploader_is_creator"();



CREATE OR REPLACE TRIGGER "trg_populate_validate_repayment_loan" BEFORE INSERT OR UPDATE ON "public"."repayments" FOR EACH ROW EXECUTE FUNCTION "public"."fn_populate_validate_repayment_loan"();



CREATE OR REPLACE TRIGGER "trg_prevent_application_deletion_with_documents" BEFORE DELETE ON "public"."loan_applications" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_application_deletion_with_documents"();



CREATE OR REPLACE TRIGGER "trg_queue_admin_approval_email_on_review" AFTER UPDATE ON "public"."loan_applications" FOR EACH ROW EXECUTE FUNCTION "public"."queue_admin_approval_email_on_review"();



CREATE OR REPLACE TRIGGER "trg_repayments_sync_collection" AFTER INSERT OR UPDATE OF "status", "payment_date", "amount", "received_amount", "principal_amount", "interest_amount", "penalty_amount", "payment_state", "deleted_at" ON "public"."repayments" FOR EACH ROW EXECUTE FUNCTION "public"."trg_repayments_sync_collection"();



CREATE OR REPLACE TRIGGER "trg_review_assignments_set_updated_at" BEFORE UPDATE ON "public"."review_assignments" FOR EACH ROW EXECUTE FUNCTION "public"."set_review_assignments_updated_at"();



CREATE OR REPLACE TRIGGER "trg_settle_civil_residual_on_loan_update" AFTER UPDATE OF "payments_remaining", "total_outstanding", "outstanding_principal", "outstanding_interest", "accrued_penalties", "status" ON "public"."loans" FOR EACH ROW EXECUTE FUNCTION "public"."on_loan_update_settle_civil_residual"();



CREATE OR REPLACE TRIGGER "trg_sync_loan_on_repayment_confirmed" AFTER INSERT OR UPDATE OF "status" ON "public"."repayments" FOR EACH ROW EXECUTE FUNCTION "public"."on_repayment_confirmed_sync_loan"();



CREATE OR REPLACE TRIGGER "trg_user_preferences_set_updated_at" BEFORE UPDATE ON "public"."user_preferences" FOR EACH ROW EXECUTE FUNCTION "public"."set_user_preferences_updated_at"();



CREATE OR REPLACE TRIGGER "trg_validate_repayment_schedule_match" BEFORE INSERT OR UPDATE ON "public"."repayments" FOR EACH ROW EXECUTE FUNCTION "public"."fn_validate_repayment_schedule_match"();



CREATE OR REPLACE TRIGGER "trigger_create_loan_on_approval" AFTER UPDATE OF "status" ON "public"."loan_applications" FOR EACH ROW WHEN (((("new"."status")::"text" = 'approved'::"text") AND (("old"."status" IS NULL) OR (("old"."status")::"text" <> 'approved'::"text")))) EXECUTE FUNCTION "public"."create_loan_from_approved_application"();



CREATE OR REPLACE TRIGGER "update_clients_updated_at" BEFORE UPDATE ON "public"."clients" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_collaterals_updated_at" BEFORE UPDATE ON "public"."collaterals" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_loan_applications_updated_at" BEFORE UPDATE ON "public"."loan_applications" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_loan_extension_requests_updated_at" BEFORE UPDATE ON "public"."loan_extension_requests" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_loan_notices_updated_at" BEFORE UPDATE ON "public"."loan_notices" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_loan_products_updated_at" BEFORE UPDATE ON "public"."loan_products" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_loans_updated_at" BEFORE UPDATE ON "public"."loans" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_repayment_schedules_updated_at" BEFORE UPDATE ON "public"."repayment_schedules" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_repayments_updated_at" BEFORE UPDATE ON "public"."repayments" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_users_updated_at" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_witnesses_updated_at" BEFORE UPDATE ON "public"."witnesses" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



ALTER TABLE ONLY "public"."amortization_statement_access_logs"
    ADD CONSTRAINT "amortization_statement_access_logs_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "public"."amortization_statement_links"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."amortization_statement_links"
    ADD CONSTRAINT "amortization_statement_links_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."amortization_statement_links"
    ADD CONSTRAINT "amortization_statement_links_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."amortization_statement_links"
    ADD CONSTRAINT "amortization_statement_links_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."amortization_statement_links"
    ADD CONSTRAINT "amortization_statement_links_revoked_by_user_id_fkey" FOREIGN KEY ("revoked_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."client_communications"
    ADD CONSTRAINT "client_communications_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."client_communications"
    ADD CONSTRAINT "client_communications_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."client_communications"
    ADD CONSTRAINT "client_communications_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."clients"
    ADD CONSTRAINT "clients_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."collaterals"
    ADD CONSTRAINT "collaterals_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."collection_case_actions"
    ADD CONSTRAINT "collection_case_actions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."collection_case_actions"
    ADD CONSTRAINT "collection_case_actions_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."collection_case_states"
    ADD CONSTRAINT "collection_case_states_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."collection_case_states"
    ADD CONSTRAINT "collection_case_states_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."collections"
    ADD CONSTRAINT "collections_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."collections"
    ADD CONSTRAINT "collections_confirmed_by_user_id_fkey" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."collections"
    ADD CONSTRAINT "collections_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."collections"
    ADD CONSTRAINT "collections_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."collections"
    ADD CONSTRAINT "collections_repayment_id_fkey" FOREIGN KEY ("repayment_id") REFERENCES "public"."repayments"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."document_signatures"
    ADD CONSTRAINT "document_signatures_captured_by_user_id_fkey" FOREIGN KEY ("captured_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."document_signatures"
    ADD CONSTRAINT "document_signatures_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."document_upload_links"
    ADD CONSTRAINT "document_upload_links_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE RESTRICT;



COMMENT ON CONSTRAINT "documents_application_id_fkey" ON "public"."documents" IS 'Ensures documents reference valid loan_applications and prevents orphaned documents';



ALTER TABLE ONLY "public"."documents"
    ADD CONSTRAINT "documents_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."financial_journal_entries"
    ADD CONSTRAINT "financial_journal_entries_journal_fkey" FOREIGN KEY ("journal_id") REFERENCES "public"."financial_journal"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "fk_issued_by_user" FOREIGN KEY ("issued_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "fk_received_by_user" FOREIGN KEY ("received_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."group_members"
    ADD CONSTRAINT "group_members_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."loan_application_status_history"
    ADD CONSTRAINT "loan_application_status_history_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."loan_application_status_history"
    ADD CONSTRAINT "loan_application_status_history_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."loan_products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_rejected_by_user_id_fkey" FOREIGN KEY ("rejected_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_applications"
    ADD CONSTRAINT "loan_applications_submitted_by_user_id_fkey" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_audit_logs"
    ADD CONSTRAINT "loan_audit_logs_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_audit_logs"
    ADD CONSTRAINT "loan_audit_logs_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."loan_extension_requests"
    ADD CONSTRAINT "loan_extension_requests_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_extension_requests"
    ADD CONSTRAINT "loan_extension_requests_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."loan_extension_requests"
    ADD CONSTRAINT "loan_extension_requests_rejected_by_user_id_fkey" FOREIGN KEY ("rejected_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_notices"
    ADD CONSTRAINT "loan_notices_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loan_notices"
    ADD CONSTRAINT "loan_notices_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."loans"
    ADD CONSTRAINT "loans_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."loans"
    ADD CONSTRAINT "loans_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loans"
    ADD CONSTRAINT "loans_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."loans"
    ADD CONSTRAINT "loans_disbursed_by_user_id_fkey" FOREIGN KEY ("disbursed_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."loans"
    ADD CONSTRAINT "loans_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."loan_products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."penalty_accruals"
    ADD CONSTRAINT "penalty_accruals_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."repayment_schedules"
    ADD CONSTRAINT "repayment_schedules_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."repayments"
    ADD CONSTRAINT "repayments_confirmed_by_user_id_fkey" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."repayments"
    ADD CONSTRAINT "repayments_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "public"."loans"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."repayments"
    ADD CONSTRAINT "repayments_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."repayments"
    ADD CONSTRAINT "repayments_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "public"."repayment_schedules"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_generated_by_user_id_fkey" FOREIGN KEY ("generated_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."review_assignments"
    ADD CONSTRAINT "review_assignments_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."review_assignments"
    ADD CONSTRAINT "review_assignments_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."review_assignments"
    ADD CONSTRAINT "review_assignments_reviewer_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "public"."permissions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_mfa_recovery_codes"
    ADD CONSTRAINT "user_mfa_recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_preferences"
    ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_auth_user_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") NOT VALID;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id");



ALTER TABLE ONLY "public"."witnesses"
    ADD CONSTRAINT "witnesses_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "public"."loan_applications"("id") ON DELETE CASCADE;



CREATE POLICY "Admin and credit officers can update financial journals" ON "public"."financial_journal" FOR UPDATE USING ((("auth"."role"() = 'authenticated'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."id" = "auth"."uid"()) AND (("users"."role")::"text" = ANY ((ARRAY['admin'::character varying, 'credit_officer'::character varying])::"text"[])) AND ("users"."deleted_at" IS NULL)))))) WITH CHECK ((("auth"."role"() = 'authenticated'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."id" = "auth"."uid"()) AND (("users"."role")::"text" = ANY ((ARRAY['admin'::character varying, 'credit_officer'::character varying])::"text"[])) AND ("users"."deleted_at" IS NULL))))));



CREATE POLICY "Admins can insert users" ON "public"."users" FOR INSERT WITH CHECK ("public"."is_admin_user"());



CREATE POLICY "Admins can manage role permissions" ON "public"."role_permissions" USING ("public"."is_admin_user"()) WITH CHECK ("public"."is_admin_user"());



CREATE POLICY "Admins can manage roles" ON "public"."roles" USING ("public"."is_admin_user"()) WITH CHECK ("public"."is_admin_user"());



CREATE POLICY "Admins can update users" ON "public"."users" FOR UPDATE USING ("public"."is_admin_user"()) WITH CHECK ("public"."is_admin_user"());



CREATE POLICY "Admins can view all users" ON "public"."users" FOR SELECT USING ((("auth"."uid"() = "id") OR "public"."is_admin_user"()));



CREATE POLICY "All authenticated users can create financial journals" ON "public"."financial_journal" FOR INSERT WITH CHECK (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "All authenticated users can create journal entries" ON "public"."financial_journal_entries" FOR INSERT WITH CHECK ((("auth"."role"() = 'authenticated'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."financial_journal"
  WHERE ("financial_journal"."id" = "financial_journal_entries"."journal_id")))));



CREATE POLICY "All authenticated users can view financial journals" ON "public"."financial_journal" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "All authenticated users can view journal entries" ON "public"."financial_journal_entries" FOR SELECT USING ((("auth"."role"() = 'authenticated'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."financial_journal"
  WHERE ("financial_journal"."id" = "financial_journal_entries"."journal_id")))));



CREATE POLICY "Authenticated users can create clients" ON "public"."clients" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "Authenticated users can delete clients" ON "public"."clients" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "Authenticated users can read all clients" ON "public"."clients" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Authenticated users can read permissions" ON "public"."permissions" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "Authenticated users can read role permissions" ON "public"."role_permissions" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "Authenticated users can read roles" ON "public"."roles" FOR SELECT USING ((("auth"."role"() = 'authenticated'::"text") AND ("deleted_at" IS NULL)));



CREATE POLICY "Authenticated users can update clients" ON "public"."clients" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "Users can manage own recovery codes" ON "public"."user_mfa_recovery_codes" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can read own profile" ON "public"."users" FOR SELECT USING (("auth"."uid"() = "id"));



CREATE POLICY "Users can update own name" ON "public"."users" FOR UPDATE USING (("auth"."uid"() = "id")) WITH CHECK (("auth"."uid"() = "id"));



ALTER TABLE "public"."amortization_statement_access_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "amortization_statement_access_logs_admin_select" ON "public"."amortization_statement_access_logs" FOR SELECT TO "authenticated" USING ("public"."is_admin_user"());



CREATE POLICY "amortization_statement_access_logs_authenticated_insert" ON "public"."amortization_statement_access_logs" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "amortization_statement_access_logs_authenticated_select" ON "public"."amortization_statement_access_logs" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."amortization_statement_links" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "amortization_statement_links_authenticated_insert" ON "public"."amortization_statement_links" FOR INSERT TO "authenticated" WITH CHECK (("created_by_user_id" = "auth"."uid"()));



CREATE POLICY "amortization_statement_links_authenticated_select" ON "public"."amortization_statement_links" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "amortization_statement_links_authenticated_update" ON "public"."amortization_statement_links" FOR UPDATE TO "authenticated" USING (true) WITH CHECK (true);



CREATE POLICY "amortization_statement_links_owner_insert" ON "public"."amortization_statement_links" FOR INSERT TO "authenticated" WITH CHECK (("created_by_user_id" = "auth"."uid"()));



CREATE POLICY "amortization_statement_links_owner_or_admin_select" ON "public"."amortization_statement_links" FOR SELECT TO "authenticated" USING ((("created_by_user_id" = "auth"."uid"()) OR "public"."is_admin_user"()));



CREATE POLICY "amortization_statement_links_owner_or_admin_update" ON "public"."amortization_statement_links" FOR UPDATE TO "authenticated" USING ((("created_by_user_id" = "auth"."uid"()) OR "public"."is_admin_user"())) WITH CHECK ((("created_by_user_id" = "auth"."uid"()) OR "public"."is_admin_user"()));



ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_logs_admin_select" ON "public"."audit_logs" FOR SELECT TO "authenticated" USING ("public"."is_admin_user"());



ALTER TABLE "public"."client_communications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "client_communications_authenticated_select" ON "public"."client_communications" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "client_communications_staff_write" ON "public"."client_communications" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."clients" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "clients_authenticated_select" ON "public"."clients" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND ("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ((NOT "public"."is_credit_officer_only_user"()) OR ("created_by_user_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM ("public"."loan_applications" "la"
     JOIN "public"."loan_products" "lp" ON (("lp"."id" = "la"."product_id")))
  WHERE (("la"."client_id" = "clients"."id") AND ("la"."deleted_at" IS NULL) AND "public"."can_credit_officer_access_product"(("lp"."type")::"text")))) OR (EXISTS ( SELECT 1
   FROM ("public"."loans" "l"
     JOIN "public"."loan_products" "lp" ON (("lp"."id" = "l"."product_id")))
  WHERE (("l"."client_id" = "clients"."id") AND ("l"."deleted_at" IS NULL) AND "public"."can_credit_officer_access_product"(("lp"."type")::"text")))) OR (EXISTS ( SELECT 1
   FROM (("public"."group_members" "gm"
     JOIN "public"."loan_applications" "la" ON (("la"."id" = "gm"."application_id")))
     JOIN "public"."loan_products" "lp" ON (("lp"."id" = "la"."product_id")))
  WHERE (("la"."deleted_at" IS NULL) AND "public"."can_credit_officer_access_product"(("lp"."type")::"text") AND ("upper"("regexp_replace"((COALESCE("gm"."national_id", ''::character varying))::"text", '\s+'::"text", ''::"text", 'g'::"text")) = "upper"("regexp_replace"((COALESCE("clients"."id_number", ''::character varying))::"text", '\s+'::"text", ''::"text", 'g'::"text")))))))))));



CREATE POLICY "clients_staff_insert" ON "public"."clients" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



CREATE POLICY "clients_staff_update" ON "public"."clients" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND ("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ("created_by_user_id" = "auth"."uid"()))))) WITH CHECK (("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ("created_by_user_id" = "auth"."uid"()))));



ALTER TABLE "public"."collaterals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "collaterals_authenticated_select" ON "public"."collaterals" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "collaterals_staff_write" ON "public"."collaterals" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."collection_case_actions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "collection_case_actions_authenticated_select" ON "public"."collection_case_actions" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "collection_case_actions_staff_write" ON "public"."collection_case_actions" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."collection_case_states" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "collection_case_states_authenticated_select" ON "public"."collection_case_states" FOR SELECT TO "authenticated" USING (("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ((NOT "public"."is_credit_officer_only_user"()) OR (EXISTS ( SELECT 1
   FROM ("public"."loans" "l"
     JOIN "public"."loan_products" "lp" ON (("lp"."id" = "l"."product_id")))
  WHERE (("l"."id" = "collection_case_states"."loan_id") AND ("l"."deleted_at" IS NULL) AND "public"."can_credit_officer_access_product"(("lp"."type")::"text"))))))));



CREATE POLICY "collection_case_states_staff_write" ON "public"."collection_case_states" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."collections" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "collections_authenticated_select" ON "public"."collections" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND ("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ((NOT "public"."is_credit_officer_only_user"()) OR (EXISTS ( SELECT 1
   FROM ("public"."loans" "l"
     JOIN "public"."loan_products" "lp" ON (("lp"."id" = "l"."product_id")))
  WHERE (("l"."id" = "collections"."loan_id") AND ("l"."deleted_at" IS NULL) AND "public"."can_credit_officer_access_product"(("lp"."type")::"text")))))))));



CREATE POLICY "collections_staff_write" ON "public"."collections" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."document_signatures" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "document_signatures_authenticated_select" ON "public"."document_signatures" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND (EXISTS ( SELECT 1
   FROM "public"."documents" "d"
  WHERE (("d"."id" = "document_signatures"."document_id") AND ("d"."deleted_at" IS NULL))))));



CREATE POLICY "document_signatures_staff_delete" ON "public"."document_signatures" FOR DELETE TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



CREATE POLICY "document_signatures_staff_update" ON "public"."document_signatures" FOR UPDATE TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK ((("public"."is_admin_user"() OR "public"."is_credit_officer_user"()) AND (EXISTS ( SELECT 1
   FROM "public"."documents" "d"
  WHERE (("d"."id" = "document_signatures"."document_id") AND ("d"."deleted_at" IS NULL))))));



CREATE POLICY "document_signatures_staff_write" ON "public"."document_signatures" FOR INSERT TO "authenticated" WITH CHECK ((("public"."is_admin_user"() OR "public"."is_credit_officer_user"()) AND (EXISTS ( SELECT 1
   FROM "public"."documents" "d"
  WHERE (("d"."id" = "document_signatures"."document_id") AND ("d"."deleted_at" IS NULL))))));



ALTER TABLE "public"."document_upload_links" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "document_upload_links_creator_select" ON "public"."document_upload_links" FOR SELECT TO "authenticated" USING (("created_by_user_id" = "auth"."uid"()));



CREATE POLICY "document_upload_links_creator_update" ON "public"."document_upload_links" FOR UPDATE TO "authenticated" USING (("created_by_user_id" = "auth"."uid"())) WITH CHECK (("created_by_user_id" = "auth"."uid"()));



CREATE POLICY "document_upload_links_staff_insert" ON "public"."document_upload_links" FOR INSERT TO "authenticated" WITH CHECK (("created_by_user_id" = "auth"."uid"()));



ALTER TABLE "public"."documents" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "documents_authenticated_select" ON "public"."documents" FOR SELECT TO "authenticated" USING (("deleted_at" IS NULL));



CREATE POLICY "documents_staff_write" ON "public"."documents" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."financial_journal" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."financial_journal_entries" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."group_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "group_members_authenticated_select" ON "public"."group_members" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "group_members_staff_write" ON "public"."group_members" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."loan_application_status_history" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loan_application_status_history_authenticated_select" ON "public"."loan_application_status_history" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "loan_application_status_history_staff_insert" ON "public"."loan_application_status_history" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."loan_applications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loan_applications_staff_delete" ON "public"."loan_applications" FOR DELETE TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



CREATE POLICY "loan_applications_staff_insert" ON "public"."loan_applications" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



CREATE POLICY "loan_applications_staff_select" ON "public"."loan_applications" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND ((COALESCE("public"."current_user_role"(), ''::"text") = ANY (ARRAY['admin'::"text", 'super_admin'::"text", 'head_of_credit'::"text", 'recovery'::"text"])) OR ((COALESCE("public"."current_user_role"(), ''::"text") = 'credit_officer'::"text") AND ((NOT "public"."is_credit_officer_only_user"()) OR (EXISTS ( SELECT 1
   FROM "public"."loan_products" "lp"
  WHERE (("lp"."id" = "loan_applications"."product_id") AND "public"."can_credit_officer_access_product"(("lp"."type")::"text")))))))));



CREATE POLICY "loan_applications_staff_update" ON "public"."loan_applications" FOR UPDATE TO "authenticated" USING ((("deleted_at" IS NULL) AND ("public"."is_admin_user"() OR "public"."is_credit_officer_user"()))) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."loan_audit_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loan_audit_logs_authenticated_select" ON "public"."loan_audit_logs" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "loan_audit_logs_staff_insert" ON "public"."loan_audit_logs" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."loan_extension_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loan_extension_requests_authenticated_insert" ON "public"."loan_extension_requests" FOR INSERT TO "authenticated" WITH CHECK (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "loan_extension_requests_authenticated_select" ON "public"."loan_extension_requests" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "loan_extension_requests_staff_update" ON "public"."loan_extension_requests" FOR UPDATE TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."loan_notices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loan_notices_authenticated_select" ON "public"."loan_notices" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "loan_notices_staff_write" ON "public"."loan_notices" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."loan_products" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loan_products_admin_write" ON "public"."loan_products" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_head_of_credit_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_head_of_credit_user"()));



CREATE POLICY "loan_products_authenticated_select" ON "public"."loan_products" FOR SELECT TO "authenticated" USING (("deleted_at" IS NULL));



ALTER TABLE "public"."loans" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "loans_authenticated_select" ON "public"."loans" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND ("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ((NOT "public"."is_credit_officer_only_user"()) OR (EXISTS ( SELECT 1
   FROM "public"."loan_products" "lp"
  WHERE (("lp"."id" = "loans"."product_id") AND "public"."can_credit_officer_access_product"(("lp"."type")::"text")))))))));



CREATE POLICY "loans_staff_write" ON "public"."loans" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "notifications_owner_select" ON "public"."notifications" FOR SELECT TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR "public"."is_admin_user"()));



CREATE POLICY "notifications_owner_update" ON "public"."notifications" FOR UPDATE TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR "public"."is_admin_user"())) WITH CHECK ((("user_id" = "auth"."uid"()) OR "public"."is_admin_user"()));



CREATE POLICY "notifications_staff_insert" ON "public"."notifications" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."ops_job_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "ops_job_events_admin_select" ON "public"."ops_job_events" FOR SELECT TO "authenticated" USING ("public"."is_admin_user"());



ALTER TABLE "public"."payment_intents" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payment_reconciliation" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "payment_reconciliation_admin_select" ON "public"."payment_reconciliation" FOR SELECT TO "authenticated" USING ("public"."is_admin_user"());



CREATE POLICY "payment_reconciliation_admin_write" ON "public"."payment_reconciliation" TO "authenticated" USING ("public"."is_admin_user"()) WITH CHECK ("public"."is_admin_user"());



ALTER TABLE "public"."penalty_accruals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "penalty_accruals_authenticated_select" ON "public"."penalty_accruals" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "penalty_accruals_staff_insert" ON "public"."penalty_accruals" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."permissions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."repayment_schedules" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "repayment_schedules_authenticated_select" ON "public"."repayment_schedules" FOR SELECT TO "authenticated" USING (("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ((NOT "public"."is_credit_officer_only_user"()) OR (EXISTS ( SELECT 1
   FROM ("public"."loans" "l"
     JOIN "public"."loan_products" "lp" ON (("lp"."id" = "l"."product_id")))
  WHERE (("l"."id" = "repayment_schedules"."loan_id") AND ("l"."deleted_at" IS NULL) AND "public"."can_credit_officer_access_product"(("lp"."type")::"text"))))))));



CREATE POLICY "repayment_schedules_staff_write" ON "public"."repayment_schedules" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."repayments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "repayments_authenticated_select" ON "public"."repayments" FOR SELECT TO "authenticated" USING ((("deleted_at" IS NULL) AND ("public"."is_admin_user"() OR ("public"."is_credit_officer_user"() AND ((NOT "public"."is_credit_officer_only_user"()) OR (EXISTS ( SELECT 1
   FROM ("public"."loans" "l"
     JOIN "public"."loan_products" "lp" ON (("lp"."id" = "l"."product_id")))
  WHERE (("l"."id" = "repayments"."loan_id") AND ("l"."deleted_at" IS NULL) AND "public"."can_credit_officer_access_product"(("lp"."type")::"text")))))))));



CREATE POLICY "repayments_staff_write" ON "public"."repayments" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."reports" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "reports_authenticated_select" ON "public"."reports" FOR SELECT TO "authenticated" USING (("deleted_at" IS NULL));



CREATE POLICY "reports_staff_insert" ON "public"."reports" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



CREATE POLICY "reports_staff_update" ON "public"."reports" FOR UPDATE TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."review_assignments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "review_assignments_authenticated_select" ON "public"."review_assignments" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "review_assignments_staff_write" ON "public"."review_assignments" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



ALTER TABLE "public"."role_permissions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."roles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."simulation_job_runs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "simulation_job_runs_admin_select" ON "public"."simulation_job_runs" FOR SELECT TO "authenticated" USING ("public"."is_admin_user"());



CREATE POLICY "simulation_job_runs_admin_write" ON "public"."simulation_job_runs" TO "authenticated" USING ("public"."is_admin_user"()) WITH CHECK ("public"."is_admin_user"());



ALTER TABLE "public"."simulation_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "simulation_settings_admin_write" ON "public"."simulation_settings" TO "authenticated" USING ("public"."is_admin_user"()) WITH CHECK ("public"."is_admin_user"());



CREATE POLICY "simulation_settings_select_admin_or_public" ON "public"."simulation_settings" FOR SELECT TO "authenticated" USING (("public"."is_admin_user"() OR ("is_public" = true)));



ALTER TABLE "public"."user_mfa_recovery_codes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_preferences" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_preferences_owner_insert" ON "public"."user_preferences" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "user_preferences_owner_select" ON "public"."user_preferences" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "user_preferences_owner_update" ON "public"."user_preferences" FOR UPDATE TO "authenticated" USING (("user_id" = "auth"."uid"())) WITH CHECK (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."user_roles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_roles_admin_write" ON "public"."user_roles" TO "authenticated" USING ("public"."is_admin_user"()) WITH CHECK ("public"."is_admin_user"());



CREATE POLICY "user_roles_authenticated_select" ON "public"."user_roles" FOR SELECT TO "authenticated" USING (true);



ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "users_credit_officers_can_view_active_credit_officers" ON "public"."users" FOR SELECT TO "authenticated" USING (("public"."is_credit_officer_user"() AND ("public"."user_app_role"("id") = ANY (ARRAY['credit_officer'::"text", 'head_of_credit'::"text"])) AND (("status")::"text" = 'active'::"text") AND ("deleted_at" IS NULL)));



ALTER TABLE "public"."witnesses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "witnesses_authenticated_select" ON "public"."witnesses" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "witnesses_staff_write" ON "public"."witnesses" TO "authenticated" USING (("public"."is_admin_user"() OR "public"."is_credit_officer_user"())) WITH CHECK (("public"."is_admin_user"() OR "public"."is_credit_officer_user"()));



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_business_date"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_business_date"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_business_date"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_business_date"() TO "service_role";



GRANT ALL ON FUNCTION "public"."accrue_reducing_balance_penalties_monthly"("p_business_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."accrue_reducing_balance_penalties_monthly"("p_business_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."accrue_reducing_balance_penalties_monthly"("p_business_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."advance_business_days"("p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."advance_business_days"("p_days" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."advance_business_days"("p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."advance_business_days"("p_days" integer) TO "service_role";



GRANT ALL ON TABLE "public"."loan_applications" TO "anon";
GRANT ALL ON TABLE "public"."loan_applications" TO "authenticated";
GRANT ALL ON TABLE "public"."loan_applications" TO "service_role";



REVOKE ALL ON FUNCTION "public"."approve_application"("p_application_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."approve_application"("p_application_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."approve_application"("p_application_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."approve_application"("p_application_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."auth_user_credit_officer_loan_type_fallback"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."auth_user_credit_officer_loan_type_fallback"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."auth_user_credit_officer_loan_type_fallback"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."auth_user_credit_officer_loan_type_fallback"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."auth_user_role_fallback"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."auth_user_role_fallback"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."auth_user_role_fallback"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."auth_user_role_fallback"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."auth_user_status_fallback"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."auth_user_status_fallback"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."auth_user_status_fallback"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."auth_user_status_fallback"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."auto_populate_document_application_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."auto_populate_document_application_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."auto_populate_document_application_id"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."calculate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_interest_method" character varying, "p_repayment_start_delay" integer, "p_start_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."calculate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_interest_method" character varying, "p_repayment_start_delay" integer, "p_start_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_interest_method" character varying, "p_repayment_start_delay" integer, "p_start_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_interest_method" character varying, "p_repayment_start_delay" integer, "p_start_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_credit_officer_access_product"("p_type" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_credit_officer_access_product"("p_type" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."can_credit_officer_access_product"("p_type" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_credit_officer_access_product"("p_type" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."clear_mfa_recovery_codes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."clear_mfa_recovery_codes"() TO "anon";
GRANT ALL ON FUNCTION "public"."clear_mfa_recovery_codes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."clear_mfa_recovery_codes"() TO "service_role";



GRANT ALL ON TABLE "public"."repayments" TO "anon";
GRANT ALL ON TABLE "public"."repayments" TO "authenticated";
GRANT ALL ON TABLE "public"."repayments" TO "service_role";



REVOKE ALL ON FUNCTION "public"."confirm_repayment"("p_repayment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."confirm_repayment"("p_repayment_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."confirm_repayment"("p_repayment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."confirm_repayment"("p_repayment_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."consume_mfa_recovery_code"("p_code_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."consume_mfa_recovery_code"("p_code_hash" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."consume_mfa_recovery_code"("p_code_hash" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."consume_mfa_recovery_code"("p_code_hash" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_loan_from_approved_application"() TO "anon";
GRANT ALL ON FUNCTION "public"."create_loan_from_approved_application"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_loan_from_approved_application"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_repayment_schedule"("p_loan_id" "uuid", "p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_first_due_date" "date", "p_interest_method" "text", "p_repayment_start_delay_days" integer, "p_payment_number_offset" integer, "p_replace_unpaid" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_repayment_schedule"("p_loan_id" "uuid", "p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_first_due_date" "date", "p_interest_method" "text", "p_repayment_start_delay_days" integer, "p_payment_number_offset" integer, "p_replace_unpaid" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."create_repayment_schedule"("p_loan_id" "uuid", "p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_first_due_date" "date", "p_interest_method" "text", "p_repayment_start_delay_days" integer, "p_payment_number_offset" integer, "p_replace_unpaid" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_repayment_schedule"("p_loan_id" "uuid", "p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_first_due_date" "date", "p_interest_method" "text", "p_repayment_start_delay_days" integer, "p_payment_number_offset" integer, "p_replace_unpaid" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."current_user_credit_officer_loan_type"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."current_user_credit_officer_loan_type"() TO "anon";
GRANT ALL ON FUNCTION "public"."current_user_credit_officer_loan_type"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."current_user_credit_officer_loan_type"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."current_user_role"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."current_user_role"() TO "anon";
GRANT ALL ON FUNCTION "public"."current_user_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."current_user_role"() TO "service_role";



GRANT ALL ON TABLE "public"."penalty_accruals" TO "anon";
GRANT ALL ON TABLE "public"."penalty_accruals" TO "authenticated";
GRANT ALL ON TABLE "public"."penalty_accruals" TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_penalty_accrual"("p_penalty_accrual_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_penalty_accrual"("p_penalty_accrual_id" "uuid", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_penalty_accrual"("p_penalty_accrual_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_penalty_accrual"("p_penalty_accrual_id" "uuid", "p_reason" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."dispatch_pending_emails"("api_key" "text", "from_email" "text", "limit_count" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."dispatch_pending_emails"("api_key" "text", "from_email" "text", "limit_count" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."dispatch_pending_emails"("api_key" "text", "from_email" "text", "limit_count" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_application_approval_actor"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_application_approval_actor"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_application_approval_actor"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_application_creator_for_submit_and_assignment"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_application_creator_for_submit_and_assignment"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_application_creator_for_submit_and_assignment"() TO "service_role";



GRANT ALL ON FUNCTION "public"."enforce_application_document_uploader_is_creator"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_application_document_uploader_is_creator"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_application_document_uploader_is_creator"() TO "service_role";



GRANT ALL ON FUNCTION "public"."evaluate_loans_daily"() TO "anon";
GRANT ALL ON FUNCTION "public"."evaluate_loans_daily"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."evaluate_loans_daily"() TO "service_role";



GRANT ALL ON FUNCTION "public"."evaluate_loans_daily_base"() TO "anon";
GRANT ALL ON FUNCTION "public"."evaluate_loans_daily_base"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."evaluate_loans_daily_base"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."finalize_payment_intent"("p_tx_ref" "text", "p_verification" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."finalize_payment_intent"("p_tx_ref" "text", "p_verification" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."finalize_payment_intent"("p_tx_ref" "text", "p_verification" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."finalize_payment_intent"("p_tx_ref" "text", "p_verification" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_audit_logs"() TO "anon";
GRANT ALL ON FUNCTION "public"."fn_audit_logs"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_audit_logs"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_create_reversal"("original_journal_id" "uuid", "reason" "text", "requested_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."fn_create_reversal"("original_journal_id" "uuid", "reason" "text", "requested_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_create_reversal"("original_journal_id" "uuid", "reason" "text", "requested_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_on_repayment_confirm"() TO "anon";
GRANT ALL ON FUNCTION "public"."fn_on_repayment_confirm"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_on_repayment_confirm"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_populate_validate_repayment_loan"() TO "anon";
GRANT ALL ON FUNCTION "public"."fn_populate_validate_repayment_loan"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_populate_validate_repayment_loan"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_validate_repayment_schedule_match"() TO "anon";
GRANT ALL ON FUNCTION "public"."fn_validate_repayment_schedule_match"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_validate_repayment_schedule_match"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_loan_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_loan_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_loan_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_start_date" "date", "p_repayment_start_delay_days" integer, "p_interest_method" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_start_date" "date", "p_repayment_start_delay_days" integer, "p_interest_method" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_repayment_schedule"("p_principal" numeric, "p_interest_rate" numeric, "p_term_months" integer, "p_start_date" "date", "p_repayment_start_delay_days" integer, "p_interest_method" "text") TO "service_role";



GRANT ALL ON TABLE "public"."user_preferences" TO "anon";
GRANT ALL ON TABLE "public"."user_preferences" TO "authenticated";
GRANT ALL ON TABLE "public"."user_preferences" TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_user_preferences"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_user_preferences"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_preferences"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_preferences"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_profile"("user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_profile"("user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_profile"("user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."infer_app_role_from_email"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."infer_app_role_from_email"("p_email" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."infer_app_role_from_email"("p_email" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."infer_app_role_from_email"("p_email" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_admin_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_admin_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_admin_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_credit_officer_only_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_credit_officer_only_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_credit_officer_only_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_credit_officer_only_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_credit_officer_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_credit_officer_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_credit_officer_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_credit_officer_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_head_of_credit_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_head_of_credit_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_head_of_credit_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_head_of_credit_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."list_assignable_reviewers"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."list_assignable_reviewers"() TO "anon";
GRANT ALL ON FUNCTION "public"."list_assignable_reviewers"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."list_assignable_reviewers"() TO "service_role";



GRANT ALL ON FUNCTION "public"."mark_collection_case_resolved"("p_loan_id" "uuid", "p_collection_month" "date", "p_resolution_notes" "text", "p_resolved_by_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."mark_collection_case_resolved"("p_loan_id" "uuid", "p_collection_month" "date", "p_resolution_notes" "text", "p_resolved_by_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_collection_case_resolved"("p_loan_id" "uuid", "p_collection_month" "date", "p_resolution_notes" "text", "p_resolved_by_user_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."loans" TO "anon";
GRANT ALL ON TABLE "public"."loans" TO "authenticated";
GRANT ALL ON TABLE "public"."loans" TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_loan_defaulted"("p_loan_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_loan_defaulted"("p_loan_id" "uuid", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."mark_loan_defaulted"("p_loan_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_loan_defaulted"("p_loan_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."next_application_number"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."next_application_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."next_application_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."next_application_number"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."on_loan_update_settle_civil_residual"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."on_loan_update_settle_civil_residual"() TO "anon";
GRANT ALL ON FUNCTION "public"."on_loan_update_settle_civil_residual"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."on_loan_update_settle_civil_residual"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."on_repayment_confirmed_sync_loan"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."on_repayment_confirmed_sync_loan"() TO "anon";
GRANT ALL ON FUNCTION "public"."on_repayment_confirmed_sync_loan"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."on_repayment_confirmed_sync_loan"() TO "service_role";



GRANT ALL ON FUNCTION "public"."payment_intents_set_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."payment_intents_set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."payment_intents_set_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."prevent_application_deletion_with_documents"() TO "anon";
GRANT ALL ON FUNCTION "public"."prevent_application_deletion_with_documents"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."prevent_application_deletion_with_documents"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."process_repayment"("p_loan_id" "uuid", "p_schedule_id" "uuid", "p_payment_date" "date", "p_amount" numeric, "p_principal_amount" numeric, "p_interest_amount" numeric, "p_penalty_amount" numeric, "p_payment_method" "text", "p_reference_number" "text", "p_receipt_number" "text", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."process_repayment"("p_loan_id" "uuid", "p_schedule_id" "uuid", "p_payment_date" "date", "p_amount" numeric, "p_principal_amount" numeric, "p_interest_amount" numeric, "p_penalty_amount" numeric, "p_payment_method" "text", "p_reference_number" "text", "p_receipt_number" "text", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."process_repayment"("p_loan_id" "uuid", "p_schedule_id" "uuid", "p_payment_date" "date", "p_amount" numeric, "p_principal_amount" numeric, "p_interest_amount" numeric, "p_penalty_amount" numeric, "p_payment_method" "text", "p_reference_number" "text", "p_receipt_number" "text", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."process_repayment"("p_loan_id" "uuid", "p_schedule_id" "uuid", "p_payment_date" "date", "p_amount" numeric, "p_principal_amount" numeric, "p_interest_amount" numeric, "p_penalty_amount" numeric, "p_payment_method" "text", "p_reference_number" "text", "p_receipt_number" "text", "p_notes" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."queue_admin_approval_email_on_review"() TO "anon";
GRANT ALL ON FUNCTION "public"."queue_admin_approval_email_on_review"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."queue_admin_approval_email_on_review"() TO "service_role";



GRANT ALL ON FUNCTION "public"."reconcile_backdated_manual_penalty_totals"("p_business_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."reconcile_backdated_manual_penalty_totals"("p_business_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reconcile_backdated_manual_penalty_totals"("p_business_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."reconcile_loan_from_factual_tables"("p_loan_id" "uuid", "p_as_of_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reconcile_loan_from_factual_tables"("p_loan_id" "uuid", "p_as_of_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."reconcile_loan_from_factual_tables"("p_loan_id" "uuid", "p_as_of_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reconcile_loan_from_factual_tables"("p_loan_id" "uuid", "p_as_of_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."reconcile_reducing_balance_penalty_totals"("p_business_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."reconcile_reducing_balance_penalty_totals"("p_business_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reconcile_reducing_balance_penalty_totals"("p_business_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."record_collection_reminder_sent"("p_loan_id" "uuid", "p_collection_month" "date", "p_channel" "text", "p_notes" "text", "p_created_by_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."record_collection_reminder_sent"("p_loan_id" "uuid", "p_collection_month" "date", "p_channel" "text", "p_notes" "text", "p_created_by_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_collection_reminder_sent"("p_loan_id" "uuid", "p_collection_month" "date", "p_channel" "text", "p_notes" "text", "p_created_by_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."remove_system_backdated_penalty_accruals"("p_business_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."remove_system_backdated_penalty_accruals"("p_business_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."remove_system_backdated_penalty_accruals"("p_business_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."replace_mfa_recovery_codes"("p_code_hashes" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replace_mfa_recovery_codes"("p_code_hashes" "text"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."replace_mfa_recovery_codes"("p_code_hashes" "text"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."replace_mfa_recovery_codes"("p_code_hashes" "text"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."reset_simulation_derived_state"("p_restart_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reset_simulation_derived_state"("p_restart_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."reset_simulation_derived_state"("p_restart_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reset_simulation_derived_state"("p_restart_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."reverse_repayment"("p_repayment_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reverse_repayment"("p_repayment_id" "uuid", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."reverse_repayment"("p_repayment_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."reverse_repayment"("p_repayment_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_backdated_month_end_penalty_row"("p_loan_id" "uuid", "p_target_month" "date", "p_accrual_date" "date", "p_outstanding_balance" numeric, "p_penalty_rate" numeric, "p_penalty_amount" numeric, "p_status" "text", "p_days_past_due" integer, "p_amount" numeric, "p_business_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_backdated_month_end_penalty_row"("p_loan_id" "uuid", "p_target_month" "date", "p_accrual_date" "date", "p_outstanding_balance" numeric, "p_penalty_rate" numeric, "p_penalty_amount" numeric, "p_status" "text", "p_days_past_due" integer, "p_amount" numeric, "p_business_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."save_backdated_month_end_penalty_row"("p_loan_id" "uuid", "p_target_month" "date", "p_accrual_date" "date", "p_outstanding_balance" numeric, "p_penalty_rate" numeric, "p_penalty_amount" numeric, "p_status" "text", "p_days_past_due" integer, "p_amount" numeric, "p_business_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_backdated_month_end_penalty_row"("p_loan_id" "uuid", "p_target_month" "date", "p_accrual_date" "date", "p_outstanding_balance" numeric, "p_penalty_rate" numeric, "p_penalty_amount" numeric, "p_status" "text", "p_days_past_due" integer, "p_amount" numeric, "p_business_date" "date") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_document_signatures_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_document_signatures_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_document_signatures_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_document_upload_links_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_document_upload_links_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_document_upload_links_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_review_assignments_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_review_assignments_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_review_assignments_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."set_user_preferences_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_user_preferences_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_user_preferences_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."settle_civil_loan_residual"("p_loan_id" "uuid", "p_payment_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."settle_civil_loan_residual"("p_loan_id" "uuid", "p_payment_date" "date") TO "anon";
GRANT ALL ON FUNCTION "public"."settle_civil_loan_residual"("p_loan_id" "uuid", "p_payment_date" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."settle_civil_loan_residual"("p_loan_id" "uuid", "p_payment_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_collection_from_confirmed_repayment"("p_repayment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_collection_from_confirmed_repayment"("p_repayment_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."sync_collection_from_confirmed_repayment"("p_repayment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_collection_from_confirmed_repayment"("p_repayment_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_loan_from_confirmed_repayment"("p_repayment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_loan_from_confirmed_repayment"("p_repayment_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."sync_loan_from_confirmed_repayment"("p_repayment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_loan_from_confirmed_repayment"("p_repayment_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."trg_repayments_sync_collection"() TO "anon";
GRANT ALL ON FUNCTION "public"."trg_repayments_sync_collection"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."trg_repayments_sync_collection"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_user_profile"("user_id" "uuid", "new_name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."update_user_profile"("user_id" "uuid", "new_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_user_profile"("user_id" "uuid", "new_name" "text") TO "service_role";



GRANT ALL ON TABLE "public"."payment_intents" TO "anon";
GRANT ALL ON TABLE "public"."payment_intents" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_intents" TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_payment_intent"("p_tx_ref" "text", "p_user_id" "uuid", "p_intent_kind" "text", "p_amount" numeric, "p_currency" "text", "p_context" "jsonb", "p_provider_payload" "jsonb", "p_checkout_url" "text", "p_provider_response" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_payment_intent"("p_tx_ref" "text", "p_user_id" "uuid", "p_intent_kind" "text", "p_amount" numeric, "p_currency" "text", "p_context" "jsonb", "p_provider_payload" "jsonb", "p_checkout_url" "text", "p_provider_response" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."upsert_payment_intent"("p_tx_ref" "text", "p_user_id" "uuid", "p_intent_kind" "text", "p_amount" numeric, "p_currency" "text", "p_context" "jsonb", "p_provider_payload" "jsonb", "p_checkout_url" "text", "p_provider_response" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."upsert_payment_intent"("p_tx_ref" "text", "p_user_id" "uuid", "p_intent_kind" "text", "p_amount" numeric, "p_currency" "text", "p_context" "jsonb", "p_provider_payload" "jsonb", "p_checkout_url" "text", "p_provider_response" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_user_preferences"("p_email_notifications" boolean, "p_whatsapp_notifications" boolean, "p_session_timeout_minutes" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_user_preferences"("p_email_notifications" boolean, "p_whatsapp_notifications" boolean, "p_session_timeout_minutes" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."upsert_user_preferences"("p_email_notifications" boolean, "p_whatsapp_notifications" boolean, "p_session_timeout_minutes" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."upsert_user_preferences"("p_email_notifications" boolean, "p_whatsapp_notifications" boolean, "p_session_timeout_minutes" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."user_app_role"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."user_app_role"("p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."user_app_role"("p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."user_app_role"("p_user_id" "uuid") TO "service_role";



GRANT ALL ON TABLE "public"."amortization_statement_access_logs" TO "anon";
GRANT ALL ON TABLE "public"."amortization_statement_access_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."amortization_statement_access_logs" TO "service_role";



GRANT ALL ON TABLE "public"."amortization_statement_links" TO "anon";
GRANT ALL ON TABLE "public"."amortization_statement_links" TO "authenticated";
GRANT ALL ON TABLE "public"."amortization_statement_links" TO "service_role";



GRANT ALL ON TABLE "public"."audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";



GRANT ALL ON TABLE "public"."client_communications" TO "anon";
GRANT ALL ON TABLE "public"."client_communications" TO "authenticated";
GRANT ALL ON TABLE "public"."client_communications" TO "service_role";



GRANT ALL ON TABLE "public"."clients" TO "anon";
GRANT ALL ON TABLE "public"."clients" TO "authenticated";
GRANT ALL ON TABLE "public"."clients" TO "service_role";



GRANT ALL ON TABLE "public"."collaterals" TO "anon";
GRANT ALL ON TABLE "public"."collaterals" TO "authenticated";
GRANT ALL ON TABLE "public"."collaterals" TO "service_role";



GRANT ALL ON TABLE "public"."collection_case_actions" TO "anon";
GRANT ALL ON TABLE "public"."collection_case_actions" TO "authenticated";
GRANT ALL ON TABLE "public"."collection_case_actions" TO "service_role";



GRANT ALL ON TABLE "public"."collection_case_states" TO "anon";
GRANT ALL ON TABLE "public"."collection_case_states" TO "authenticated";
GRANT ALL ON TABLE "public"."collection_case_states" TO "service_role";



GRANT ALL ON TABLE "public"."collections" TO "anon";
GRANT ALL ON TABLE "public"."collections" TO "authenticated";
GRANT ALL ON TABLE "public"."collections" TO "service_role";



GRANT ALL ON TABLE "public"."document_signatures" TO "anon";
GRANT ALL ON TABLE "public"."document_signatures" TO "authenticated";
GRANT ALL ON TABLE "public"."document_signatures" TO "service_role";



GRANT ALL ON TABLE "public"."document_upload_links" TO "anon";
GRANT ALL ON TABLE "public"."document_upload_links" TO "authenticated";
GRANT ALL ON TABLE "public"."document_upload_links" TO "service_role";



GRANT ALL ON TABLE "public"."documents" TO "anon";
GRANT ALL ON TABLE "public"."documents" TO "authenticated";
GRANT ALL ON TABLE "public"."documents" TO "service_role";



GRANT ALL ON TABLE "public"."email_notification_queue" TO "anon";
GRANT ALL ON TABLE "public"."email_notification_queue" TO "authenticated";
GRANT ALL ON TABLE "public"."email_notification_queue" TO "service_role";



GRANT ALL ON TABLE "public"."financial_journal" TO "anon";
GRANT ALL ON TABLE "public"."financial_journal" TO "authenticated";
GRANT ALL ON TABLE "public"."financial_journal" TO "service_role";



GRANT ALL ON TABLE "public"."financial_journal_entries" TO "anon";
GRANT ALL ON TABLE "public"."financial_journal_entries" TO "authenticated";
GRANT ALL ON TABLE "public"."financial_journal_entries" TO "service_role";



GRANT ALL ON TABLE "public"."group_members" TO "anon";
GRANT ALL ON TABLE "public"."group_members" TO "authenticated";
GRANT ALL ON TABLE "public"."group_members" TO "service_role";



GRANT ALL ON TABLE "public"."loan_application_status_history" TO "anon";
GRANT ALL ON TABLE "public"."loan_application_status_history" TO "authenticated";
GRANT ALL ON TABLE "public"."loan_application_status_history" TO "service_role";



GRANT ALL ON TABLE "public"."loan_audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."loan_audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."loan_audit_logs" TO "service_role";



GRANT ALL ON TABLE "public"."loan_extension_requests" TO "anon";
GRANT ALL ON TABLE "public"."loan_extension_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."loan_extension_requests" TO "service_role";



GRANT ALL ON TABLE "public"."loan_notices" TO "anon";
GRANT ALL ON TABLE "public"."loan_notices" TO "authenticated";
GRANT ALL ON TABLE "public"."loan_notices" TO "service_role";



GRANT ALL ON TABLE "public"."loan_products" TO "anon";
GRANT ALL ON TABLE "public"."loan_products" TO "authenticated";
GRANT ALL ON TABLE "public"."loan_products" TO "service_role";



GRANT ALL ON TABLE "public"."repayment_schedules" TO "anon";
GRANT ALL ON TABLE "public"."repayment_schedules" TO "authenticated";
GRANT ALL ON TABLE "public"."repayment_schedules" TO "service_role";



GRANT ALL ON TABLE "public"."mv_par30" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."ops_job_events" TO "anon";
GRANT ALL ON TABLE "public"."ops_job_events" TO "authenticated";
GRANT ALL ON TABLE "public"."ops_job_events" TO "service_role";



GRANT ALL ON TABLE "public"."payment_reconciliation" TO "anon";
GRANT ALL ON TABLE "public"."payment_reconciliation" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_reconciliation" TO "service_role";



GRANT ALL ON TABLE "public"."permissions" TO "anon";
GRANT ALL ON TABLE "public"."permissions" TO "authenticated";
GRANT ALL ON TABLE "public"."permissions" TO "service_role";



GRANT ALL ON TABLE "public"."reports" TO "anon";
GRANT ALL ON TABLE "public"."reports" TO "authenticated";
GRANT ALL ON TABLE "public"."reports" TO "service_role";



GRANT ALL ON TABLE "public"."review_assignments" TO "anon";
GRANT ALL ON TABLE "public"."review_assignments" TO "authenticated";
GRANT ALL ON TABLE "public"."review_assignments" TO "service_role";



GRANT ALL ON TABLE "public"."role_permissions" TO "anon";
GRANT ALL ON TABLE "public"."role_permissions" TO "authenticated";
GRANT ALL ON TABLE "public"."role_permissions" TO "service_role";



GRANT ALL ON TABLE "public"."roles" TO "anon";
GRANT ALL ON TABLE "public"."roles" TO "authenticated";
GRANT ALL ON TABLE "public"."roles" TO "service_role";



GRANT ALL ON TABLE "public"."simulation_job_runs" TO "anon";
GRANT ALL ON TABLE "public"."simulation_job_runs" TO "authenticated";
GRANT ALL ON TABLE "public"."simulation_job_runs" TO "service_role";



GRANT ALL ON TABLE "public"."simulation_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."simulation_settings" TO "service_role";



GRANT ALL ON TABLE "public"."simulation_state" TO "authenticated";
GRANT ALL ON TABLE "public"."simulation_state" TO "service_role";



GRANT ALL ON TABLE "public"."user_mfa_recovery_codes" TO "anon";
GRANT ALL ON TABLE "public"."user_mfa_recovery_codes" TO "authenticated";
GRANT ALL ON TABLE "public"."user_mfa_recovery_codes" TO "service_role";



GRANT ALL ON TABLE "public"."user_roles" TO "anon";
GRANT ALL ON TABLE "public"."user_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."user_roles" TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "anon";
GRANT ALL ON TABLE "public"."users" TO "authenticated";
GRANT ALL ON TABLE "public"."users" TO "service_role";



GRANT ALL ON TABLE "public"."vw_par30_secure" TO "authenticated";
GRANT ALL ON TABLE "public"."vw_par30_secure" TO "service_role";



GRANT ALL ON TABLE "public"."witnesses" TO "anon";
GRANT ALL ON TABLE "public"."witnesses" TO "authenticated";
GRANT ALL ON TABLE "public"."witnesses" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







