-- Cost Down | Optional change previews
-- Run ONE complete BEGIN through ROLLBACK block in a fresh psql session.
-- Check the current IDs in review.sql first. Values below are examples.
-- Each preview rolls back. To save an intended change, run just that block again
-- with COMMIT in place of ROLLBACK after checking RETURNING shows the intended row.
-- If the row count is unexpected or there is an error, use ROLLBACK.
-- Direct SQL bypasses dashboard permissions, validation and the audit log.
-- Use Admin > Users to create accounts. The application hashes passwords.
-- Never put plain text in password_hash. Keep at least one admin.
-- User role changes apply on the next authenticated request.

-- A. Preview assigning the Logistics account to Quality Mgmt (QM).
-- This would change its edit scope. The username would stay 'logistic'.
BEGIN;
SET LOCAL lock_timeout = '2s';
UPDATE public."user" AS u
SET d_id = d.department_id
FROM public.department AS d
WHERE u.user_id = 3 AND u.username = 'logistic' AND u.role = 'department'
  AND u.d_id = 9 AND d.department_code = 'QM'
RETURNING u.user_id, u.username, u.role, u.d_id, d.department_name;
ROLLBACK;

-- B. Preview changing the leader into a department user for Logistics (LG).
-- Department accounts require a department ID. Admin and leader generally use NULL.
BEGIN;
SET LOCAL lock_timeout = '2s';
UPDATE public."user" AS u
SET role = 'department', d_id = d.department_id
FROM public.department AS d
WHERE u.user_id = 2 AND u.username = 'leader' AND u.role = 'leader'
  AND d.department_code = 'LG'
RETURNING u.user_id, u.username, u.role, u.d_id, d.department_name;
ROLLBACK;

-- C. Preview changing a single activity's next action.
-- Prefer the dashboard for savings edits because it recalculates annual amounts.
BEGIN;
SET LOCAL lock_timeout = '2s';
SELECT pg_advisory_xact_lock(731001);
SELECT activity_id, activity_code, next_action, updated_on
FROM public.activity
WHERE activity_id = 1 AND activity_code = '2612RF01' FOR UPDATE;
UPDATE public.activity
SET next_action = 'Confirm the next review date',
    updated_on = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kuala_Lumpur')::date
WHERE activity_id = 1 AND activity_code = '2612RF01'
RETURNING activity_id, activity_code, next_action, updated_on;
ROLLBACK;

