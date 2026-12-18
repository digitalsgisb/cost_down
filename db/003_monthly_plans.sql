-- Run once as the database owner before starting the monthly savings dashboard.
-- Retains the old input columns for reference. Rerunning never overwrites manual plans.
BEGIN;
SET LOCAL lock_timeout = '10s';
SELECT pg_advisory_xact_lock(731001);

DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
             AND table_name = 'activity_monthly' AND column_name = 'planned') THEN
    RETURN;
  END IF;

  ALTER TABLE activity_monthly ADD COLUMN planned DOUBLE PRECISION;
  ALTER TABLE activity_monthly ALTER COLUMN actual DROP NOT NULL;
  ALTER TABLE activity ALTER COLUMN plan_frequency DROP NOT NULL;
  ALTER TABLE activity ALTER COLUMN plan_frequency DROP DEFAULT;

  -- Previous yearly amounts counted once in the first eligible month.
  -- Only add a plan to an existing monthly row. Never overwrite its actual.
  WITH eligible AS (
    SELECT a.activity_id, m, a.plan_frequency, a.plan_monthly, a.plan_annual,
           min(m) OVER (PARTITION BY a.activity_id) AS first_month
    FROM activity a CROSS JOIN generate_series(1, 12) AS months(m)
    WHERE a.saving_year IS NOT NULL
      AND make_date(a.saving_year, m, 1) BETWEEN date_trunc('month', a.start_date) AND a.end_date
  )
  INSERT INTO activity_monthly(activity_id, month, planned)
  SELECT activity_id, m, CASE WHEN plan_frequency = 'Yearly' THEN plan_annual ELSE plan_monthly END
  FROM eligible
  WHERE (plan_frequency = 'Yearly' AND m = first_month AND plan_annual IS NOT NULL)
     OR (plan_frequency = 'Monthly' AND plan_monthly IS NOT NULL)
  ON CONFLICT (activity_id, month) DO UPDATE SET planned = EXCLUDED.planned;

  -- Fail safely if the dates require a person to reconcile any previous totals.
  IF EXISTS (
    SELECT 1 FROM activity a LEFT JOIN activity_monthly m USING (activity_id)
    WHERE a.saving_year IS NOT NULL
    GROUP BY a.activity_id
    HAVING round(coalesce(sum(m.planned),0)::numeric,2) <> round(coalesce(a.target,0)::numeric,2)
      OR round(coalesce(sum(m.actual),0)::numeric,2) <> round(coalesce(a.actual,0)::numeric,2)
      OR bool_or(m.actual IS NOT NULL AND (a.start_date IS NULL OR a.end_date IS NULL
         OR make_date(a.saving_year,m.month,1) NOT BETWEEN date_trunc('month', a.start_date) AND a.end_date))
  ) THEN
    RAISE EXCEPTION 'Monthly totals or activity dates need review. No changes applied.';
  END IF;
END
$migration$;
COMMIT;
