-- Fix 403 on vw_par30_secure for authenticated clients.
-- Previous hardening set SECURITY INVOKER, which requires direct SELECT on mv_par30.
-- Keep mv_par30 private and expose only role-filtered rows via a definer-context view.

REVOKE ALL ON TABLE public.mv_par30 FROM PUBLIC;
REVOKE ALL ON TABLE public.mv_par30 FROM anon;
REVOKE ALL ON TABLE public.mv_par30 FROM authenticated;

DROP VIEW IF EXISTS public.vw_par30_secure;
CREATE VIEW public.vw_par30_secure
WITH (security_barrier = true) AS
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
