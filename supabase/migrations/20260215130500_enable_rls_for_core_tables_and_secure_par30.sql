-- Enable/repair RLS coverage for core operational tables.
-- Note: PostgreSQL does not support RLS on materialized views; mv_par30 is secured via grants + a filtered view.

-- Helper role check for credit officers (idempotent)
CREATE OR REPLACE FUNCTION public.is_credit_officer_user()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'credit_officer'
      AND u.status = 'active'
      AND u.deleted_at IS NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_credit_officer_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_credit_officer_user() TO authenticated;

-- clients
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS clients_authenticated_select ON public.clients;
DROP POLICY IF EXISTS clients_staff_insert ON public.clients;
DROP POLICY IF EXISTS clients_staff_update ON public.clients;
CREATE POLICY clients_authenticated_select
  ON public.clients
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY clients_staff_insert
  ON public.clients
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());
CREATE POLICY clients_staff_update
  ON public.clients
  FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.is_admin_user()
      OR (public.is_credit_officer_user() AND created_by_user_id = auth.uid())
    )
  )
  WITH CHECK (
    public.is_admin_user()
    OR (public.is_credit_officer_user() AND created_by_user_id = auth.uid())
  );

-- collection_case_actions
ALTER TABLE public.collection_case_actions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS collection_case_actions_authenticated_select ON public.collection_case_actions;
DROP POLICY IF EXISTS collection_case_actions_staff_write ON public.collection_case_actions;
CREATE POLICY collection_case_actions_authenticated_select
  ON public.collection_case_actions
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY collection_case_actions_staff_write
  ON public.collection_case_actions
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- loan_application_status_history
ALTER TABLE public.loan_application_status_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loan_application_status_history_authenticated_select ON public.loan_application_status_history;
DROP POLICY IF EXISTS loan_application_status_history_staff_insert ON public.loan_application_status_history;
CREATE POLICY loan_application_status_history_authenticated_select
  ON public.loan_application_status_history
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY loan_application_status_history_staff_insert
  ON public.loan_application_status_history
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- loan_applications
ALTER TABLE public.loan_applications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loan_applications_authenticated_select ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_authenticated_insert ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_owner_update ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_staff_update ON public.loan_applications;
CREATE POLICY loan_applications_authenticated_select
  ON public.loan_applications
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY loan_applications_authenticated_insert
  ON public.loan_applications
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY loan_applications_owner_update
  ON public.loan_applications
  FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND submitted_by_user_id = auth.uid()
  )
  WITH CHECK (
    deleted_at IS NULL
    AND submitted_by_user_id = auth.uid()
  );
CREATE POLICY loan_applications_staff_update
  ON public.loan_applications
  FOR UPDATE
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (public.is_admin_user() OR public.is_credit_officer_user())
  )
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- loan_extension_requests
ALTER TABLE public.loan_extension_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loan_extension_requests_authenticated_select ON public.loan_extension_requests;
DROP POLICY IF EXISTS loan_extension_requests_authenticated_insert ON public.loan_extension_requests;
DROP POLICY IF EXISTS loan_extension_requests_staff_update ON public.loan_extension_requests;
CREATE POLICY loan_extension_requests_authenticated_select
  ON public.loan_extension_requests
  FOR SELECT
  TO authenticated
  USING (true);
CREATE POLICY loan_extension_requests_authenticated_insert
  ON public.loan_extension_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY loan_extension_requests_staff_update
  ON public.loan_extension_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

-- loan_products
ALTER TABLE public.loan_products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loan_products_authenticated_select ON public.loan_products;
DROP POLICY IF EXISTS loan_products_admin_write ON public.loan_products;
CREATE POLICY loan_products_authenticated_select
  ON public.loan_products
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);
CREATE POLICY loan_products_admin_write
  ON public.loan_products
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- mv_par30 (materialized view): no RLS support in Postgres.
-- Lock base matview access and expose a filtered secure view.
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
