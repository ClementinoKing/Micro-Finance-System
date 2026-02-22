-- Ensure super_admin has full administrative control across application approval,
-- reviewer assignment, and creator-scoped document upload flows.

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
      AND u.role IN ('admin', 'super_admin', 'head_of_credit')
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

  IF NEW.status = 'approved' AND COALESCE(OLD.status, '') <> 'approved' THEN
    IF NEW.reviewed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Application must be reviewed before approval';
    END IF;

    IF auth.role() = 'service_role' THEN
      RETURN NEW;
    END IF;

    IF v_actor IS NULL THEN
      RAISE EXCEPTION 'Authenticated actor required for approval';
    END IF;

    SELECT u.role, u.status, u.deleted_at
    INTO v_actor_role, v_actor_status, v_actor_deleted_at
    FROM public.users u
    WHERE u.id = v_actor;

    IF v_actor_role IS NULL
      OR v_actor_deleted_at IS NOT NULL
      OR v_actor_status <> 'active'
      OR v_actor_role NOT IN ('admin', 'super_admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Only super admins, admins, and head of credit can approve applications';
    END IF;

    IF NEW.approved_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'approved_by_user_id must be the current authenticated actor';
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

CREATE OR REPLACE FUNCTION public.enforce_application_creator_for_submit_and_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text;
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF v_actor IS NOT NULL THEN
    SELECT u.role
    INTO v_actor_role
    FROM public.users u
    WHERE u.id = v_actor
      AND u.status = 'active'
      AND u.deleted_at IS NULL;
  END IF;

  -- Submit action: creator OR super_admin OR admin OR head_of_credit.
  IF NEW.status = 'submitted' AND COALESCE(OLD.status, '') <> 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can submit this application';
    END IF;

    IF OLD.created_by_user_id <> v_actor
       AND COALESCE(v_actor_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can submit this application';
    END IF;

    IF NEW.submitted_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'submitted_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  -- Reviewer assignment: creator OR super_admin OR admin OR head_of_credit.
  IF NEW.status = 'under_review' AND COALESCE(OLD.status, '') = 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can assign a reviewer';
    END IF;

    IF OLD.created_by_user_id <> v_actor
       AND COALESCE(v_actor_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can assign a reviewer';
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

CREATE OR REPLACE FUNCTION public.enforce_application_document_uploader_is_creator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_application_id uuid;
  v_application_creator uuid;
  v_uploaded_by_role text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;

  IF NEW.entity_type <> 'application' THEN
    RETURN NEW;
  END IF;

  BEGIN
    v_application_id := NEW.entity_id::uuid;
  EXCEPTION
    WHEN others THEN
      RAISE EXCEPTION 'Invalid application id for application document';
  END;

  SELECT la.created_by_user_id
  INTO v_application_creator
  FROM public.loan_applications la
  WHERE la.id = v_application_id
    AND la.deleted_at IS NULL;

  IF v_application_creator IS NULL THEN
    RAISE EXCEPTION 'Application not found for document upload';
  END IF;

  IF auth.role() = 'service_role' THEN
    IF NEW.uploaded_by_user_id IS NULL THEN
      RAISE EXCEPTION 'uploaded_by_user_id is required for service role application uploads';
    END IF;

    SELECT u.role
    INTO v_uploaded_by_role
    FROM public.users u
    WHERE u.id = NEW.uploaded_by_user_id
      AND u.status = 'active'
      AND u.deleted_at IS NULL;

    IF NEW.uploaded_by_user_id <> v_application_creator
       AND COALESCE(v_uploaded_by_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Application document uploader must be creator, super admin, admin, or head of credit';
    END IF;
    RETURN NEW;
  END IF;

  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authenticated actor required for application document upload';
  END IF;

  SELECT u.role
  INTO v_actor_role
  FROM public.users u
  WHERE u.id = v_actor
    AND u.status = 'active'
    AND u.deleted_at IS NULL;

  IF v_actor <> v_application_creator
     AND COALESCE(v_actor_role, '') NOT IN ('super_admin', 'admin', 'head_of_credit') THEN
    RAISE EXCEPTION 'Only creator, super admin, admin, or head of credit can upload application documents';
  END IF;

  IF NEW.uploaded_by_user_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'uploaded_by_user_id must be the current authenticated actor';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_application_document_uploader_is_creator ON public.documents;
CREATE TRIGGER trg_enforce_application_document_uploader_is_creator
BEFORE INSERT ON public.documents
FOR EACH ROW
EXECUTE FUNCTION public.enforce_application_document_uploader_is_creator();
