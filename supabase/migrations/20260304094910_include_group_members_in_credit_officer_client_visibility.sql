-- Include group member clients in credit officer portfolio client visibility.
-- Group members are linked via group_members.national_id to clients.id_number.

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS clients_authenticated_select ON public.clients;

CREATE POLICY clients_authenticated_select
  ON public.clients
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      public.is_admin_user()
      OR (
        public.is_credit_officer_user()
        AND (
          NOT public.is_credit_officer_only_user()
          OR created_by_user_id = auth.uid()
          OR EXISTS (
            SELECT 1
            FROM public.loan_applications la
            JOIN public.loan_products lp ON lp.id = la.product_id
            WHERE la.client_id = clients.id
              AND la.deleted_at IS NULL
              AND public.can_credit_officer_access_product(lp.type)
          )
          OR EXISTS (
            SELECT 1
            FROM public.loans l
            JOIN public.loan_products lp ON lp.id = l.product_id
            WHERE l.client_id = clients.id
              AND l.deleted_at IS NULL
              AND public.can_credit_officer_access_product(lp.type)
          )
          OR EXISTS (
            SELECT 1
            FROM public.group_members gm
            JOIN public.loan_applications la ON la.id = gm.application_id
            JOIN public.loan_products lp ON lp.id = la.product_id
            WHERE la.deleted_at IS NULL
              AND public.can_credit_officer_access_product(lp.type)
              AND upper(regexp_replace(COALESCE(gm.national_id, ''), '\s+', '', 'g'))
                = upper(regexp_replace(COALESCE(clients.id_number, ''), '\s+', '', 'g'))
          )
        )
      )
    )
  );
