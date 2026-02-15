-- Allow admins/super_admins to create users rows.

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can insert users" ON public.users;
CREATE POLICY "Admins can insert users"
ON public.users
FOR INSERT
WITH CHECK (
  public.is_admin_user()
);

