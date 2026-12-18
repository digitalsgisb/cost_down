-- Cost Down | PostgreSQL review
-- From PowerShell in cost_down_new, run the entire report with
-- Get-Content -Raw .\db\review.sql | docker compose exec -T db psql -X -U cost_down_app -d cost_down -v ON_ERROR_STOP=1 -P pager=off
-- For interactive SQL, use
-- docker compose exec db psql -X -U cost_down_app -d cost_down
-- Use a fresh session. Type \q to exit psql. The report never returns password hashes.

BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';

-- 1. A local psql session uses a socket. The web service reaches db on port 5432.
SELECT current_database() AS database_name, current_user AS database_role,
       current_setting('server_version') AS version,
       current_setting('port') AS server_port,
       COALESCE(inet_server_addr()::text, 'local socket') AS connection,
       pg_size_pretty(pg_database_size(current_database())) AS database_size;

-- Pool connections do not correspond one-to-one with signed-in dashboard users.
SELECT usename, state, count(*) AS database_sessions
FROM pg_stat_activity
WHERE datname = current_database() AND backend_type = 'client backend'
GROUP BY usename, state ORDER BY usename, state;

-- 2. Dashboard accounts. The app enforces these rules, not PostgreSQL logins.
-- This reflects the server's COST_DOWN_LEADER_WRITES=true setting.
SELECT u.user_id, u.username, u.role, u.d_id AS department_id,
       d.department_name, u.role = 'admin' AS manages_accounts,
       (SELECT count(*) FROM public.activity) AS readable_activities,
       (SELECT count(*) FROM public.activity a
        WHERE u.role IN ('admin','leader')
           OR (u.role = 'department' AND u.d_id = a.d_id)) AS editable_activities
FROM public."user" u
LEFT JOIN public.department d ON d.department_id = u.d_id
ORDER BY u.user_id;

-- 3. Departments without an assigned department account still appear.
SELECT d.department_id, d.department_code, d.department_name, d.department_pic,
       (SELECT count(*) FROM public."user" u
        WHERE u.role = 'department' AND u.d_id = d.department_id) AS department_accounts,
       (SELECT count(*) FROM public.activity a WHERE a.d_id = d.department_id) AS activities
FROM public.department d
ORDER BY d.department_id;

-- 4. Annual figures as stored. Filter by department or reporting year if useful.
SELECT a.activity_id, a.activity_code, a.activity_name, d.department_name,
       a.saving_year, a.status, a.target AS annual_plan,
       a.actual AS annual_actual, a.next_action, a.updated_on
FROM public.activity a JOIN public.department d ON d.department_id = a.d_id
-- WHERE a.saving_year = 2026 AND d.department_code = 'RF'
ORDER BY a.activity_id;

-- 5. Individual monthly records, without duplicating annual totals.
SELECT a.activity_code, a.saving_year, m.month, m.planned, m.actual
FROM public.activity_monthly m JOIN public.activity a USING (activity_id)
ORDER BY a.activity_code, a.saving_year, m.month;

-- Compare saved annual actuals with the dashboard's month selection.
-- A blank result means there are no differences at two decimal places.
WITH comparison AS (
  SELECT a.activity_id, a.activity_code, round(a.actual::numeric, 2) AS stored,
         round(COALESCE(sum(m.actual) FILTER (
             WHERE date_trunc('month', a.start_date::timestamp)::date <=
                   make_date(a.saving_year, m.month, 1) AND make_date(a.saving_year, m.month, 1) <= a.end_date
         ), 0)::numeric, 2) AS from_months
  FROM public.activity a LEFT JOIN public.activity_monthly m USING (activity_id)
  WHERE a.saving_year IS NOT NULL
  GROUP BY a.activity_id
)
SELECT * FROM comparison WHERE stored IS DISTINCT FROM from_months;

-- 6. Database access and schema reference. These are database roles, not dashboard roles.
SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
       has_schema_privilege(rolname, 'public', 'CREATE') AS create_in_public
FROM pg_roles WHERE rolname IN ('postgres', 'cost_down_app');

SELECT table_name, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS direct_grants
FROM information_schema.role_table_grants
WHERE grantee = 'cost_down_app' AND table_schema = 'public'
GROUP BY table_name ORDER BY table_name;

SELECT table_name, column_name, data_type, is_nullable, is_identity, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
ORDER BY table_name, ordinal_position;

SELECT conrelid::regclass AS table_name, conname, pg_get_constraintdef(oid) AS rule
FROM pg_constraint
WHERE connamespace = 'public'::regnamespace AND conrelid <> 0
ORDER BY 1, 2;

SELECT tablename, indexname, indexdef
FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname;
COMMIT;

