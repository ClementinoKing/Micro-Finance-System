-- Ensure reviewer assignment source aligns with app rule:
-- reviews are handled by head_of_credit users only.

CREATE OR REPLACE FUNCTION public.list_assignable_reviewers()
RETURNS TABLE (
  id uuid,
  name text,
  email text,
  role text,
  credit_officer_loan_type text,
  status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT (public.is_admin_user() OR public.is_credit_officer_user()) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.name,
    u.email,
    u.role,
    u.credit_officer_loan_type,
    u.status
  FROM public.users u
  WHERE u.role = 'head_of_credit'
    AND u.status = 'active'
    AND u.deleted_at IS NULL
    AND u.id <> auth.uid()
  ORDER BY u.name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_assignable_reviewers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_assignable_reviewers() TO authenticated;
