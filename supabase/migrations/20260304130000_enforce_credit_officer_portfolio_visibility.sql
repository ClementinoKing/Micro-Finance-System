-- Enforce product-specialization portfolio visibility for credit officers.
-- Admin/super_admin/head_of_credit retain full visibility.

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.role::text
  FROM public.users u
  WHERE u.id = auth.uid()
    AND u.status = 'active'
    AND u.deleted_at IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;

CREATE OR REPLACE FUNCTION public.current_user_credit_officer_loan_type()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.credit_officer_loan_type::text
  FROM public.users u
  WHERE u.id = auth.uid()
    AND u.status = 'active'
    AND u.deleted_at IS NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_user_credit_officer_loan_type() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_credit_officer_loan_type() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_credit_officer_only_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = auth.uid()
      AND u.role = 'credit_officer'
      AND u.status = 'active'
      AND u.deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_credit_officer_only_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_credit_officer_only_user() TO authenticated;

CREATE OR REPLACE FUNCTION public.can_credit_officer_access_product(p_type text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.is_credit_officer_only_user() THEN COALESCE(p_type, '') = COALESCE(public.current_user_credit_officer_loan_type(), '')
    ELSE true
  END;
$$;

REVOKE ALL ON FUNCTION public.can_credit_officer_access_product(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_credit_officer_access_product(text) TO authenticated;

-- clients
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
        )
      )
    )
  );

-- loan_applications
ALTER TABLE public.loan_applications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loan_applications_authenticated_select ON public.loan_applications;
DROP POLICY IF EXISTS loan_applications_staff_select ON public.loan_applications;

CREATE POLICY loan_applications_staff_select
  ON public.loan_applications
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
          OR EXISTS (
            SELECT 1
            FROM public.loan_products lp
            WHERE lp.id = loan_applications.product_id
              AND public.can_credit_officer_access_product(lp.type)
          )
        )
      )
    )
  );

-- loans
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loans_authenticated_select ON public.loans;

CREATE POLICY loans_authenticated_select
  ON public.loans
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
          OR EXISTS (
            SELECT 1
            FROM public.loan_products lp
            WHERE lp.id = loans.product_id
              AND public.can_credit_officer_access_product(lp.type)
          )
        )
      )
    )
  );

-- repayments
ALTER TABLE public.repayments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS repayments_authenticated_select ON public.repayments;

CREATE POLICY repayments_authenticated_select
  ON public.repayments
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
          OR EXISTS (
            SELECT 1
            FROM public.loans l
            JOIN public.loan_products lp ON lp.id = l.product_id
            WHERE l.id = repayments.loan_id
              AND l.deleted_at IS NULL
              AND public.can_credit_officer_access_product(lp.type)
          )
        )
      )
    )
  );

-- repayment_schedules
ALTER TABLE public.repayment_schedules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS repayment_schedules_authenticated_select ON public.repayment_schedules;

CREATE POLICY repayment_schedules_authenticated_select
  ON public.repayment_schedules
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_user()
    OR (
      public.is_credit_officer_user()
      AND (
        NOT public.is_credit_officer_only_user()
        OR EXISTS (
          SELECT 1
          FROM public.loans l
          JOIN public.loan_products lp ON lp.id = l.product_id
          WHERE l.id = repayment_schedules.loan_id
            AND l.deleted_at IS NULL
            AND public.can_credit_officer_access_product(lp.type)
        )
      )
    )
  );

-- collections
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS collections_authenticated_select ON public.collections;

CREATE POLICY collections_authenticated_select
  ON public.collections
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
          OR EXISTS (
            SELECT 1
            FROM public.loans l
            JOIN public.loan_products lp ON lp.id = l.product_id
            WHERE l.id = collections.loan_id
              AND l.deleted_at IS NULL
              AND public.can_credit_officer_access_product(lp.type)
          )
        )
      )
    )
  );

-- collection_case_states
ALTER TABLE public.collection_case_states ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS collection_case_states_authenticated_select ON public.collection_case_states;

CREATE POLICY collection_case_states_authenticated_select
  ON public.collection_case_states
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin_user()
    OR (
      public.is_credit_officer_user()
      AND (
        NOT public.is_credit_officer_only_user()
        OR EXISTS (
          SELECT 1
          FROM public.loans l
          JOIN public.loan_products lp ON lp.id = l.product_id
          WHERE l.id = collection_case_states.loan_id
            AND l.deleted_at IS NULL
            AND public.can_credit_officer_access_product(lp.type)
        )
      )
    )
  );
