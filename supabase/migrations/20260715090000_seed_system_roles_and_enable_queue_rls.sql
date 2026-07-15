-- Seed stable system role identifiers and close the only unprotected public table.

INSERT INTO public.roles (
  id,
  code,
  name,
  app_role,
  loan_type,
  loan_types,
  is_system,
  status
)
VALUES
  (
    '9ade04cc-cf75-4cce-8275-8251f31b9e6c',
    'super_admin',
    'Super Admin',
    'super_admin',
    NULL,
    ARRAY[]::text[],
    true,
    'active'
  ),
  (
    '3ee766d2-d192-4de8-80d0-31a7942a393a',
    'admin',
    'Admin',
    'admin',
    NULL,
    ARRAY[]::text[],
    true,
    'active'
  ),
  (
    '87f20870-7a39-47c5-bd0c-8f0d00bc185d',
    'credit_officer',
    'Credit Officer',
    'credit_officer',
    NULL,
    ARRAY[]::text[],
    true,
    'active'
  ),
  (
    '8f71a254-7fc2-43e7-8b49-77110a79fa48',
    'head_of_credit',
    'Head of Credit',
    'head_of_credit',
    NULL,
    ARRAY[]::text[],
    true,
    'active'
  )
ON CONFLICT (code) DO NOTHING;

-- This queue is written by SECURITY DEFINER triggers and processed by service-role
-- edge functions. No anon/authenticated client should read or mutate email content.
ALTER TABLE public.email_notification_queue ENABLE ROW LEVEL SECURITY;
