-- Enforce one active (not soft-deleted) loan per application.
-- Also soft-delete duplicate historical rows before adding unique index.

WITH ranked AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY application_id
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM public.loans
  WHERE deleted_at IS NULL
    AND application_id IS NOT NULL
)
UPDATE public.loans l
SET
  deleted_at = NOW(),
  updated_at = NOW(),
  internal_notes = concat_ws(E'\n', nullif(l.internal_notes, ''), 'Auto-soft-deleted duplicate loan record for same application_id')
FROM ranked r
WHERE l.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS ux_loans_application_id_active
  ON public.loans (application_id)
  WHERE deleted_at IS NULL;
