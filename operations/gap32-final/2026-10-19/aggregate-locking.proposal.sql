-- PROPOSAL ONLY: unchanged calculations; coordinate existing aggregate writers.
BEGIN;
CREATE OR REPLACE FUNCTION public.sync_hour_log_aggregates()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id       UUID;
  v_total_minutes NUMERIC(10,2);
  v_total_points  NUMERIC(10,2);
  v_department    user_department;
  v_team          TEXT;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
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
$function$
;
CREATE OR REPLACE FUNCTION public.sync_single_user_aggregates(p_user_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total_minutes NUMERIC(10,2);
  v_total_points  NUMERIC(10,2);
  v_department    user_department;
  v_team          TEXT;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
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
$function$
;
CREATE OR REPLACE FUNCTION public.apply_task_status_atomic(
  p_task_id uuid,
  p_expected_task jsonb,
  p_actor_id uuid,
  p_status text,
  p_set_submission_links boolean,
  p_submission_links jsonb
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_task public.tasks%ROWTYPE;
  v_updated public.tasks%ROWTYPE;
  v_minutes numeric;
  v_points numeric;
  v_log_id uuid;
  v_log_count integer;
  v_links text[];
BEGIN
  SELECT * INTO STRICT v_task FROM public.tasks WHERE id = p_task_id FOR UPDATE;
  -- Keep the state/assignment/scope checked by Express valid under the lock.
  -- A changed snapshot aborts; never silently retry with stale authorization.
  IF to_jsonb(v_task) IS DISTINCT FROM p_expected_task THEN
    RAISE EXCEPTION 'Mission changed; reload before retrying' USING ERRCODE = '40001';
  END IF;
  IF p_status IS NOT NULL AND p_status NOT IN ('Pending', 'Submitted', 'Completed', 'Rejected') THEN
    RAISE EXCEPTION 'Invalid Mission status' USING ERRCODE = '22023';
  END IF;

  -- Same pseudo-decimal conversion as parseHRInputToMinutes for numeric(5,2).
  -- 1.30 -> 90 minutes; 1.50 -> 110 minutes, NOT decimal-hour conversion.
  v_minutes := abs(trunc(coalesce(v_task.task_hours, 0)) * 60
    + abs(trunc((coalesce(v_task.task_hours, 0) - trunc(coalesce(v_task.task_hours, 0))) * 100)));
  v_points := round(v_minutes / 60 * 10);

  IF p_status IS NOT NULL AND (p_status = 'Completed') <> coalesce(v_task.status = 'Completed', false) THEN
    PERFORM id FROM public.hour_logs WHERE task_id=v_task.id AND user_id=v_task.assigned_to ORDER BY id FOR UPDATE;
    PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
    -- Serialize separate Missions rewarding the same profile; avoid lost counts.
    PERFORM id FROM public.profiles WHERE id = v_task.assigned_to FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Mission assignee not found'; END IF;

    IF p_status = 'Completed' THEN
      UPDATE public.profiles SET
        hours_approved = greatest(0, coalesce(hours_approved, 0) + v_minutes),
        tasks_completed = coalesce(tasks_completed, 0) + 1,
        points = greatest(0, coalesce(points, 0) + v_points)
      WHERE id = v_task.assigned_to;
      IF NOT FOUND THEN RAISE EXCEPTION 'Profile reward write did not apply'; END IF;

      IF v_minutes > 0 THEN
        SELECT count(*), (array_agg(id))[1] INTO v_log_count, v_log_id
        FROM public.hour_logs WHERE task_id = v_task.id AND user_id = v_task.assigned_to;
        IF v_log_count > 1 THEN RAISE EXCEPTION 'Multiple Mission reward logs; reconciliation required'; END IF;
        IF EXISTS(SELECT 1 FROM public.hour_logs WHERE id = v_log_id AND status = 'Approved') THEN
          -- Known legacy partial success: do not increment the count/reward again.
          RAISE EXCEPTION 'Approved reward on a non-completed Mission; reconciliation required';
        END IF;
        IF v_log_count = 1 THEN
          UPDATE public.hour_logs SET amount = v_minutes, status = 'Approved', approved_by = p_actor_id
          WHERE id = v_log_id;
        ELSE
          INSERT INTO public.hour_logs(user_id, amount, description, status, approved_by, date, is_test, task_id)
          VALUES(v_task.assigned_to, v_minutes, coalesce(v_task.title, 'null') || ' - Task completed', 'Approved',
            p_actor_id, now(), coalesce(v_task.is_test, false), v_task.id);
        END IF;
        IF NOT FOUND THEN RAISE EXCEPTION 'Mission reward log write did not apply'; END IF;
      END IF;
    ELSE
      UPDATE public.profiles SET
        hours_approved = greatest(0, coalesce(hours_approved, 0) - v_minutes),
        tasks_completed = greatest(0, coalesce(tasks_completed, 0) - 1),
        points = greatest(0, coalesce(points, 0) - v_points)
      WHERE id = v_task.assigned_to;
      IF NOT FOUND THEN RAISE EXCEPTION 'Profile reversal did not apply'; END IF;
      DELETE FROM public.hour_logs WHERE task_id = v_task.id AND user_id = v_task.assigned_to;
    END IF;
  END IF;

  v_links := v_task.submission_link;
  IF p_status = 'Pending' AND v_task.status = 'Submitted' THEN v_links := ARRAY[]::text[]; END IF;
  IF p_set_submission_links THEN
    v_links := ARRAY(SELECT jsonb_array_elements_text(p_submission_links));
  END IF;
  UPDATE public.tasks SET status = coalesce(p_status::public.task_status, status), submission_link = v_links
  WHERE id = v_task.id RETURNING * INTO v_updated;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mission status write did not apply'; END IF;
  RETURN to_jsonb(v_updated);
END;
$function$;

NOTIFY pgrst,'reload schema';
COMMIT;
