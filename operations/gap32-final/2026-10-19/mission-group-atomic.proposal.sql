-- LOCAL/REVIEW PROPOSAL ONLY. Production installation requires separate authorization.
-- Existing Express gates authorize EVERY snapshot row before either trusted RPC.
BEGIN;
CREATE FUNCTION public.apply_task_edit_atomic(
  p_task_id uuid, p_expected_tasks jsonb, p_group boolean,
  p_changes jsonb, p_new_minutes numeric
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_ids uuid[];
  v_actual jsonb;
  v_expected jsonb;
  v_anchor public.tasks%ROWTYPE;
  v_task public.tasks%ROWTYPE;
  v_change public.tasks%ROWTYPE;
  v_old_minutes numeric;
  v_minutes numeric;
  v_delta numeric;
  v_log_count integer;
  v_log_id uuid;
  v_count integer;
BEGIN
  SELECT array_agg((e->>'id')::uuid ORDER BY (e->>'id')::uuid),
    jsonb_agg(e ORDER BY (e->>'id')::uuid) INTO v_ids, v_expected
  FROM jsonb_array_elements(p_expected_tasks) e;
  IF coalesce(cardinality(v_ids),0)=0 OR NOT (p_task_id=ANY(v_ids))
    OR cardinality(v_ids)<>(SELECT count(DISTINCT id) FROM unnest(v_ids) id) THEN
    RAISE EXCEPTION 'Invalid checked Mission manifest' USING ERRCODE='22023';
  END IF;
  PERFORM id FROM public.tasks WHERE id=ANY(v_ids) ORDER BY id FOR UPDATE;
  SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) INTO v_actual FROM public.tasks t WHERE id=ANY(v_ids);
  IF v_actual IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'Missions changed; reload before retrying' USING ERRCODE='40001';
  END IF;
  SELECT * INTO STRICT v_anchor FROM public.tasks WHERE id=p_task_id;
  IF p_group THEN
    IF v_anchor.task_group_id IS NULL OR v_ids IS DISTINCT FROM
      (SELECT array_agg(id ORDER BY id) FROM public.tasks WHERE task_group_id=v_anchor.task_group_id) THEN
      RAISE EXCEPTION 'Mission group changed; reload before retrying' USING ERRCODE='40001';
    END IF;
  ELSIF v_ids IS DISTINCT FROM ARRAY[p_task_id] THEN
    RAISE EXCEPTION 'Single Mission manifest required' USING ERRCODE='22023';
  END IF;
  IF p_changes - ARRAY['title','description','resources_link','deadline','task_hours','team'] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Unexpected Mission edit field' USING ERRCODE='22023';
  END IF;
  IF p_changes ? 'task_hours' AND p_new_minutes IS NULL THEN
    RAISE EXCEPTION 'Parsed Mission minutes required' USING ERRCODE='22023';
  END IF;
  v_change := jsonb_populate_record(NULL::public.tasks,p_changes);

  -- Same ordering across Mission writers: tasks -> logs -> aggregate mutex -> profiles.
  PERFORM l.id FROM public.hour_logs l JOIN public.tasks t ON t.id=l.task_id
    WHERE t.id=ANY(v_ids) AND t.status='Completed' AND l.user_id=t.assigned_to
    ORDER BY l.id FOR UPDATE OF l;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
  PERFORM id FROM public.profiles WHERE id IN
    (SELECT assigned_to FROM public.tasks WHERE id=ANY(v_ids) AND status='Completed') ORDER BY id FOR UPDATE;

  -- Process the checked request order, preserving existing per-sibling/clamping behavior.
  FOR v_task IN SELECT t.* FROM jsonb_array_elements(p_expected_tasks) WITH ORDINALITY e(item,n)
    JOIN public.tasks t ON t.id=(e.item->>'id')::uuid ORDER BY e.n
  LOOP
    IF (p_changes ? 'task_hours' OR p_changes ? 'title') AND v_task.status='Completed' AND v_task.assigned_to IS NOT NULL THEN
      v_old_minutes := abs(trunc(coalesce(v_task.task_hours,0))*60
        +abs(trunc((coalesce(v_task.task_hours,0)-trunc(coalesce(v_task.task_hours,0)))*100)));
      v_minutes := CASE WHEN p_changes ? 'task_hours' THEN p_new_minutes ELSE v_old_minutes END;
      v_delta := v_minutes-v_old_minutes;
      IF v_delta<>0 OR p_changes ? 'title' THEN
        IF v_delta<>0 THEN
          UPDATE public.profiles SET
            hours_approved=greatest(0,coalesce(hours_approved,0)+v_delta),
            -- JavaScript Math.round: negative half ties round toward +infinity.
            points=greatest(0,coalesce(points,0)+floor(v_delta/60*10+0.5))
            WHERE id=v_task.assigned_to;
          IF NOT FOUND THEN RAISE EXCEPTION 'Profile reward edit did not apply'; END IF;
        END IF;
        SELECT count(*),(array_agg(id))[1] INTO v_log_count,v_log_id
          FROM public.hour_logs WHERE task_id=v_task.id AND user_id=v_task.assigned_to;
        IF v_log_count>1 THEN RAISE EXCEPTION 'Multiple Mission reward logs; reconciliation required'; END IF;
        IF v_log_count=1 THEN
          UPDATE public.hour_logs SET amount=greatest(0,v_minutes),
            description=CASE WHEN p_changes ? 'title' THEN coalesce(p_changes->>'title','null')||' - Task completed' ELSE description END
            WHERE id=v_log_id;
          IF NOT FOUND THEN RAISE EXCEPTION 'Mission reward log edit did not apply'; END IF;
        ELSIF v_minutes>0 THEN
          INSERT INTO public.hour_logs(user_id,amount,description,status,approved_by,date,is_test,task_id)
            VALUES(v_task.assigned_to,v_minutes,
              (CASE WHEN p_changes ? 'title' THEN coalesce(p_changes->>'title','null') ELSE coalesce(v_task.title,'null') END)||' - Task completed',
              'Approved',v_task.assigned_by,now(),coalesce(v_task.is_test,false),v_task.id);
          IF NOT FOUND THEN RAISE EXCEPTION 'Mission reward log insert did not apply'; END IF;
        END IF;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.tasks SET
    title=CASE WHEN p_changes ? 'title' THEN v_change.title ELSE title END,
    description=CASE WHEN p_changes ? 'description' THEN v_change.description ELSE description END,
    resources_link=CASE WHEN p_changes ? 'resources_link' THEN v_change.resources_link ELSE resources_link END,
    deadline=CASE WHEN p_changes ? 'deadline' THEN v_change.deadline ELSE deadline END,
    task_hours=CASE WHEN p_changes ? 'task_hours' THEN v_change.task_hours ELSE task_hours END,
    team=CASE WHEN p_changes ? 'team' THEN v_change.team ELSE team END
    WHERE id=ANY(v_ids);
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>cardinality(v_ids) THEN RAISE EXCEPTION 'Incomplete Mission group edit'; END IF;
  SELECT * INTO STRICT v_anchor FROM public.tasks WHERE id=p_task_id;
  RETURN to_jsonb(v_anchor);
END;
$function$;

CREATE FUNCTION public.apply_task_delete_atomic(p_task_id uuid,p_expected_tasks jsonb,p_group boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_ids uuid[];
  v_actual jsonb;
  v_expected jsonb;
  v_anchor public.tasks%ROWTYPE;
  v_task public.tasks%ROWTYPE;
  v_minutes numeric;
  v_before integer;
  v_count integer;
BEGIN
  SELECT array_agg((e->>'id')::uuid ORDER BY (e->>'id')::uuid),
    jsonb_agg(e ORDER BY (e->>'id')::uuid) INTO v_ids,v_expected
    FROM jsonb_array_elements(p_expected_tasks) e;
  IF coalesce(cardinality(v_ids),0)=0 OR NOT (p_task_id=ANY(v_ids))
    OR cardinality(v_ids)<>(SELECT count(DISTINCT id) FROM unnest(v_ids) id) THEN
    RAISE EXCEPTION 'Invalid checked Mission manifest' USING ERRCODE='22023';
  END IF;
  PERFORM id FROM public.tasks WHERE id=ANY(v_ids) ORDER BY id FOR UPDATE;
  SELECT jsonb_agg(to_jsonb(t) ORDER BY t.id) INTO v_actual FROM public.tasks t WHERE id=ANY(v_ids);
  IF v_actual IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'Missions changed; reload before retrying' USING ERRCODE='40001';
  END IF;
  SELECT * INTO STRICT v_anchor FROM public.tasks WHERE id=p_task_id;
  IF p_group THEN
    IF v_anchor.task_group_id IS NULL OR v_ids IS DISTINCT FROM
      (SELECT array_agg(id ORDER BY id) FROM public.tasks WHERE task_group_id=v_anchor.task_group_id) THEN
      RAISE EXCEPTION 'Mission group changed; reload before retrying' USING ERRCODE='40001';
    END IF;
  ELSIF v_ids IS DISTINCT FROM ARRAY[p_task_id] THEN
    RAISE EXCEPTION 'Single Mission manifest required' USING ERRCODE='22023';
  END IF;
  -- Includes logs affected by the existing ON DELETE SET NULL FK, even when not reward logs.
  PERFORM id FROM public.hour_logs WHERE task_id=ANY(v_ids) ORDER BY id FOR UPDATE;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
  PERFORM id FROM public.profiles WHERE id IN
    (SELECT assigned_to FROM public.tasks WHERE id=ANY(v_ids) AND status='Completed'
     UNION SELECT user_id FROM public.hour_logs WHERE task_id=ANY(v_ids)) ORDER BY id FOR UPDATE;
  FOR v_task IN SELECT t.* FROM jsonb_array_elements(p_expected_tasks) WITH ORDINALITY e(item,n)
    JOIN public.tasks t ON t.id=(e.item->>'id')::uuid ORDER BY e.n
  LOOP
    IF v_task.status='Completed' AND v_task.assigned_to IS NOT NULL THEN
      v_minutes:=abs(trunc(coalesce(v_task.task_hours,0))*60
        +abs(trunc((coalesce(v_task.task_hours,0)-trunc(coalesce(v_task.task_hours,0)))*100)));
      -- Preserve deletion semantics: NO new manual points reversal.
      UPDATE public.profiles SET hours_approved=greatest(0,coalesce(hours_approved,0)-v_minutes),
        tasks_completed=greatest(0,coalesce(tasks_completed,0)-1) WHERE id=v_task.assigned_to;
      IF NOT FOUND THEN RAISE EXCEPTION 'Profile reward deletion did not apply'; END IF;
      SELECT count(*) INTO v_before FROM public.hour_logs WHERE task_id=v_task.id AND user_id=v_task.assigned_to;
      DELETE FROM public.hour_logs WHERE task_id=v_task.id AND user_id=v_task.assigned_to;
      GET DIAGNOSTICS v_count=ROW_COUNT;
      IF v_count<>v_before THEN RAISE EXCEPTION 'Incomplete Mission reward log deletion'; END IF;
    END IF;
  END LOOP;
  DELETE FROM public.tasks WHERE id=ANY(v_ids);
  GET DIAGNOSTICS v_count=ROW_COUNT;
  IF v_count<>cardinality(v_ids) THEN RAISE EXCEPTION 'Incomplete Mission group deletion'; END IF;
  IF EXISTS(SELECT 1 FROM public.hour_logs WHERE task_id=ANY(v_ids)) THEN
    RAISE EXCEPTION 'Unreconciled Mission log references';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.apply_task_edit_atomic(uuid,jsonb,boolean,jsonb,numeric) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.apply_task_delete_atomic(uuid,jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.apply_task_edit_atomic(uuid,jsonb,boolean,jsonb,numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_task_delete_atomic(uuid,jsonb,boolean) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
