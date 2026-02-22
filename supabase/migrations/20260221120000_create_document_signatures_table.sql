-- Store one active client e-signature per document for signed-download workflows.
CREATE TABLE IF NOT EXISTS public.document_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  client_full_name text NOT NULL,
  client_id_number text NULL,
  signature_data_url text NOT NULL,
  signature_hash text NOT NULL,
  captured_by_user_id uuid NULL REFERENCES public.users(id) ON DELETE SET NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_document_signatures_document_active
  ON public.document_signatures (document_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_document_signatures_signed_at_desc
  ON public.document_signatures (signed_at DESC)
  WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.set_document_signatures_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_document_signatures_set_updated_at ON public.document_signatures;
CREATE TRIGGER trg_document_signatures_set_updated_at
BEFORE UPDATE ON public.document_signatures
FOR EACH ROW
EXECUTE FUNCTION public.set_document_signatures_updated_at();

ALTER TABLE public.document_signatures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS document_signatures_authenticated_select ON public.document_signatures;
DROP POLICY IF EXISTS document_signatures_staff_write ON public.document_signatures;
DROP POLICY IF EXISTS document_signatures_staff_delete ON public.document_signatures;

CREATE POLICY document_signatures_authenticated_select
  ON public.document_signatures
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.documents d
      WHERE d.id = document_signatures.document_id
        AND d.deleted_at IS NULL
    )
  );

CREATE POLICY document_signatures_staff_write
  ON public.document_signatures
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (public.is_admin_user() OR public.is_credit_officer_user())
    AND EXISTS (
      SELECT 1
      FROM public.documents d
      WHERE d.id = document_signatures.document_id
        AND d.deleted_at IS NULL
    )
  );

CREATE POLICY document_signatures_staff_update
  ON public.document_signatures
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (
    (public.is_admin_user() OR public.is_credit_officer_user())
    AND EXISTS (
      SELECT 1
      FROM public.documents d
      WHERE d.id = document_signatures.document_id
        AND d.deleted_at IS NULL
    )
  );

CREATE POLICY document_signatures_staff_delete
  ON public.document_signatures
  FOR DELETE
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user());
