CREATE TABLE IF NOT EXISTS public.review_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.loan_applications(id) ON DELETE CASCADE,
  reviewer_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  assigned_by_user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'reassigned', 'cancelled')),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL,
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_review_assignments_application_active
  ON public.review_assignments(application_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_review_assignments_reviewer_status
  ON public.review_assignments(reviewer_user_id, status, assigned_at DESC);

CREATE INDEX IF NOT EXISTS idx_review_assignments_application_status
  ON public.review_assignments(application_id, status, assigned_at DESC);

ALTER TABLE public.review_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS review_assignments_authenticated_select ON public.review_assignments;
DROP POLICY IF EXISTS review_assignments_staff_write ON public.review_assignments;

CREATE POLICY review_assignments_authenticated_select
  ON public.review_assignments
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY review_assignments_staff_write
  ON public.review_assignments
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());

CREATE OR REPLACE FUNCTION public.set_review_assignments_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_review_assignments_set_updated_at ON public.review_assignments;
CREATE TRIGGER trg_review_assignments_set_updated_at
BEFORE UPDATE ON public.review_assignments
FOR EACH ROW
EXECUTE FUNCTION public.set_review_assignments_updated_at();

INSERT INTO public.review_assignments (
  application_id,
  reviewer_user_id,
  assigned_by_user_id,
  status,
  assigned_at,
  completed_at,
  notes
)
SELECT
  la.id,
  la.reviewed_by_user_id,
  la.created_by_user_id,
  CASE
    WHEN la.status = 'under_review' AND COALESCE(la.reviewed, false) = false THEN 'active'
    WHEN la.status = 'cancelled' THEN 'cancelled'
    ELSE 'completed'
  END AS status,
  COALESCE(la.reviewed_at, la.updated_at, la.created_at, now()) AS assigned_at,
  CASE
    WHEN la.status = 'under_review' AND COALESCE(la.reviewed, false) = false THEN NULL
    ELSE COALESCE(la.updated_at, now())
  END AS completed_at,
  'Backfilled from loan_applications.reviewed_by_user_id' AS notes
FROM public.loan_applications la
WHERE la.deleted_at IS NULL
  AND la.reviewed_by_user_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.review_assignments ra
    WHERE ra.application_id = la.id
  );
