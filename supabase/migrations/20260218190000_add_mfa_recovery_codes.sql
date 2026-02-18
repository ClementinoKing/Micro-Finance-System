-- Add per-user MFA backup recovery codes and RPC helpers.

CREATE TABLE IF NOT EXISTS public.user_mfa_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  replaced_at TIMESTAMPTZ NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_mfa_recovery_codes_active_unique
  ON public.user_mfa_recovery_codes (user_id, code_hash)
  WHERE used_at IS NULL AND replaced_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_mfa_recovery_codes_user_active
  ON public.user_mfa_recovery_codes (user_id)
  WHERE used_at IS NULL AND replaced_at IS NULL;

ALTER TABLE public.user_mfa_recovery_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own recovery codes" ON public.user_mfa_recovery_codes;
CREATE POLICY "Users can manage own recovery codes"
ON public.user_mfa_recovery_codes
FOR ALL
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.replace_mfa_recovery_codes(p_code_hashes TEXT[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF p_code_hashes IS NULL OR array_length(p_code_hashes, 1) IS NULL OR array_length(p_code_hashes, 1) = 0 THEN
    RAISE EXCEPTION 'Recovery code hashes are required';
  END IF;

  UPDATE public.user_mfa_recovery_codes
  SET replaced_at = now()
  WHERE user_id = auth.uid()
    AND used_at IS NULL
    AND replaced_at IS NULL;

  INSERT INTO public.user_mfa_recovery_codes (user_id, code_hash)
  SELECT auth.uid(), unnest(p_code_hashes);
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_mfa_recovery_code(p_code_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT id
  INTO v_row_id
  FROM public.user_mfa_recovery_codes
  WHERE user_id = auth.uid()
    AND code_hash = p_code_hash
    AND used_at IS NULL
    AND replaced_at IS NULL
  LIMIT 1;

  IF v_row_id IS NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.user_mfa_recovery_codes
  SET used_at = now()
  WHERE id = v_row_id;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_mfa_recovery_codes()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  UPDATE public.user_mfa_recovery_codes
  SET replaced_at = now()
  WHERE user_id = auth.uid()
    AND used_at IS NULL
    AND replaced_at IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.replace_mfa_recovery_codes(TEXT[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_mfa_recovery_code(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.clear_mfa_recovery_codes() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.replace_mfa_recovery_codes(TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_mfa_recovery_code(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_mfa_recovery_codes() TO authenticated;
