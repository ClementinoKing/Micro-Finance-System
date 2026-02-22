-- Secure one-time upload links for external document uploads.

CREATE TABLE IF NOT EXISTS public.document_upload_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  entity_type text NOT NULL CHECK (entity_type IN ('client', 'application', 'loan')),
  entity_id uuid NOT NULL,
  application_id uuid NULL,
  document_type text NOT NULL,
  description text NULL,
  id_type text NULL,
  expiry_date date NULL,
  allowed_mime_patterns text[] NOT NULL DEFAULT ARRAY['image/*', 'application/pdf'],
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'expired', 'revoked')),
  expires_at timestamptz NOT NULL,
  max_uploads integer NOT NULL DEFAULT 1 CHECK (max_uploads > 0),
  uploads_count integer NOT NULL DEFAULT 0 CHECK (uploads_count >= 0),
  created_by_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  used_at timestamptz NULL,
  used_ip text NULL,
  used_user_agent text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_document_upload_links_status_expires
  ON public.document_upload_links (status, expires_at);

CREATE INDEX IF NOT EXISTS idx_document_upload_links_entity
  ON public.document_upload_links (entity_type, entity_id);

ALTER TABLE public.document_upload_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS document_upload_links_creator_select ON public.document_upload_links;
DROP POLICY IF EXISTS document_upload_links_creator_update ON public.document_upload_links;
DROP POLICY IF EXISTS document_upload_links_staff_insert ON public.document_upload_links;

CREATE POLICY document_upload_links_creator_select
  ON public.document_upload_links
  FOR SELECT
  TO authenticated
  USING (created_by_user_id = auth.uid());

CREATE POLICY document_upload_links_creator_update
  ON public.document_upload_links
  FOR UPDATE
  TO authenticated
  USING (created_by_user_id = auth.uid())
  WITH CHECK (created_by_user_id = auth.uid());

CREATE POLICY document_upload_links_staff_insert
  ON public.document_upload_links
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by_user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.set_document_upload_links_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_document_upload_links_set_updated_at ON public.document_upload_links;
CREATE TRIGGER trg_document_upload_links_set_updated_at
BEFORE UPDATE ON public.document_upload_links
FOR EACH ROW
EXECUTE FUNCTION public.set_document_upload_links_updated_at();
