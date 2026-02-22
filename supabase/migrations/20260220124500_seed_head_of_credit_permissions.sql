-- Seed permission mapping for Head of Credit role.
-- Scope: approve/review applications and disburse loans, but no repayments.confirm.

WITH role_row AS (
  SELECT id
  FROM public.roles
  WHERE code = 'head_of_credit'
    AND deleted_at IS NULL
  LIMIT 1
),
allowed_permissions AS (
  SELECT id
  FROM public.permissions
  WHERE code IN (
    'dashboard.view',
    'clients.view', 'clients.create', 'clients.update',
    'applications.view', 'applications.create', 'applications.update', 'applications.submit', 'applications.review',
    'loans.view', 'loans.disburse',
    'repayments.view', 'repayments.create',
    'collections.view', 'collections.manage',
    'products.view',
    'documents.view', 'documents.manage',
    'communications.view', 'communications.send',
    'accounting.view', 'reconciliation.view',
    'reports.view', 'reports.generate',
    'settings.view', 'settings.update'
  )
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM role_row r
JOIN allowed_permissions p ON true
ON CONFLICT DO NOTHING;
