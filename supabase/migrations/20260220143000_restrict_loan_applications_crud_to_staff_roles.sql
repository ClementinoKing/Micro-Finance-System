-- Restrict loan application CRUD to admin, head_of_credit, and credit_officer roles.
-- This is enforced through is_admin_user() OR is_credit_officer_user().
-- is_credit_officer_user() already includes head_of_credit in latest role migration.

ALTER TABLE public.loan_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS loan_applications_authenticated_select ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_authenticated_insert ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_owner_update ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_staff_update ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_staff_delete ON public.loan_applications;

CREATE POLICY loan_applications_staff_select
  ON public.loan_applications
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (public.is_admin_user() OR public.is_credit_officer_user())
  );

CREATE POLICY loan_applications_staff_insert
  ON public.loan_applications
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

CREATE POLICY loan_applications_staff_update
  ON public.loan_applications
  FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (public.is_admin_user() OR public.is_credit_officer_user())
  )
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

CREATE POLICY loan_applications_staff_delete
  ON public.loan_applications
  FOR DELETE
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user());
