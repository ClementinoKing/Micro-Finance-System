-- Starter data seed after TRUNCATE for core operational tables.
-- Safe to run multiple times (idempotent).
--
-- Seeds:
-- - roles
-- - permissions
-- - role_permissions
-- - loan_products
-- - sample clients
-- - simulation_settings required keys

BEGIN;

-- -----------------------------------------------------------------------------
-- 0) Ensure simulation required keys exist (prevents simulation/state failures)
-- -----------------------------------------------------------------------------
INSERT INTO public.simulation_settings (setting_key, setting_value, setting_type, category, description, is_public)
VALUES
  ('simulation.enabled', 'false', 'boolean', 'simulation', 'Enable business-date simulation mode', false),
  ('simulation.current_business_date', CURRENT_DATE::text, 'string', 'simulation', 'Current simulated business date (YYYY-MM-DD)', false),
  ('simulation.last_advanced_at', NULL, 'string', 'simulation', 'Last timestamp simulation was advanced', false),
  ('simulation.version', '1', 'number', 'simulation', 'Simulation config schema version', false)
ON CONFLICT (setting_key) DO UPDATE
SET
  setting_type = EXCLUDED.setting_type,
  category = EXCLUDED.category,
  description = EXCLUDED.description,
  is_public = EXCLUDED.is_public;

-- -----------------------------------------------------------------------------
-- 1) Roles
-- -----------------------------------------------------------------------------
INSERT INTO public.roles (code, name, app_role, loan_type, is_system, status)
VALUES
  ('super_admin', 'Super Admin', 'super_admin', NULL, true, 'active'),
  ('admin', 'Admin', 'admin', NULL, true, 'active'),
  ('credit_officer_business', 'Credit Officer - Business', 'credit_officer', 'business', true, 'active'),
  ('credit_officer_private', 'Credit Officer - Private', 'credit_officer', 'contract', true, 'active'),
  ('credit_officer_group', 'Credit Officer - Group', 'credit_officer', 'group', true, 'active'),
  ('credit_officer_civil', 'Credit Officer - Civil', 'credit_officer', 'civil', true, 'active'),
  ('credit_officer_private_employee', 'Credit Officer - Private Employee', 'credit_officer', 'private_employee', true, 'active')
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  app_role = EXCLUDED.app_role,
  loan_type = EXCLUDED.loan_type,
  is_system = EXCLUDED.is_system,
  status = EXCLUDED.status,
  deleted_at = NULL,
  updated_at = now();

-- Backfill users.role_id from legacy users.role + users.credit_officer_loan_type
UPDATE public.users u
SET role_id = r.id
FROM public.roles r
WHERE (
    (u.role = 'super_admin' AND r.code = 'super_admin')
    OR (u.role = 'admin' AND r.code = 'admin')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'business' AND r.code = 'credit_officer_business')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'contract' AND r.code = 'credit_officer_private')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'group' AND r.code = 'credit_officer_group')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'civil' AND r.code = 'credit_officer_civil')
    OR (u.role = 'credit_officer' AND u.credit_officer_loan_type = 'private_employee' AND r.code = 'credit_officer_private_employee')
  )
  AND (u.role_id IS NULL OR u.role_id <> r.id);

-- -----------------------------------------------------------------------------
-- 2) Permissions
-- -----------------------------------------------------------------------------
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
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category;

-- -----------------------------------------------------------------------------
-- 3) Role Permissions (deterministic re-seed)
-- -----------------------------------------------------------------------------
DELETE FROM public.role_permissions rp
USING public.roles r
WHERE rp.role_id = r.id
  AND r.code IN (
    'super_admin',
    'admin',
    'credit_officer_business',
    'credit_officer_private',
    'credit_officer_group',
    'credit_officer_civil',
    'credit_officer_private_employee'
  );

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
  OR (
    r.code = 'admin'
    AND p.code IN (
      'dashboard.view',
      'clients.view', 'clients.create', 'clients.update', 'clients.delete',
      'applications.view', 'applications.create', 'applications.update', 'applications.submit', 'applications.review',
      'loans.view', 'loans.disburse',
      'repayments.view', 'repayments.create', 'repayments.confirm',
      'collections.view', 'collections.manage',
      'products.view', 'products.manage',
      'documents.view', 'documents.manage',
      'communications.view', 'communications.send',
      'accounting.view', 'reconciliation.view',
      'reports.view', 'reports.generate',
      'users.view', 'users.manage',
      'roles.view', 'roles.manage',
      'audit.view',
      'settings.view', 'settings.update'
    )
  )
  OR (
    r.code LIKE 'credit_officer_%'
    AND p.code IN (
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
    )
  )
)
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4) Loan Products
-- -----------------------------------------------------------------------------
INSERT INTO public.loan_products (
  type, name, code, interest_rate, processing_fee, interest_method,
  min_amount, max_amount, min_term, max_term,
  repayment_start_delay, penalty_rate, grace_period_days, status,
  requires_employee_number, requires_psm_verification, requires_business_certificate,
  requires_mou, requires_collateral, collateral_threshold,
  requires_group, min_group_size, max_group_size, requires_deposit, deposit_percentage
)
VALUES
  ('civil', 'Civil Servant Loan', 'CIVIL_STD', 6.50, 25000, 'simple_compound', 100000, 5000000, 1, 24, 1, 5.00, 5, 'active', true, true, false, false, false, NULL, false, NULL, NULL, false, NULL),
  ('business', 'Business Working Capital', 'BUS_WC', 7.50, 50000, 'simple_compound', 300000, 15000000, 1, 18, 1, 5.00, 5, 'active', false, false, true, true, true, 5000000, false, NULL, NULL, false, NULL),
  ('contract', 'Contractor Loan', 'CONTRACT_STD', 7.00, 40000, 'simple_compound', 200000, 8000000, 1, 18, 1, 5.00, 5, 'active', false, false, false, true, true, 3000000, false, NULL, NULL, false, NULL),
  ('private_employee', 'Private Employee Loan', 'PRIVATE_EMP_STD', 8.00, 30000, 'simple_compound', 100000, 3000000, 1, 18, 1, 5.00, 5, 'active', true, false, false, false, false, NULL, false, NULL, NULL, false, NULL),
  ('group', 'Group Loan', 'GROUP_STD', 5.50, 20000, 'simple_compound', 500000, 12000000, 1, 12, 1, 5.00, 5, 'active', false, false, false, false, false, NULL, true, 3, 20, true, 10.00)
ON CONFLICT (code) DO UPDATE
SET
  type = EXCLUDED.type,
  name = EXCLUDED.name,
  interest_rate = EXCLUDED.interest_rate,
  processing_fee = EXCLUDED.processing_fee,
  interest_method = EXCLUDED.interest_method,
  min_amount = EXCLUDED.min_amount,
  max_amount = EXCLUDED.max_amount,
  min_term = EXCLUDED.min_term,
  max_term = EXCLUDED.max_term,
  repayment_start_delay = EXCLUDED.repayment_start_delay,
  penalty_rate = EXCLUDED.penalty_rate,
  grace_period_days = EXCLUDED.grace_period_days,
  status = EXCLUDED.status,
  requires_employee_number = EXCLUDED.requires_employee_number,
  requires_psm_verification = EXCLUDED.requires_psm_verification,
  requires_business_certificate = EXCLUDED.requires_business_certificate,
  requires_mou = EXCLUDED.requires_mou,
  requires_collateral = EXCLUDED.requires_collateral,
  collateral_threshold = EXCLUDED.collateral_threshold,
  requires_group = EXCLUDED.requires_group,
  min_group_size = EXCLUDED.min_group_size,
  max_group_size = EXCLUDED.max_group_size,
  requires_deposit = EXCLUDED.requires_deposit,
  deposit_percentage = EXCLUDED.deposit_percentage,
  deleted_at = NULL,
  updated_at = now();

-- -----------------------------------------------------------------------------
-- 5) Sample Clients
-- -----------------------------------------------------------------------------
WITH creator AS (
  SELECT id
  FROM public.users
  WHERE deleted_at IS NULL
  ORDER BY CASE WHEN role IN ('super_admin', 'admin') THEN 0 ELSE 1 END, created_at
  LIMIT 1
),
seed_clients AS (
  SELECT *
  FROM (
    VALUES
      ('Dammy', 'Dada', 'dammy.dada@example.com', '+265998111001', 'Area 43, Lilongwe', 'national_id', 'ID-900001', 'Mr', 'male'),
      ('Thoko', 'Banda', 'thoko.banda@example.com', '+265998111002', 'Chilomoni, Blantyre', 'national_id', 'ID-900002', 'Ms', 'female'),
      ('Grace', 'Phiri', 'grace.phiri@example.com', '+265998111003', 'Mzuzu City, Mzuzu', 'national_id', 'ID-900003', 'Mrs', 'female'),
      ('Peter', 'Mbewe', 'peter.mbewe@example.com', '+265998111004', 'Zomba CBD, Zomba', 'national_id', 'ID-900004', 'Mr', 'male'),
      ('Ruth', 'Chirwa', 'ruth.chirwa@example.com', '+265998111005', 'Area 25, Lilongwe', 'national_id', 'ID-900005', 'Ms', 'female')
  ) AS t(first_name, last_name, email, main_phone, address, id_type, id_number, title, gender)
)
INSERT INTO public.clients (
  first_name,
  last_name,
  email,
  main_phone,
  address,
  status,
  preferred_contact_method,
  nationality,
  dependents,
  id_type,
  id_number,
  title,
  gender,
  created_by_user_id
)
SELECT
  s.first_name,
  s.last_name,
  s.email,
  s.main_phone,
  s.address,
  'active',
  'phone',
  'Malawian',
  0,
  s.id_type,
  s.id_number,
  s.title,
  s.gender,
  c.id
FROM seed_clients s
LEFT JOIN creator c ON true
WHERE NOT EXISTS (
  SELECT 1
  FROM public.clients x
  WHERE lower(x.email) = lower(s.email)
    AND x.deleted_at IS NULL
);

COMMIT;
