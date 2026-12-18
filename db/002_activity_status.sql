-- Apply once to the earlier five-status schema. Leave other activity fields intact.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.activity IN SHARE ROW EXCLUSIVE MODE;
UPDATE public.activity SET status = 'Not Yet Started' WHERE status IS NULL OR status IN ('', 'Not Started');
UPDATE public.activity SET status = 'In Progress' WHERE status IN ('At Risk', 'On Hold');
ALTER TABLE public.activity
    ALTER COLUMN status SET DEFAULT 'Not Yet Started',
    ALTER COLUMN status SET NOT NULL;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = 'public.activity'::regclass AND conname = 'activity_status_check') THEN
        ALTER TABLE public.activity ADD CONSTRAINT activity_status_check
            CHECK (status IN ('Completed', 'In Progress', 'Not Yet Started'));
    END IF;
END $$;
COMMIT;
