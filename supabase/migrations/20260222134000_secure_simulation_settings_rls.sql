-- Secure simulation settings table (was unrestricted)
-- Note: RLS applies to tables. Views like simulation_state / vw_par30_secure
-- are secured via their SQL definitions and explicit GRANT/REVOKE.

ALTER TABLE IF EXISTS public.simulation_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS simulation_settings_select_admin_or_public ON public.simulation_settings;
DROP POLICY IF EXISTS simulation_settings_admin_write ON public.simulation_settings;

-- Allow reading simulation settings only for admins (or explicit public keys).
CREATE POLICY simulation_settings_select_admin_or_public
  ON public.simulation_settings
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user() OR is_public = true);

-- Only admins can create/update/delete simulation settings.
CREATE POLICY simulation_settings_admin_write
  ON public.simulation_settings
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

REVOKE ALL ON TABLE public.simulation_settings FROM PUBLIC;
REVOKE ALL ON TABLE public.simulation_settings FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.simulation_settings TO authenticated;
