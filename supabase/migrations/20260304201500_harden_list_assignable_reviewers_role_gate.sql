-- Harden reviewer RPC role gate to avoid dependency drift on helper functions.
-- This allows: admin, super_admin, credit_officer, head_of_credit.
-- It returns only active head_of_credit users as assignable reviewers.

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
DECLARE
  v_caller_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT u.role
  INTO v_caller_role
  FROM public.users u
  WHERE u.id = auth.uid()
    AND u.status = 'active'
    AND u.deleted_at IS NULL
  LIMIT 1;

  IF v_caller_role IS NULL THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF v_caller_role NOT IN ('admin', 'super_admin', 'credit_officer', 'head_of_credit') THEN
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
