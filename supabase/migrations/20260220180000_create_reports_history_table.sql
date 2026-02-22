-- Dedicated generated reports history.
-- Stores metadata of generated PDF reports for audit and history views.

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code text NOT NULL,
  report_name text NOT NULL,
  category text NOT NULL CHECK (category IN ('portfolio', 'performance', 'collection', 'financial')),
  date_from date NOT NULL,
  date_to date NOT NULL,
  format text NOT NULL DEFAULT 'pdf' CHECK (format = 'pdf'),
  file_name text NOT NULL,
  generated_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT reports_date_range_check CHECK (date_from <= date_to)
);

CREATE INDEX IF NOT EXISTS idx_reports_generated_at_desc
  ON public.reports (generated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_reports_code_generated_at
  ON public.reports (report_code, generated_at DESC)
  WHERE deleted_at IS NULL;

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reports_authenticated_select ON public.reports;
DROP POLICY IF EXISTS reports_staff_insert ON public.reports;
DROP POLICY IF EXISTS reports_staff_update ON public.reports;

CREATE POLICY reports_authenticated_select
  ON public.reports
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);

CREATE POLICY reports_staff_insert
  ON public.reports
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

CREATE POLICY reports_staff_update
  ON public.reports
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());
