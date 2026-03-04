-- Fix application number collisions caused by client-side generation under RLS.
-- Allocate application numbers in DB with a per-year advisory lock so numbering
-- is global and race-safe across all actors.

CREATE OR REPLACE FUNCTION public.next_application_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_year integer;
  v_next integer;
  v_prefix text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT u.role::text
  INTO v_role
  FROM public.users u
  WHERE u.id = auth.uid()
    AND u.status = 'active'
    AND u.deleted_at IS NULL
  LIMIT 1;

  IF v_role IS NULL OR v_role NOT IN ('super_admin', 'admin', 'head_of_credit', 'credit_officer') THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  v_year := EXTRACT(YEAR FROM public.get_business_date())::integer;
  v_prefix := format('APP-%s-', v_year);

  -- Serialize allocation within the same year to avoid duplicate numbers.
  PERFORM pg_advisory_xact_lock(hashtext(format('loan_applications_app_number_%s', v_year)));

  SELECT COALESCE(
    MAX((regexp_match(la.application_number, format('^APP-%s-(\d+)$', v_year)))[1]::integer),
    0
  ) + 1
  INTO v_next
  FROM public.loan_applications la
  WHERE la.application_number LIKE (v_prefix || '%');

  RETURN format('%s%s', v_prefix, lpad(v_next::text, 4, '0'));
END;
$$;

REVOKE ALL ON FUNCTION public.next_application_number() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_application_number() TO authenticated;
