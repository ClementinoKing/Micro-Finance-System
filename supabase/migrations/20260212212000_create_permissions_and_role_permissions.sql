-- Permissions catalog and role mapping tables.

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NULL,
  category TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read permissions" ON public.permissions;
CREATE POLICY "Authenticated users can read permissions"
ON public.permissions
FOR SELECT
USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Authenticated users can read role permissions" ON public.role_permissions;
CREATE POLICY "Authenticated users can read role permissions"
ON public.role_permissions
FOR SELECT
USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Admins can manage role permissions" ON public.role_permissions;
CREATE POLICY "Admins can manage role permissions"
ON public.role_permissions
FOR ALL
USING (public.is_admin_user())
WITH CHECK (public.is_admin_user());

INSERT INTO public.permissions (code, name, description, category)
VALUES
  ('dashboard.view', 'View Dashboard', 'Access dashboard and KPIs', 'dashboard'),
  ('clients.view', 'View Clients', 'View client records', 'clients'),
  ('clients.create', 'Create Clients', 'Create new clients', 'clients'),
  ('clients.update', 'Update Clients', 'Edit existing clients', 'clients'),
  ('clients.delete', 'Delete Clients', 'Delete client records', 'clients'),
  ('applications.view', 'View Applications', 'View loan applications', 'applications'),
  ('applications.create', 'Create Applications', 'Create loan applications', 'applications'),
  ('applications.update', 'Update Applications', 'Edit applications', 'applications'),
  ('applications.submit', 'Submit Applications', 'Submit applications for review', 'applications'),
  ('applications.review', 'Review Applications', 'Review and action applications', 'applications'),
  ('loans.view', 'View Loans', 'View loan records', 'loans'),
  ('loans.disburse', 'Disburse Loans', 'Disburse approved loans', 'loans'),
  ('repayments.view', 'View Repayments', 'View repayments', 'repayments'),
  ('repayments.create', 'Record Repayments', 'Create repayment records', 'repayments'),
  ('repayments.confirm', 'Confirm Repayments', 'Confirm pending repayments', 'repayments'),
  ('collections.view', 'View Collections', 'Access collections module', 'collections'),
  ('collections.manage', 'Manage Collections', 'Send reminders and resolve cases', 'collections'),
  ('products.view', 'View Products', 'View loan products', 'products'),
  ('products.manage', 'Manage Products', 'Create/edit/delete loan products', 'products'),
  ('documents.view', 'View Documents', 'View uploaded documents', 'documents'),
  ('documents.manage', 'Manage Documents', 'Upload/delete/download documents', 'documents'),
  ('communications.view', 'View Communications', 'View communication records', 'communications'),
  ('communications.send', 'Send Communications', 'Send client communications', 'communications'),
  ('accounting.view', 'View Accounting', 'Access journal entries', 'finance'),
  ('reconciliation.view', 'View Reconciliation', 'Access reconciliation records', 'finance'),
  ('reports.view', 'View Reports', 'View reports', 'finance'),
  ('reports.generate', 'Generate Reports', 'Generate and export reports', 'finance'),
  ('users.view', 'View Users', 'View users list', 'admin'),
  ('users.manage', 'Manage Users', 'Create/edit/delete users', 'admin'),
  ('roles.view', 'View Roles', 'View roles list', 'admin'),
  ('roles.manage', 'Manage Roles', 'Create/edit/delete role definitions', 'admin'),
  ('audit.view', 'View Audit Log', 'Access audit log', 'admin'),
  ('settings.view', 'View Settings', 'Access settings page', 'settings'),
  ('settings.update', 'Update Settings', 'Update personal/system settings', 'settings')
ON CONFLICT (code) DO NOTHING;

WITH role_map AS (
  SELECT id, code FROM public.roles WHERE deleted_at IS NULL
),
permission_map AS (
  SELECT id, code FROM public.permissions
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM role_map r
JOIN permission_map p ON (
  (r.code = 'super_admin')
  OR (r.code = 'admin' AND p.code NOT IN ('roles.manage'))
  OR (r.code LIKE 'credit_officer_%' AND p.code IN (
    'dashboard.view',
    'clients.view', 'clients.create', 'clients.update',
    'applications.view', 'applications.create', 'applications.update', 'applications.submit', 'applications.review',
    'loans.view',
    'repayments.view', 'repayments.create',
    'collections.view', 'collections.manage',
    'products.view',
    'documents.view', 'documents.manage',
    'communications.view', 'communications.send',
    'accounting.view', 'reconciliation.view',
    'reports.view', 'reports.generate',
    'settings.view', 'settings.update'
  ))
)
ON CONFLICT DO NOTHING;

