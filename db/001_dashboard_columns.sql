-- Adds what the dashboard needs to the original tables.
-- No table, column or row is removed. Safe to run more than once.
-- Everything runs in one transaction: if any step fails, nothing changes.
-- Back up the database first.

BEGIN;

-- Departments: the two-letter code is used in activity IDs (YYMMCCnn).
ALTER TABLE department ADD COLUMN IF NOT EXISTS department_code VARCHAR(2);
CREATE UNIQUE INDEX IF NOT EXISTS department_code_unique ON department (department_code);
-- Fails if two departments already share a name. Rename one, then run again.
CREATE UNIQUE INDEX IF NOT EXISTS department_name_unique ON department (lower(department_name));

-- Users: three roles. Only department users must belong to a department.
-- Any user already in the table becomes a 'department' user.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS role VARCHAR NOT NULL DEFAULT 'department';
ALTER TABLE "user" ALTER COLUMN d_id DROP NOT NULL;
ALTER TABLE "user" DROP CONSTRAINT IF EXISTS user_role_check;
ALTER TABLE "user" ADD CONSTRAINT user_role_check CHECK (
    role IN ('admin', 'leader', 'department')
    AND (role <> 'department' OR d_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS user_username_unique ON "user" (lower(username));

-- Activities. "target" is the annual planned saving, "actual" the annual actual saving,
-- and "end_date" the target date.
-- The two amount columns are widened so that cents are not lost.
ALTER TABLE activity ALTER COLUMN target TYPE DOUBLE PRECISION;
ALTER TABLE activity ALTER COLUMN actual TYPE DOUBLE PRECISION;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS activity_code VARCHAR;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS activity_name VARCHAR;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS area VARCHAR;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS person_in_charge VARCHAR;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS next_action TEXT;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS evidence_link TEXT;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS image TEXT;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS plan_frequency VARCHAR NOT NULL DEFAULT 'Monthly';
ALTER TABLE activity ADD COLUMN IF NOT EXISTS plan_monthly DOUBLE PRECISION;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS plan_annual DOUBLE PRECISION;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS saving_year INTEGER;
ALTER TABLE activity ADD COLUMN IF NOT EXISTS updated_on DATE;
CREATE UNIQUE INDEX IF NOT EXISTS activity_code_unique ON activity (activity_code);

-- Monthly actual savings for each activity. (budget_monthly belongs to budgets, not activities.)
CREATE TABLE IF NOT EXISTS activity_monthly (
    activity_id INTEGER NOT NULL REFERENCES activity (activity_id) ON DELETE CASCADE,
    month SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
    actual DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (activity_id, month)
);

-- Activity categories. "name" is stored on activities; "label" is what people see.
CREATE TABLE IF NOT EXISTS category (
    name VARCHAR PRIMARY KEY,
    label VARCHAR NOT NULL
);

-- Starting lists, added only when the table is empty.
INSERT INTO category (name, label)
SELECT item, item
FROM unnest(ARRAY['Material', 'Process', 'Quality', 'Energy', 'Procurement',
                  'Automation', 'Administration', 'Other']) AS item
WHERE NOT EXISTS (SELECT 1 FROM category);

INSERT INTO department (department_name, department_code)
SELECT item.name, item.code
FROM (VALUES ('Prod RF', 'RF'), ('Prod Conv', 'CV'), ('Quality Mgmt', 'QM'), ('RnD', 'RD'),
             ('Mat Mgmt', 'MM'), ('Maintenance', 'MT'), ('DTU', 'DT'), ('OIS', 'OS')) AS item (name, code)
WHERE NOT EXISTS (SELECT 1 FROM department);

COMMIT;
