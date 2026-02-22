ALTER TABLE public.roles
ADD COLUMN IF NOT EXISTS loan_types text[] NOT NULL DEFAULT '{}';

UPDATE public.roles
SET loan_types = CASE
  WHEN loan_type IS NULL THEN '{}'
  ELSE ARRAY[loan_type]
END
WHERE loan_types = '{}'::text[];
