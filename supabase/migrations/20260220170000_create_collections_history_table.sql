-- Dedicated collections history table.
-- Source of truth for money collected, decoupled from frontend-derived schedule status.

CREATE TABLE IF NOT EXISTS public.collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repayment_id uuid UNIQUE REFERENCES public.repayments(id) ON DELETE CASCADE,
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  collection_date date NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount >= 0),
  principal_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (principal_amount >= 0),
  interest_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (interest_amount >= 0),
  penalty_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (penalty_amount >= 0),
  payment_state text NOT NULL DEFAULT 'full' CHECK (payment_state IN ('full', 'partial')),
  recorded_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  confirmed_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  notes text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_collections_loan_date
  ON public.collections (loan_id, collection_date DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_collections_client_date
  ON public.collections (client_id, collection_date DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_collections_date
  ON public.collections (collection_date DESC)
  WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.sync_collection_from_confirmed_repayment(p_repayment_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_repayment public.repayments%ROWTYPE;
  v_client_id uuid;
  v_collection_id uuid;
BEGIN
  SELECT r.*
  INTO v_repayment
  FROM public.repayments r
  WHERE r.id = p_repayment_id
    AND r.status = 'confirmed'
    AND r.deleted_at IS NULL;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT l.client_id
  INTO v_client_id
  FROM public.loans l
  WHERE l.id = v_repayment.loan_id
    AND l.deleted_at IS NULL;

  IF v_client_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.collections (
    repayment_id,
    loan_id,
    client_id,
    collection_date,
    amount,
    principal_amount,
    interest_amount,
    penalty_amount,
    payment_state,
    recorded_by_user_id,
    confirmed_by_user_id,
    metadata,
    deleted_at,
    updated_at
  ) VALUES (
    v_repayment.id,
    v_repayment.loan_id,
    v_client_id,
    COALESCE(v_repayment.payment_date, public.get_business_date()),
    GREATEST(0, COALESCE(v_repayment.received_amount, v_repayment.amount, 0)),
    GREATEST(0, COALESCE(v_repayment.principal_amount, 0)),
    GREATEST(0, COALESCE(v_repayment.interest_amount, 0)),
    GREATEST(0, COALESCE(v_repayment.penalty_amount, 0)),
    CASE
      WHEN COALESCE(NULLIF(trim(v_repayment.payment_state), ''), 'full') IN ('full', 'partial')
        THEN COALESCE(NULLIF(trim(v_repayment.payment_state), ''), 'full')
      ELSE 'full'
    END,
    v_repayment.recorded_by_user_id,
    v_repayment.confirmed_by_user_id,
    jsonb_build_object(
      'source', 'repayments',
      'repayment_number', v_repayment.repayment_number,
      'reference_number', v_repayment.reference_number,
      'receipt_number', v_repayment.receipt_number
    ),
    NULL,
    now()
  )
  ON CONFLICT (repayment_id)
  DO UPDATE SET
    loan_id = EXCLUDED.loan_id,
    client_id = EXCLUDED.client_id,
    collection_date = EXCLUDED.collection_date,
    amount = EXCLUDED.amount,
    principal_amount = EXCLUDED.principal_amount,
    interest_amount = EXCLUDED.interest_amount,
    penalty_amount = EXCLUDED.penalty_amount,
    payment_state = EXCLUDED.payment_state,
    recorded_by_user_id = EXCLUDED.recorded_by_user_id,
    confirmed_by_user_id = EXCLUDED.confirmed_by_user_id,
    metadata = EXCLUDED.metadata,
    deleted_at = NULL,
    updated_at = now()
  RETURNING id INTO v_collection_id;

  RETURN v_collection_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_collection_from_confirmed_repayment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_collection_from_confirmed_repayment(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_repayments_sync_collection()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.status = 'confirmed' AND NEW.deleted_at IS NULL THEN
    PERFORM public.sync_collection_from_confirmed_repayment(NEW.id);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_repayments_sync_collection ON public.repayments;
CREATE TRIGGER trg_repayments_sync_collection
AFTER INSERT OR UPDATE OF status, payment_date, amount, received_amount, principal_amount, interest_amount, penalty_amount, payment_state, deleted_at
ON public.repayments
FOR EACH ROW
EXECUTE FUNCTION public.trg_repayments_sync_collection();

-- Backfill collections from already-confirmed repayments.
INSERT INTO public.collections (
  repayment_id,
  loan_id,
  client_id,
  collection_date,
  amount,
  principal_amount,
  interest_amount,
  penalty_amount,
  payment_state,
  recorded_by_user_id,
  confirmed_by_user_id,
  metadata,
  deleted_at,
  updated_at
)
SELECT
  r.id,
  r.loan_id,
  l.client_id,
  COALESCE(r.payment_date, public.get_business_date()),
  GREATEST(0, COALESCE(r.received_amount, r.amount, 0)),
  GREATEST(0, COALESCE(r.principal_amount, 0)),
  GREATEST(0, COALESCE(r.interest_amount, 0)),
  GREATEST(0, COALESCE(r.penalty_amount, 0)),
  CASE
    WHEN COALESCE(NULLIF(trim(r.payment_state), ''), 'full') IN ('full', 'partial')
      THEN COALESCE(NULLIF(trim(r.payment_state), ''), 'full')
    ELSE 'full'
  END,
  r.recorded_by_user_id,
  r.confirmed_by_user_id,
  jsonb_build_object(
    'source', 'repayments',
    'repayment_number', r.repayment_number,
    'reference_number', r.reference_number,
    'receipt_number', r.receipt_number
  ),
  NULL,
  now()
FROM public.repayments r
JOIN public.loans l ON l.id = r.loan_id
WHERE r.status = 'confirmed'
  AND r.deleted_at IS NULL
  AND l.deleted_at IS NULL
ON CONFLICT (repayment_id)
DO UPDATE SET
  loan_id = EXCLUDED.loan_id,
  client_id = EXCLUDED.client_id,
  collection_date = EXCLUDED.collection_date,
  amount = EXCLUDED.amount,
  principal_amount = EXCLUDED.principal_amount,
  interest_amount = EXCLUDED.interest_amount,
  penalty_amount = EXCLUDED.penalty_amount,
  payment_state = EXCLUDED.payment_state,
  recorded_by_user_id = EXCLUDED.recorded_by_user_id,
  confirmed_by_user_id = EXCLUDED.confirmed_by_user_id,
  metadata = EXCLUDED.metadata,
  deleted_at = NULL,
  updated_at = now();

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS collections_authenticated_select ON public.collections;
DROP POLICY IF EXISTS collections_staff_write ON public.collections;

CREATE POLICY collections_authenticated_select
  ON public.collections
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);

CREATE POLICY collections_staff_write
  ON public.collections
  FOR ALL
  TO authenticated
  USING (public.is_admin_user() OR public.is_credit_officer_user())
  WITH CHECK (public.is_admin_user() OR public.is_credit_officer_user());
