-- Harden amortization statement link and access-log policies.
-- Restricts cross-user visibility and mutation of statement link metadata.

ALTER TABLE public.amortization_statement_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amortization_statement_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS amortization_statement_links_authenticated_select ON public.amortization_statement_links;
DROP POLICY IF EXISTS amortization_statement_links_authenticated_insert ON public.amortization_statement_links;
DROP POLICY IF EXISTS amortization_statement_links_authenticated_update ON public.amortization_statement_links;
DROP POLICY IF EXISTS amortization_statement_access_logs_authenticated_select ON public.amortization_statement_access_logs;
DROP POLICY IF EXISTS amortization_statement_access_logs_authenticated_insert ON public.amortization_statement_access_logs;

CREATE POLICY amortization_statement_links_owner_or_admin_select
  ON public.amortization_statement_links
  FOR SELECT
  TO authenticated
  USING (
    created_by_user_id = auth.uid()
    OR public.is_admin_user()
  );

CREATE POLICY amortization_statement_links_owner_insert
  ON public.amortization_statement_links
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by_user_id = auth.uid());

CREATE POLICY amortization_statement_links_owner_or_admin_update
  ON public.amortization_statement_links
  FOR UPDATE
  TO authenticated
  USING (
    created_by_user_id = auth.uid()
    OR public.is_admin_user()
  )
  WITH CHECK (
    created_by_user_id = auth.uid()
    OR public.is_admin_user()
  );

CREATE POLICY amortization_statement_access_logs_admin_select
  ON public.amortization_statement_access_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());
