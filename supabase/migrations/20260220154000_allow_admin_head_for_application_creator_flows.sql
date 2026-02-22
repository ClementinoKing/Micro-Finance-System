-- Allow admin/head_of_credit to perform creator-scoped application actions:
-- - submit application
-- - assign reviewer (submitted -> under_review)
-- - upload application documents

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

  -- Submit action: creator OR admin OR head_of_credit.
  IF NEW.status = 'submitted' AND COALESCE(OLD.status, '') <> 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL THEN
      RAISE EXCEPTION 'Only creator, admin, or head of credit can submit this application';
    END IF;

    IF OLD.created_by_user_id <> v_actor AND COALESCE(v_actor_role, '') NOT IN ('admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Only creator, admin, or head of credit can submit this application';
    END IF;

    IF NEW.submitted_by_user_id IS DISTINCT FROM v_actor THEN
      RAISE EXCEPTION 'submitted_by_user_id must be the current authenticated actor';
    END IF;
  END IF;

  -- Reviewer assignment: creator OR admin OR head_of_credit.
  IF NEW.status = 'under_review' AND COALESCE(OLD.status, '') = 'submitted' THEN
    IF OLD.created_by_user_id IS NULL OR v_actor IS NULL THEN
      RAISE EXCEPTION 'Only creator, admin, or head of credit can assign a reviewer';
    END IF;

    IF OLD.created_by_user_id <> v_actor AND COALESCE(v_actor_role, '') NOT IN ('admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Only creator, admin, or head of credit can assign a reviewer';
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
       AND COALESCE(v_uploaded_by_role, '') NOT IN ('admin', 'head_of_credit') THEN
      RAISE EXCEPTION 'Application document uploader must be creator, admin, or head of credit';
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
     AND COALESCE(v_actor_role, '') NOT IN ('admin', 'head_of_credit') THEN
    RAISE EXCEPTION 'Only creator, admin, or head of credit can upload application documents';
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
