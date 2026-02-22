-- Allow credit officers to read active credit officer profiles for reviewer assignment.
-- Keeps admin visibility unchanged and does not expose inactive/deleted users.

DROP POLICY IF EXISTS users_credit_officers_can_view_active_credit_officers ON public.users;

CREATE POLICY users_credit_officers_can_view_active_credit_officers
ON public.users
FOR SELECT
TO authenticated
USING (
  public.is_credit_officer_user()
  AND role = 'credit_officer'
  AND status = 'active'
  AND deleted_at IS NULL
);
