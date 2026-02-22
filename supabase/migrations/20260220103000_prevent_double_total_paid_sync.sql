-- Ensure repayment confirmation applies loan sync exactly once.
-- Standardize on trigger-driven sync and remove direct sync call in confirm RPC.

ALTER TABLE public.repayments
ADD COLUMN IF NOT EXISTS loan_sync_applied_at timestamptz;

-- Drop all existing non-internal repayment sync triggers to avoid duplicate handlers.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT t.tgname
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'repayments'
      AND NOT t.tgisinternal
      AND (
        t.tgname ILIKE '%repayment%confirm%sync%'
        OR t.tgname = 'trg_sync_loan_on_repayment_confirmed'
      )
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.repayments', r.tgname);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.on_repayment_confirmed_sync_loan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'confirmed' AND (OLD.status IS DISTINCT FROM NEW.status) THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_loan_on_repayment_confirmed
AFTER INSERT OR UPDATE OF status
ON public.repayments
FOR EACH ROW
EXECUTE FUNCTION public.on_repayment_confirmed_sync_loan();

CREATE OR REPLACE FUNCTION public.confirm_repayment(
  p_repayment_id uuid
)
RETURNS public.repayments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_ok boolean := false;
  v_repayment public.repayments%ROWTYPE;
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
    RAISE EXCEPTION 'User is not allowed to confirm repayments';
  END IF;

  UPDATE public.repayments
  SET
    status = 'confirmed',
    confirmed_by_user_id = v_actor,
    updated_at = NOW()
  WHERE id = p_repayment_id
    AND deleted_at IS NULL
    AND status <> 'confirmed'
  RETURNING * INTO v_repayment;

  IF NOT FOUND THEN
    SELECT *
    INTO v_repayment
    FROM public.repayments r
    WHERE r.id = p_repayment_id
      AND r.deleted_at IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Repayment not found';
    END IF;
  END IF;

  RETURN v_repayment;
END;
$$;

REVOKE ALL ON FUNCTION public.on_repayment_confirmed_sync_loan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.on_repayment_confirmed_sync_loan() TO authenticated;

REVOKE ALL ON FUNCTION public.confirm_repayment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_repayment(uuid) TO authenticated;
