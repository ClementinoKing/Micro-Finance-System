-- Create secure amortization statement link tables and policies

CREATE TABLE IF NOT EXISTS public.amortization_statement_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ NULL,
  revoked_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  last_accessed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.amortization_statement_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id UUID NOT NULL REFERENCES public.amortization_statement_links(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'pdf_download', 'revoked', 'expired_attempt', 'invalid_attempt')),
  ip TEXT NULL,
  user_agent TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_amortization_statement_links_token_hash
  ON public.amortization_statement_links(token_hash);

CREATE INDEX IF NOT EXISTS idx_amortization_statement_links_loan_client_created_at
  ON public.amortization_statement_links(loan_id, client_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_amortization_statement_links_active_expiry
  ON public.amortization_statement_links(expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_amortization_statement_access_logs_link_created_at
  ON public.amortization_statement_access_logs(link_id, created_at DESC);

ALTER TABLE public.amortization_statement_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amortization_statement_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS amortization_statement_links_authenticated_select ON public.amortization_statement_links;
CREATE POLICY amortization_statement_links_authenticated_select
  ON public.amortization_statement_links
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS amortization_statement_links_authenticated_insert ON public.amortization_statement_links;
CREATE POLICY amortization_statement_links_authenticated_insert
  ON public.amortization_statement_links
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by_user_id = auth.uid());

DROP POLICY IF EXISTS amortization_statement_links_authenticated_update ON public.amortization_statement_links;
CREATE POLICY amortization_statement_links_authenticated_update
  ON public.amortization_statement_links
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS amortization_statement_access_logs_authenticated_select ON public.amortization_statement_access_logs;
CREATE POLICY amortization_statement_access_logs_authenticated_select
  ON public.amortization_statement_access_logs
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS amortization_statement_access_logs_authenticated_insert ON public.amortization_statement_access_logs;
CREATE POLICY amortization_statement_access_logs_authenticated_insert
  ON public.amortization_statement_access_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (true);
