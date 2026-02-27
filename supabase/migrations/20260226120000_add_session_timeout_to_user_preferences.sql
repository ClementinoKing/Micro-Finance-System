ALTER TABLE public.user_preferences
ADD COLUMN IF NOT EXISTS session_timeout_minutes integer NOT NULL DEFAULT 30;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'user_preferences_session_timeout_minutes_check'
      AND conrelid = 'public.user_preferences'::regclass
  ) THEN
    ALTER TABLE public.user_preferences
    ADD CONSTRAINT user_preferences_session_timeout_minutes_check
    CHECK (session_timeout_minutes BETWEEN 5 AND 480);
  END IF;
END
$$;

DROP FUNCTION IF EXISTS public.upsert_user_preferences(boolean, boolean);

CREATE OR REPLACE FUNCTION public.upsert_user_preferences(
  p_email_notifications boolean,
  p_whatsapp_notifications boolean,
  p_session_timeout_minutes integer
)
RETURNS public.user_preferences
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_row public.user_preferences;
  v_session_timeout_minutes integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  v_session_timeout_minutes := LEAST(GREATEST(COALESCE(p_session_timeout_minutes, 30), 5), 480);

  INSERT INTO public.user_preferences (
    user_id,
    email_notifications,
    whatsapp_notifications,
    session_timeout_minutes
  )
  VALUES (
    v_uid,
    COALESCE(p_email_notifications, true),
    COALESCE(p_whatsapp_notifications, false),
    v_session_timeout_minutes
  )
  ON CONFLICT (user_id) DO UPDATE
    SET email_notifications = EXCLUDED.email_notifications,
        whatsapp_notifications = EXCLUDED.whatsapp_notifications,
        session_timeout_minutes = EXCLUDED.session_timeout_minutes,
        updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_user_preferences(boolean, boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_user_preferences(boolean, boolean, integer) TO authenticated;
