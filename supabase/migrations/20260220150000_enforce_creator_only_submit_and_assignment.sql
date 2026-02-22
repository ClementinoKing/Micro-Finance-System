-- Enforce that only the creator of an application can:
-- 1) submit it (draft -> submitted)
-- 2) assign reviewer / move to under_review (submitted -> under_review)

CREATE OR REPLACE FUNCTION public.enforce_application_creator_for_submit_and_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  -- Trusted backend jobs can bypass actor checks.
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Submit action must be by creator.
  IF NEW.status = 'submitted' AND COALESCE(OLD.status, '') <> 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL OR OLD.created_by_user_id <> v_actor THEN
      RAISE EXCEPTION 'Only the creator can submit this application';
    END IF;

    IF NEW.submitted_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'submitted_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  -- Reviewer assignment transition must be by creator.
  IF NEW.status = 'under_review' AND COALESCE(OLD.status, '') = 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL OR OLD.created_by_user_id <> v_actor THEN
      RAISE EXCEPTION 'Only the creator can assign a reviewer';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_application_creator_for_submit_and_assignment ON public.loan_applications;
CREATE TRIGGER trg_enforce_application_creator_for_submit_and_assignment
BEFORE UPDATE ON public.loan_applications
FOR EACH ROW
EXECUTE FUNCTION public.enforce_application_creator_for_submit_and_assignment();
