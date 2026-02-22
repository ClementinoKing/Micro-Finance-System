CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON public.user_roles(role_id);

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_roles_authenticated_select ON public.user_roles;
DROP POLICY IF EXISTS user_roles_admin_write ON public.user_roles;

CREATE POLICY user_roles_authenticated_select
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY user_roles_admin_write
  ON public.user_roles
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

INSERT INTO public.user_roles (user_id, role_id)
SELECT u.id, u.role_id
FROM public.users u
WHERE u.role_id IS NOT NULL
ON CONFLICT (user_id, role_id) DO NOTHING;
