-- Allow admins/super_admins to update and soft-delete users.

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can update users" ON public.users;
CREATE POLICY "Admins can update users"
ON public.users
FOR UPDATE
USING (
  public.is_admin_user()
)
WITH CHECK (
  public.is_admin_user()
);

