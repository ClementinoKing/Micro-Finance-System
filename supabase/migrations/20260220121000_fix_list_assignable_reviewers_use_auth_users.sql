-- Fix reviewer lookup to source identities from auth.users while preserving
-- app role/status semantics from public.users when present.

CREATE OR REPLACE FUNCTION public.list_assignable_reviewers()
RETURNS TABLE (
  id uuid,
  name text,
  email text,
  role text,
  credit_officer_loan_type text,
  status text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth
AS $$
  WITH requester AS (
    SELECT u.role::text AS role, u.status::text AS status
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.deleted_at IS NULL
    LIMIT 1
  )
  SELECT
    au.id,
    COALESCE(
      pu.name,
      NULLIF(au.raw_user_meta_data->>'name', ''),
      split_part(au.email, '@', 1)
    ) AS name,
    au.email::text AS email,
    COALESCE(
      pu.role::text,
      NULLIF(au.raw_app_meta_data->>'app_role', ''),
      NULLIF(au.raw_app_meta_data->>'role', ''),
      'credit_officer'
    ) AS role,
    COALESCE(
      pu.credit_officer_loan_type::text,
      NULLIF(au.raw_app_meta_data->>'loan_type', '')
    ) AS credit_officer_loan_type,
    COALESCE(pu.status::text, 'active') AS status
  FROM auth.users au
  LEFT JOIN public.users pu
    ON pu.id = au.id
   AND pu.deleted_at IS NULL
  WHERE au.id <> auth.uid()
    AND COALESCE(
      pu.role::text,
      NULLIF(au.raw_app_meta_data->>'app_role', ''),
      NULLIF(au.raw_app_meta_data->>'role', '')
    ) = 'credit_officer'
    AND COALESCE(pu.status::text, 'active') = 'active'
    AND (
      EXISTS (
        SELECT 1
        FROM requester r
        WHERE r.role IN ('admin', 'super_admin')
          AND r.status = 'active'
      )
      OR EXISTS (
        SELECT 1
        FROM requester r
        WHERE r.role IN ('credit_officer', 'head_of_credit')
          AND r.status = 'active'
      )
    )
  ORDER BY name ASC;
$$;

REVOKE ALL ON FUNCTION public.list_assignable_reviewers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_assignable_reviewers() TO authenticated;
