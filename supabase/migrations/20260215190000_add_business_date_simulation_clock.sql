-- Business date simulation clock (staging-safe via edge function gate)
-- Provides:
-- 1) get_business_date()
-- 2) advance_business_days()
-- 3) simulation_job_runs ledger
-- 4) simulation_state helper view
-- 5) mv_par30 rebuilt to use get_business_date()

-- Dedicated simulation config storage (do not depend on generic settings table)
CREATE TABLE IF NOT EXISTS public.simulation_settings (
  setting_key text PRIMARY KEY,
  setting_value text,
  setting_type text NOT NULL DEFAULT 'string',
  category text NOT NULL DEFAULT 'simulation',
  description text,
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed required simulation settings keys (idempotent)
INSERT INTO public.simulation_settings (setting_key, setting_value, setting_type, category, description, is_public)
VALUES
  ('simulation.enabled', 'false', 'boolean', 'simulation', 'Enable business-date simulation mode', false),
  ('simulation.current_business_date', CURRENT_DATE::text, 'string', 'simulation', 'Current simulated business date (YYYY-MM-DD)', false),
  ('simulation.last_advanced_at', NULL, 'string', 'simulation', 'Last timestamp simulation was advanced', false),
  ('simulation.version', '1', 'number', 'simulation', 'Simulation config schema version', false)
ON CONFLICT (setting_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_business_date()
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  simulation_enabled_raw text;
  simulation_enabled boolean := false;
  simulation_date_raw text;
  simulation_date date;
BEGIN
  SELECT setting_value
  INTO simulation_enabled_raw
  FROM public.simulation_settings
  WHERE setting_key = 'simulation.enabled'
  LIMIT 1;

  simulation_enabled := COALESCE(LOWER(simulation_enabled_raw), 'false') IN ('true', '1', 'yes', 'on');

  IF simulation_enabled THEN
    SELECT setting_value
    INTO simulation_date_raw
    FROM public.simulation_settings
    WHERE setting_key = 'simulation.current_business_date'
    LIMIT 1;

    BEGIN
      simulation_date := simulation_date_raw::date;
    EXCEPTION WHEN others THEN
      simulation_date := CURRENT_DATE;
    END;

    RETURN COALESCE(simulation_date, CURRENT_DATE);
  END IF;

  RETURN CURRENT_DATE;
END;
$$;

REVOKE ALL ON FUNCTION public.get_business_date() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_business_date() TO authenticated;

CREATE OR REPLACE FUNCTION public.advance_business_days(p_days integer DEFAULT 1)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  business_date date;
  i integer;
BEGIN
  IF p_days IS NULL OR p_days < 1 THEN
    RAISE EXCEPTION 'p_days must be >= 1';
  END IF;

  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can advance simulation business date';
  END IF;

  business_date := public.get_business_date();

  FOR i IN 1..p_days LOOP
    business_date := business_date + 1;
    WHILE EXTRACT(DOW FROM business_date) = 0 LOOP
      business_date := business_date + 1;
    END LOOP;
  END LOOP;

  INSERT INTO public.simulation_settings (setting_key, setting_value, setting_type, category, description, is_public, updated_at)
  VALUES
    ('simulation.enabled', 'true', 'boolean', 'simulation', 'Enable business-date simulation mode', false, NOW()),
    ('simulation.current_business_date', business_date::text, 'string', 'simulation', 'Current simulated business date (YYYY-MM-DD)', false, NOW()),
    ('simulation.last_advanced_at', NOW()::text, 'string', 'simulation', 'Last timestamp simulation was advanced', false, NOW())
  ON CONFLICT (setting_key)
  DO UPDATE SET
    setting_value = EXCLUDED.setting_value,
    updated_at = NOW();

  RETURN business_date;
END;
$$;

REVOKE ALL ON FUNCTION public.advance_business_days(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.advance_business_days(integer) TO authenticated;

CREATE TABLE IF NOT EXISTS public.simulation_job_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sim_date date NOT NULL,
  job_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('running', 'success', 'failed', 'skipped')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT simulation_job_runs_sim_date_job_name_key UNIQUE (sim_date, job_name)
);

CREATE INDEX IF NOT EXISTS idx_simulation_job_runs_sim_date ON public.simulation_job_runs(sim_date);
CREATE INDEX IF NOT EXISTS idx_simulation_job_runs_job_name ON public.simulation_job_runs(job_name);

ALTER TABLE public.simulation_job_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS simulation_job_runs_admin_select ON public.simulation_job_runs;
DROP POLICY IF EXISTS simulation_job_runs_admin_write ON public.simulation_job_runs;

CREATE POLICY simulation_job_runs_admin_select
  ON public.simulation_job_runs
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());

CREATE POLICY simulation_job_runs_admin_write
  ON public.simulation_job_runs
  FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP VIEW IF EXISTS public.simulation_state;
CREATE VIEW public.simulation_state
WITH (security_barrier = true) AS
SELECT
  COALESCE(
    (SELECT LOWER(setting_value) IN ('true', '1', 'yes', 'on') FROM public.simulation_settings WHERE setting_key = 'simulation.enabled' LIMIT 1),
    false
  ) AS enabled,
  COALESCE(
    (SELECT setting_value::date FROM public.simulation_settings WHERE setting_key = 'simulation.current_business_date' LIMIT 1),
    CURRENT_DATE
  ) AS current_business_date,
  (SELECT setting_value::timestamptz FROM public.simulation_settings WHERE setting_key = 'simulation.last_advanced_at' LIMIT 1) AS last_advanced_at,
  COALESCE(
    (SELECT setting_value::int FROM public.simulation_settings WHERE setting_key = 'simulation.version' LIMIT 1),
    1
  ) AS version;

REVOKE ALL ON TABLE public.simulation_state FROM PUBLIC;
REVOKE ALL ON TABLE public.simulation_state FROM anon;
GRANT SELECT ON TABLE public.simulation_state TO authenticated;

-- Rebuild mv_par30 to use simulated business date
DROP VIEW IF EXISTS public.vw_par30_secure;
DROP MATERIALIZED VIEW IF EXISTS public.mv_par30;

CREATE MATERIALIZED VIEW public.mv_par30 AS
SELECT
  l.id AS loan_id,
  l.client_id,
  l.product_id,
  SUM(
    CASE
      WHEN rs.due_date <= (public.get_business_date() - 30)
       AND rs.status::text <> 'paid'::text THEN rs.total_amount
      ELSE 0::numeric
    END
  ) AS past_due_amount,
  SUM(
    CASE
      WHEN rs.due_date <= (public.get_business_date() - 30) THEN 1
      ELSE 0
    END
  ) AS past_due_count,
  public.get_business_date() AS as_of
FROM public.loans l
JOIN public.repayment_schedules rs ON rs.loan_id = l.id
GROUP BY l.id, l.client_id, l.product_id;

REVOKE ALL ON TABLE public.mv_par30 FROM PUBLIC;
REVOKE ALL ON TABLE public.mv_par30 FROM anon;
REVOKE ALL ON TABLE public.mv_par30 FROM authenticated;

CREATE VIEW public.vw_par30_secure
WITH (security_barrier = true) AS
SELECT m.*
FROM public.mv_par30 m
WHERE (
  public.is_admin_user()
  OR (
    public.is_credit_officer_user()
    AND EXISTS (
      SELECT 1
      FROM public.loans l
      WHERE l.id = m.loan_id
        AND l.deleted_at IS NULL
    )
  )
);

REVOKE ALL ON TABLE public.vw_par30_secure FROM PUBLIC;
REVOKE ALL ON TABLE public.vw_par30_secure FROM anon;
GRANT SELECT ON TABLE public.vw_par30_secure TO authenticated;
