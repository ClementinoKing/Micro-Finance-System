-- Cleanup unused legacy tables and add missing RLS policies for actively-used tables.

-- 1) Drop tables not referenced by current app/functions code paths.
DROP TABLE IF EXISTS public.box_pack_rules CASCADE;
DROP TABLE IF EXISTS public.packaging_units CASCADE;
DROP TABLE IF EXISTS public.collateral CASCADE;
DROP TABLE IF EXISTS public.commissions CASCADE;
DROP TABLE IF EXISTS public.loan_amount_adjustments CASCADE;
DROP TABLE IF EXISTS public.loan_restructurings CASCADE;
DROP TABLE IF EXISTS public.payment_provider_events CASCADE;
DROP TABLE IF EXISTS public.reports CASCADE;
DROP TABLE IF EXISTS public.settings CASCADE;

-- 2) Helper function for credit-officer policy checks.
CREATE OR REPLACE FUNCTION public.is_credit_officer_user()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'credit_officer'
      AND u.status = 'active'
      AND u.deleted_at IS NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_credit_officer_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_credit_officer_user() TO authenticated;

-- 3) Table-level RLS hardening for core operational tables.

-- loans
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loans_authenticated_select ON public.loans;
DROP POLICY IF EXISTS loans_staff_write ON public.loans;
CREATE POLICY loans_authenticated_select
  ON public.loans
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY loans_staff_write
  ON public.loans
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- repayments
ALTER TABLE public.repayments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS repayments_authenticated_select ON public.repayments;
DROP POLICY IF EXISTS repayments_staff_write ON public.repayments;
CREATE POLICY repayments_authenticated_select
  ON public.repayments
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY repayments_staff_write
  ON public.repayments
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- repayment_schedules
ALTER TABLE public.repayment_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS repayment_schedules_authenticated_select ON public.repayment_schedules;
DROP POLICY IF EXISTS repayment_schedules_staff_write ON public.repayment_schedules;
CREATE POLICY repayment_schedules_authenticated_select
  ON public.repayment_schedules
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY repayment_schedules_staff_write
  ON public.repayment_schedules
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- client_communications
ALTER TABLE public.client_communications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS client_communications_authenticated_select ON public.client_communications;
DROP POLICY IF EXISTS client_communications_staff_write ON public.client_communications;
CREATE POLICY client_communications_authenticated_select
  ON public.client_communications
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY client_communications_staff_write
  ON public.client_communications
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- documents
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS documents_authenticated_select ON public.documents;
DROP POLICY IF EXISTS documents_staff_write ON public.documents;
CREATE POLICY documents_authenticated_select
  ON public.documents
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY documents_staff_write
  ON public.documents
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- loan_notices
ALTER TABLE public.loan_notices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loan_notices_authenticated_select ON public.loan_notices;
DROP POLICY IF EXISTS loan_notices_staff_write ON public.loan_notices;
CREATE POLICY loan_notices_authenticated_select
  ON public.loan_notices
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY loan_notices_staff_write
  ON public.loan_notices
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- loan_audit_logs
ALTER TABLE public.loan_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loan_audit_logs_authenticated_select ON public.loan_audit_logs;
DROP POLICY IF EXISTS loan_audit_logs_staff_insert ON public.loan_audit_logs;
CREATE POLICY loan_audit_logs_authenticated_select
  ON public.loan_audit_logs
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY loan_audit_logs_staff_insert
  ON public.loan_audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- collaterals
ALTER TABLE public.collaterals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS collaterals_authenticated_select ON public.collaterals;
DROP POLICY IF EXISTS collaterals_staff_write ON public.collaterals;
CREATE POLICY collaterals_authenticated_select
  ON public.collaterals
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY collaterals_staff_write
  ON public.collaterals
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- witnesses
ALTER TABLE public.witnesses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS witnesses_authenticated_select ON public.witnesses;
DROP POLICY IF EXISTS witnesses_staff_write ON public.witnesses;
CREATE POLICY witnesses_authenticated_select
  ON public.witnesses
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY witnesses_staff_write
  ON public.witnesses
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- group_members
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS group_members_authenticated_select ON public.group_members;
DROP POLICY IF EXISTS group_members_staff_write ON public.group_members;
CREATE POLICY group_members_authenticated_select
  ON public.group_members
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY group_members_staff_write
  ON public.group_members
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- collection_case_states
ALTER TABLE public.collection_case_states ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS collection_case_states_authenticated_select ON public.collection_case_states;
DROP POLICY IF EXISTS collection_case_states_staff_write ON public.collection_case_states;
CREATE POLICY collection_case_states_authenticated_select
  ON public.collection_case_states
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY collection_case_states_staff_write
  ON public.collection_case_states
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- penalty_accruals
ALTER TABLE public.penalty_accruals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS penalty_accruals_authenticated_select ON public.penalty_accruals;
DROP POLICY IF EXISTS penalty_accruals_staff_insert ON public.penalty_accruals;
CREATE POLICY penalty_accruals_authenticated_select
  ON public.penalty_accruals
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY penalty_accruals_staff_insert
  ON public.penalty_accruals
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- payment_reconciliation
ALTER TABLE public.payment_reconciliation ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payment_reconciliation_admin_select ON public.payment_reconciliation;
DROP POLICY IF EXISTS payment_reconciliation_admin_write ON public.payment_reconciliation;
CREATE POLICY payment_reconciliation_admin_select
  ON public.payment_reconciliation
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());
CREATE POLICY payment_reconciliation_admin_write
  ON public.payment_reconciliation
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- audit_logs (used by global search)
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_admin_select ON public.audit_logs;
CREATE POLICY audit_logs_admin_select
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());

-- notifications (user-scoped read/update; staff can create)
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notifications_owner_select ON public.notifications;
DROP POLICY IF EXISTS notifications_owner_update ON public.notifications;
DROP POLICY IF EXISTS notifications_staff_insert ON public.notifications;
CREATE POLICY notifications_owner_select
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_user());
CREATE POLICY notifications_owner_update
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin_user())
  WITH CHECK (user_id = auth.uid() OR public.is_admin_user());
CREATE POLICY notifications_staff_insert
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());
