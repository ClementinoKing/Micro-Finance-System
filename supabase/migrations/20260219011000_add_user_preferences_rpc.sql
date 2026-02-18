-- Reliable preference read/write API for authenticated users.
-- Uses auth.uid() and security definer to avoid client-side RLS/grant edge cases.

CREATE OR REPLACE FUNCTION public.upsert_user_preferences(
  p_email_notifications boolean,
  p_whatsapp_notifications boolean
)
RETURNS public.user_preferences
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_row public.user_preferences;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO public.user_preferences (
    user_id,
    email_notifications,
    whatsapp_notifications
  )
  VALUES (
    v_uid,
    COALESCE(p_email_notifications, true),
    COALESCE(p_whatsapp_notifications, false)
  )
  ON CONFLICT (user_id) DO UPDATE
    SET email_notifications = EXCLUDED.email_notifications,
        whatsapp_notifications = EXCLUDED.whatsapp_notifications,
        updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_preferences()
RETURNS public.user_preferences
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_row public.user_preferences;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT *
  INTO v_row
  FROM public.user_preferences
  WHERE user_id = v_uid;

  IF v_row.user_id IS NULL THEN
    INSERT INTO public.user_preferences (user_id)
    VALUES (v_uid)
    RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_user_preferences(boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_user_preferences(boolean, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.get_user_preferences() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_preferences() TO authenticated;
