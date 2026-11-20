-- ============================================================
-- ENACTUS PORTAL — Aggregate Sync Trigger
-- Fresh bootstrap component, followed by the reviewed atomic/security package.
-- Existing databases require an approved incremental migration, not this file.
--
-- Purpose:
--   Automatically keeps profiles.hours_approved, profiles.points,
--   squads.total_hours, and departments.total_hours in sync
--   whenever an hour_log row is inserted, updated, or deleted.
--
-- Strategy: Full recalculation from hour_logs (source of truth).
--   This eliminates drift caused by delta-based manual updates.
-- ============================================================

-- ========================
-- TABLE: public.squads
-- Aggregate hours per team (sub-group) within a department
-- ========================
CREATE TABLE IF NOT EXISTS public.squads (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL,                          -- team name (e.g. 'Frontend', 'Graphics')
  department   user_department NOT NULL,               -- parent department
  total_hours  NUMERIC(10,2) NOT NULL DEFAULT 0,       -- sum of members' approved hours (minutes)
  member_count INTEGER NOT NULL DEFAULT 0,             -- count of members in this squad
  updated_at   TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(name, department)
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_squads_department ON public.squads(department);

-- ========================
-- TABLE: public.departments
-- Aggregate hours per department
-- ========================
CREATE TABLE IF NOT EXISTS public.departments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         user_department NOT NULL UNIQUE,         -- department name enum
  total_hours  NUMERIC(10,2) NOT NULL DEFAULT 0,       -- sum of all members' approved hours (minutes)
  member_count INTEGER NOT NULL DEFAULT 0,             -- count of members in this department
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ========================
-- RLS: squads (read-only for authenticated users)
-- ========================
ALTER TABLE public.squads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "squads_select_authenticated"
  ON public.squads FOR SELECT TO authenticated USING (true);

CREATE POLICY "squads_super_admin_all"
  ON public.squads FOR ALL TO authenticated
  USING ((SELECT role::text FROM public.profiles WHERE id = auth.uid()) = 'super_admin');

-- ========================
-- RLS: departments (read-only for authenticated users)
-- ========================
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "departments_select_authenticated"
  ON public.departments FOR SELECT TO authenticated USING (true);

CREATE POLICY "departments_super_admin_all"
  ON public.departments FOR ALL TO authenticated
  USING ((SELECT role::text FROM public.profiles WHERE id = auth.uid()) = 'super_admin');

-- ========================
-- TRIGGER FUNCTION: sync_hour_log_aggregates
--
-- Fires AFTER INSERT, UPDATE, or DELETE on hour_logs.
-- Recalculates everything from scratch for the affected user.
--
-- Flow:
--   1. Determine affected user_id (NEW.user_id or OLD.user_id)
--   2. SUM all approved hour_logs for that user → update profiles.hours_approved & points
--   3. Look up user's team + department → upsert squads aggregate
--   4. Aggregate all profiles in that department → upsert departments aggregate
-- ========================
CREATE OR REPLACE FUNCTION public.sync_hour_log_aggregates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id       UUID;
  v_total_minutes NUMERIC(10,2);
  v_total_points  NUMERIC(10,2);
  v_department    user_department;
  v_team          TEXT;
BEGIN
  -- ─── Step 0: Determine the affected user ───
  IF TG_OP = 'DELETE' THEN
    v_user_id := OLD.user_id;
  ELSE
    v_user_id := NEW.user_id;
  END IF;

  -- Also handle the case where user_id changed on UPDATE
  -- (rare, but we should sync the old user too)
  IF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    -- Recursively sync the old user by calling ourselves
    -- We handle this by processing old user inline below
    PERFORM sync_single_user_aggregates(OLD.user_id);
  END IF;

  -- ─── Step 1: Recalculate user's total approved minutes ───
  SELECT COALESCE(SUM(amount), 0)
    INTO v_total_minutes
    FROM public.hour_logs
   WHERE user_id = v_user_id
     AND status = 'Approved';

  -- Points formula: (totalMinutes / 60) * 10
  v_total_points := ROUND((v_total_minutes / 60.0) * 10, 2);

  -- ─── Step 2: Update the user's profile ───
  UPDATE public.profiles
     SET hours_approved = GREATEST(0, v_total_minutes),
         points = GREATEST(0, v_total_points)
   WHERE id = v_user_id;

  -- ─── Step 3: Look up user's team and department ───
  SELECT department, team
    INTO v_department, v_team
    FROM public.profiles
   WHERE id = v_user_id;

  -- ─── Step 4: Sync squad aggregate (if user has a team) ───
  IF v_team IS NOT NULL AND v_team <> '' AND v_department IS NOT NULL THEN
    INSERT INTO public.squads (name, department, total_hours, member_count, updated_at)
    SELECT
      v_team,
      v_department,
      COALESCE(SUM(p.hours_approved), 0),
      COUNT(*)::INTEGER,
      NOW()
    FROM public.profiles p
    WHERE p.team = v_team
      AND p.department = v_department
      AND p.role = 'Member'
    ON CONFLICT (name, department)
    DO UPDATE SET
      total_hours = EXCLUDED.total_hours,
      member_count = EXCLUDED.member_count,
      updated_at = NOW();
  END IF;

  -- ─── Step 5: Sync department aggregate ───
  IF v_department IS NOT NULL THEN
    INSERT INTO public.departments (name, total_hours, member_count, updated_at)
    SELECT
      v_department,
      COALESCE(SUM(p.hours_approved), 0),
      COUNT(*)::INTEGER,
      NOW()
    FROM public.profiles p
    WHERE p.department = v_department
      AND p.role = 'Member'
    ON CONFLICT (name)
    DO UPDATE SET
      total_hours = EXCLUDED.total_hours,
      member_count = EXCLUDED.member_count,
      updated_at = NOW();
  END IF;

  RETURN NULL; -- AFTER trigger, return value is ignored
END;
$$;

-- ========================
-- Helper function for syncing a single user (used when user_id changes on UPDATE)
-- ========================
CREATE OR REPLACE FUNCTION public.sync_single_user_aggregates(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_minutes NUMERIC(10,2);
  v_total_points  NUMERIC(10,2);
  v_department    user_department;
  v_team          TEXT;
BEGIN
  -- Recalculate from hour_logs
  SELECT COALESCE(SUM(amount), 0)
    INTO v_total_minutes
    FROM public.hour_logs
   WHERE user_id = p_user_id
     AND status = 'Approved';

  v_total_points := ROUND((v_total_minutes / 60.0) * 10, 2);

  -- Update profile
  UPDATE public.profiles
     SET hours_approved = GREATEST(0, v_total_minutes),
         points = GREATEST(0, v_total_points)
   WHERE id = p_user_id;

  -- Get user's team/dept for aggregate sync
  SELECT department, team
    INTO v_department, v_team
    FROM public.profiles
   WHERE id = p_user_id;

  -- Sync squad
  IF v_team IS NOT NULL AND v_team <> '' AND v_department IS NOT NULL THEN
    INSERT INTO public.squads (name, department, total_hours, member_count, updated_at)
    SELECT v_team, v_department, COALESCE(SUM(p.hours_approved), 0), COUNT(*)::INTEGER, NOW()
    FROM public.profiles p
    WHERE p.team = v_team AND p.department = v_department AND p.role = 'Member'
    ON CONFLICT (name, department)
    DO UPDATE SET total_hours = EXCLUDED.total_hours, member_count = EXCLUDED.member_count, updated_at = NOW();
  END IF;

  -- Sync department
  IF v_department IS NOT NULL THEN
    INSERT INTO public.departments (name, total_hours, member_count, updated_at)
    SELECT v_department, COALESCE(SUM(p.hours_approved), 0), COUNT(*)::INTEGER, NOW()
    FROM public.profiles p
    WHERE p.department = v_department AND p.role = 'Member'
    ON CONFLICT (name)
    DO UPDATE SET total_hours = EXCLUDED.total_hours, member_count = EXCLUDED.member_count, updated_at = NOW();
  END IF;
END;
$$;

-- ========================
-- BIND TRIGGER to hour_logs
-- ========================
DROP TRIGGER IF EXISTS on_hour_log_change ON public.hour_logs;

CREATE TRIGGER on_hour_log_change
  AFTER INSERT OR UPDATE OR DELETE ON public.hour_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_hour_log_aggregates();

-- ========================
-- SEED: Initialize departments table with all enum values
-- ========================
INSERT INTO public.departments (name, total_hours, member_count)
SELECT
  dept.name,
  COALESCE(agg.total_hours, 0),
  COALESCE(agg.member_count, 0)
FROM (
  VALUES
    ('General'::user_department), ('IT'::user_department), ('HR'::user_department),
    ('PM'::user_department), ('PR-FR'::user_department),
    ('Organization'::user_department),
    ('Marketing'::user_department), ('Multi-Media'::user_department),
    ('Presentation'::user_department)
) AS dept(name)
LEFT JOIN (
  SELECT department AS name, SUM(hours_approved) AS total_hours, COUNT(*) AS member_count
  FROM public.profiles
  WHERE role = 'Member'
  GROUP BY department
) agg ON dept.name = agg.name
ON CONFLICT (name) DO UPDATE SET
  total_hours = EXCLUDED.total_hours,
  member_count = EXCLUDED.member_count,
  updated_at = NOW();

-- ========================
-- SEED: Initialize squads table from existing team/department combos
-- ========================
INSERT INTO public.squads (name, department, total_hours, member_count)
SELECT
  p.team,
  p.department,
  SUM(p.hours_approved),
  COUNT(*)::INTEGER
FROM public.profiles p
WHERE p.role = 'Member'
  AND p.team IS NOT NULL
  AND p.team <> ''
  AND p.department IS NOT NULL
GROUP BY p.team, p.department
ON CONFLICT (name, department) DO UPDATE SET
  total_hours = EXCLUDED.total_hours,
  member_count = EXCLUDED.member_count,
  updated_at = NOW();

-- ============================================================
-- DONE! Verify with:
--   SELECT * FROM public.departments ORDER BY name;
--   SELECT * FROM public.squads ORDER BY department, name;
--   SELECT tgname FROM pg_trigger WHERE tgrelid = 'public.hour_logs'::regclass;
-- ============================================================
