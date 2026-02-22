-- Harden views flagged as unrestricted in Studio.
-- Views do not support RLS directly, so use SECURITY INVOKER + strict grants.

-- Keep materialized view private; only expose via secured view.
REVOKE ALL ON TABLE public.mv_par30 FROM PUBLIC;
REVOKE ALL ON TABLE public.mv_par30 FROM anon;
REVOKE ALL ON TABLE public.mv_par30 FROM authenticated;

DROP VIEW IF EXISTS public.simulation_state;
CREATE VIEW public.simulation_state
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  COALESCE(
    (
      SELECT LOWER(setting_value) IN ('true', '1', 'yes', 'on')
      FROM public.simulation_settings
      WHERE setting_key = 'simulation.enabled'
      LIMIT 1
    ),
    false
  ) AS enabled,
  COALESCE(
    (
      SELECT setting_value::date
      FROM public.simulation_settings
      WHERE setting_key = 'simulation.current_business_date'
      LIMIT 1
    ),
    CURRENT_DATE
  ) AS current_business_date,
  (
    SELECT setting_value::timestamptz
    FROM public.simulation_settings
    WHERE setting_key = 'simulation.last_advanced_at'
    LIMIT 1
  ) AS last_advanced_at,
  COALESCE(
    (
      SELECT setting_value::int
      FROM public.simulation_settings
      WHERE setting_key = 'simulation.version'
      LIMIT 1
    ),
    1
  ) AS version;

REVOKE ALL ON TABLE public.simulation_state FROM PUBLIC;
REVOKE ALL ON TABLE public.simulation_state FROM anon;
GRANT SELECT ON TABLE public.simulation_state TO authenticated;

DROP VIEW IF EXISTS public.vw_par30_secure;
CREATE VIEW public.vw_par30_secure
WITH (security_invoker = true, security_barrier = true) AS
SELECT m.*
FROM public.mv_par30 m
WHERE (
  public.is_admin_user()
  OR (
    public.is_credit_officer_user()
    AND EXISTS (
      SELECT 1
      FROM public.loans l
      WHERE l.id = m.loan_id
        AND l.deleted_at IS NULL
    )
  )
);

REVOKE ALL ON TABLE public.vw_par30_secure FROM PUBLIC;
REVOKE ALL ON TABLE public.vw_par30_secure FROM anon;
GRANT SELECT ON TABLE public.vw_par30_secure TO authenticated;
