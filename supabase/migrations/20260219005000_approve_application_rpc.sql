-- Replace direct REST PATCH approval with a single DB RPC.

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
      AND u.role IN ('admin', 'super_admin', 'credit_officer')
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
    AND status IN ('submitted', 'under_review')
  RETURNING * INTO v_app;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application not found or cannot be approved in current status';
  END IF;

  RETURN v_app;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_application(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_application(uuid) TO authenticated;
