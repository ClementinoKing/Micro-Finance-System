-- Restrict application approval/rejection decisions to admin/super_admin only.

CREATE OR REPLACE FUNCTION public.approve_application(
  p_application_id uuid
)
RETURNS public.loan_applications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_app public.loan_applications%ROWTYPE;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.role IN ('admin', 'super_admin')
      AND u.deleted_at IS NULL
  )
  INTO v_actor_ok;

  IF NOT v_actor_ok THEN
    RAISE EXCEPTION 'User is not allowed to approve applications';
  END IF;

  UPDATE public.loan_applications
  SET
    status = 'approved',
    approved_at = NOW(),
    approved_by_user_id = v_actor,
    updated_at = NOW()
  WHERE id = p_application_id
    AND deleted_at IS NULL
    AND status = 'under_review'
    AND reviewed = true
  RETURNING * INTO v_app;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application must be under review and marked reviewed before approval';
  END IF;

  RETURN v_app;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_application(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_application(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_application_approval_actor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_actor_status text;
  v_actor_deleted_at timestamptz;
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('approved', 'rejected') AND COALESCE(OLD.status, '') <> NEW.status THEN
    IF v_actor IS NULL THEN
      RAISE EXCEPTION 'Authenticated actor required for decision';
    END IF;

    SELECT u.role, u.status, u.deleted_at
    INTO v_actor_role, v_actor_status, v_actor_deleted_at
    FROM public.users u
    WHERE u.id = v_actor;

    IF v_actor_role IS NULL
      OR v_actor_deleted_at IS NOT NULL
      OR v_actor_status <> 'active'
      OR v_actor_role NOT IN ('admin', 'super_admin') THEN
      RAISE EXCEPTION 'Only super admins and admins can approve or reject applications';
    END IF;
  END IF;

  IF NEW.status = 'approved' AND COALESCE(OLD.status, '') <> 'approved' THEN
    IF NEW.reviewed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Application must be reviewed before approval';
    END IF;

    IF NEW.approved_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'approved_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  IF NEW.status = 'rejected' AND COALESCE(OLD.status, '') <> 'rejected' THEN
    IF COALESCE(OLD.status, '') <> 'under_review' THEN
      RAISE EXCEPTION 'Only applications under review can be rejected';
    END IF;

    IF NEW.rejected_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'rejected_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_application_approval_actor ON public.loan_applications;
CREATE TRIGGER trg_enforce_application_approval_actor
BEFORE UPDATE ON public.loan_applications
FOR EACH ROW
EXECUTE FUNCTION public.enforce_application_approval_actor();
