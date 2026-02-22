-- Backfill existing penalty history from flat monthly base to compounded monthly base
-- for loans that had no confirmed repayments during the accrual window.

WITH RECURSIVE loan_windows AS (
  SELECT
    pa.loan_id,
    MIN(pa.accrual_date) AS first_accrual_date,
    MAX(pa.accrual_date) AS last_accrual_date
  FROM public.penalty_accruals pa
  GROUP BY pa.loan_id
),
backfill_eligible_loans AS (
  SELECT lw.loan_id
  FROM loan_windows lw
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.repayments r
    WHERE r.loan_id = lw.loan_id
      AND r.status = 'confirmed'
      AND r.deleted_at IS NULL
      AND r.payment_date >= lw.first_accrual_date
      AND r.payment_date <= lw.last_accrual_date
  )
),
ordered AS (
  SELECT
    pa.id,
    pa.loan_id,
    pa.accrual_date,
    COALESCE(pa.penalty_rate, 0)::numeric AS penalty_rate,
    COALESCE(pa.days_past_due, 0)::integer AS days_past_due,
    ROW_NUMBER() OVER (
      PARTITION BY pa.loan_id
      ORDER BY pa.accrual_date ASC, pa.created_at ASC, pa.id ASC
    ) AS rn,
    FIRST_VALUE(COALESCE(pa.outstanding_balance, 0)::numeric) OVER (
      PARTITION BY pa.loan_id
      ORDER BY pa.accrual_date ASC, pa.created_at ASC, pa.id ASC
    ) AS base_principal_interest
  FROM public.penalty_accruals pa
  JOIN backfill_eligible_loans bl ON bl.loan_id = pa.loan_id
),
compounded AS (
  SELECT
    o.loan_id,
    o.id,
    o.rn,
    o.base_principal_interest,
    o.penalty_rate,
    ROUND(o.base_principal_interest, 2) AS new_outstanding_balance,
    ROUND((o.base_principal_interest * o.penalty_rate) / 100.0, 2) AS new_penalty_amount,
    ROUND((o.base_principal_interest * o.penalty_rate) / 100.0, 2) AS running_penalties
  FROM ordered o
  WHERE o.rn = 1

  UNION ALL

  SELECT
    o.loan_id,
    o.id,
    o.rn,
    c.base_principal_interest,
    o.penalty_rate,
    ROUND(c.base_principal_interest + c.running_penalties, 2) AS new_outstanding_balance,
    ROUND(((c.base_principal_interest + c.running_penalties) * o.penalty_rate) / 100.0, 2) AS new_penalty_amount,
    ROUND(c.running_penalties + (((c.base_principal_interest + c.running_penalties) * o.penalty_rate) / 100.0), 2) AS running_penalties
  FROM compounded c
  JOIN ordered o
    ON o.loan_id = c.loan_id
   AND o.rn = c.rn + 1
),
updated AS (
  UPDATE public.penalty_accruals pa
  SET
    outstanding_balance = c.new_outstanding_balance,
    penalty_amount = c.new_penalty_amount
  FROM compounded c
  WHERE pa.id = c.id
  RETURNING pa.loan_id
),
loan_penalty_totals AS (
  SELECT
    pa.loan_id,
    COALESCE(SUM(pa.penalty_amount), 0)::numeric AS accrued_penalties
  FROM public.penalty_accruals pa
  WHERE pa.loan_id IN (SELECT DISTINCT loan_id FROM updated)
  GROUP BY pa.loan_id
)
UPDATE public.loans l
SET
  accrued_penalties = t.accrued_penalties,
  total_outstanding = COALESCE(l.outstanding_principal, 0) + COALESCE(l.outstanding_interest, 0) + t.accrued_penalties,
  updated_at = NOW()
FROM loan_penalty_totals t
WHERE l.id = t.loan_id;
