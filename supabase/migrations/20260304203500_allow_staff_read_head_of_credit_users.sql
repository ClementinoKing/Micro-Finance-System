-- Allow credit operations staff to read active reviewer profiles (head_of_credit)
-- for assignment selector loading.

DROP POLICY IF EXISTS users_credit_officers_can_view_active_credit_officers ON public.users;

CREATE POLICY users_credit_officers_can_view_active_credit_officers
ON public.users
FOR SELECT
TO authenticated
USING (
  public.is_credit_officer_user()
  AND role IN ('credit_officer', 'head_of_credit')
  AND status = 'active'
  AND deleted_at IS NULL
);
