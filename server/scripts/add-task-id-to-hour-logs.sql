-- ============================================================
-- MIGRATION: Add task_id FK to hour_logs
-- Run this in the Supabase SQL Editor BEFORE deploying new server code.
-- Safe to run multiple times (uses IF NOT EXISTS).
-- ============================================================

-- 1. Add nullable task_id column linking hour_logs → tasks
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'hour_logs'
      AND column_name  = 'task_id'
  ) THEN
    ALTER TABLE public.hour_logs
      ADD COLUMN task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 2. Index for fast lookup by task_id
CREATE INDEX IF NOT EXISTS idx_hour_logs_task_id ON public.hour_logs(task_id);

-- 3. Backfill existing task-generated logs by matching description pattern
-- This links orphaned logs so future edits use the robust task_id path.
UPDATE public.hour_logs hl
SET task_id = t.id
FROM public.tasks t
WHERE hl.task_id IS NULL
  AND hl.description = (t.title || ' - Task completed')
  AND hl.user_id     = t.assigned_to
  AND t.status        = 'Completed';
