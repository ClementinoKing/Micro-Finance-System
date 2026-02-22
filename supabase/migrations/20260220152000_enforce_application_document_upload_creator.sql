-- Enforce creator-only application document uploads.
-- Applies to direct inserts and edge-function inserts.

CREATE OR REPLACE FUNCTION public.enforce_application_document_uploader_is_creator()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_application_id uuid;
  v_application_creator uuid;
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

  -- Service role path is used by secure-link uploads.
  IF auth.role() = 'service_role' THEN
    IF NEW.uploaded_by_user_id IS DISTINCT FROM v_application_creator THEN
      RAISE EXCEPTION 'Application document uploaded_by_user_id must match application creator';
    END IF;
    RETURN NEW;
  END IF;

  IF v_actor IS NULL OR v_actor <> v_application_creator THEN
    RAISE EXCEPTION 'Only the application creator can upload documents';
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
