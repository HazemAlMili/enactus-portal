-- PROPOSAL ONLY. Not approved/applied to production.
-- One PostgREST RPC transaction; no exception handler that swallows failures.
-- Existing Express validation/authorization must run before this trusted call.
BEGIN;
CREATE FUNCTION public.apply_task_status_atomic(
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
-- No browser/direct caller gains a new write path. Existing grants/policies stay unchanged.
REVOKE ALL ON FUNCTION public.apply_task_status_atomic(uuid,jsonb,uuid,text,boolean,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_task_status_atomic(uuid,jsonb,uuid,text,boolean,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
