-- Create roles table and link users to roles for dynamic role management.

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  app_role TEXT NOT NULL CHECK (app_role IN ('super_admin', 'admin', 'credit_officer')),
  loan_type TEXT NULL CHECK (loan_type IN ('civil', 'business', 'contract', 'private_employee', 'group')),
  is_system BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read roles" ON public.roles;
CREATE POLICY "Authenticated users can read roles"
ON public.roles
FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND deleted_at IS NULL
);

DROP POLICY IF EXISTS "Admins can manage roles" ON public.roles;
CREATE POLICY "Admins can manage roles"
ON public.roles
FOR ALL
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS role_id UUID NULL REFERENCES public.roles(id);

INSERT INTO public.roles (code, name, app_role, loan_type, is_system, status)
VALUES
  ('super_admin', 'Super Admin', 'super_admin', NULL, true, 'active'),
  ('admin', 'Admin', 'admin', NULL, true, 'active'),
  ('credit_officer_business', 'Credit Officer - Business', 'credit_officer', 'business', true, 'active'),
  ('credit_officer_private', 'Credit Officer - Private', 'credit_officer', 'contract', true, 'active'),
  ('credit_officer_group', 'Credit Officer - Group', 'credit_officer', 'group', true, 'active'),
  ('credit_officer_civil', 'Credit Officer - Civil', 'credit_officer', 'civil', true, 'active'),
  ('credit_officer_private_employee', 'Credit Officer - Private Employee', 'credit_officer', 'private_employee', true, 'active')
ON CONFLICT (code) DO NOTHING;

UPDATE public.users u
SET role_id = r.id
FROM public.roles r
WHERE u.role_id IS NULL
  AND (
    (u.role = 'admin' AND r.code = 'admin')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'business' AND r.code = 'credit_officer_business')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'contract' AND r.code = 'credit_officer_private')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'group' AND r.code = 'credit_officer_group')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'civil' AND r.code = 'credit_officer_civil')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'private_employee' AND r.code = 'credit_officer_private_employee')
  );

