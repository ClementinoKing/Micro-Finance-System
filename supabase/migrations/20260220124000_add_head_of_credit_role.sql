-- Add "head_of_credit" app role and allow it to act as credit-operations staff
-- for approvals/disbursement while not granting repayment confirmation RPC access.

DO $$
DECLARE
  v_roles_constraint text;
BEGIN
  SELECT conname
  INTO v_roles_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.roles'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%app_role%';

  IF v_roles_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.roles DROP CONSTRAINT %I', v_roles_constraint);
  END IF;

  ALTER TABLE public.roles
    ADD CONSTRAINT roles_app_role_check
    CHECK (app_role IN ('super_admin', 'admin', 'credit_officer', 'head_of_credit'));
END $$;

DO $$
DECLARE
  v_users_constraint text;
BEGIN
  SELECT conname
  INTO v_users_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.users'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%role%';

  IF v_users_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT %I', v_users_constraint);
    ALTER TABLE public.users
      ADD CONSTRAINT users_role_check
      CHECK (role IN ('admin', 'credit_officer', 'head_of_credit', 'super_admin'));
  END IF;
END $$;

INSERT INTO public.roles (code, name, app_role, loan_type, loan_types, is_system, status)
VALUES ('head_of_credit', 'Head of Credit', 'head_of_credit', NULL, '{}', true, 'active')
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  app_role = EXCLUDED.app_role,
  status = EXCLUDED.status,
  deleted_at = NULL,
  updated_at = now();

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
      AND u.role IN ('credit_officer', 'head_of_credit')
      AND u.status = 'active'
      AND u.deleted_at IS NULL
  );
END;
$$;
