-- Separately owner-approved and tested locally. Not a production authorization.
-- One transaction for the existing admin repair's selected batch, no permission changes.
BEGIN;
CREATE FUNCTION public.repair_task_hour_logs_atomic(p_repairs jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $body$
DECLARE item jsonb; l public.hour_logs%ROWTYPE; t public.tasks%ROWTYPE;
 p public.profiles%ROWTYPE; amount_new numeric; delta numeric;
 before_by_user jsonb := '{}'; result jsonb := '[]'; entry record;
BEGIN
 PERFORM pg_advisory_xact_lock(20261019,32);
 IF jsonb_typeof(p_repairs)<>'array' THEN RAISE EXCEPTION 'Invalid repair batch'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(p_repairs)) <>
    (SELECT count(DISTINCT value->'expected_log'->>'id') FROM jsonb_array_elements(p_repairs))
   THEN RAISE EXCEPTION 'Duplicate repair log'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_repairs) ORDER BY value->'expected_log'->>'id' LOOP
  SELECT * INTO STRICT l FROM public.hour_logs WHERE id=(item->'expected_log'->>'id')::uuid FOR UPDATE;
  SELECT * INTO STRICT t FROM public.tasks WHERE id=(item->'expected_task'->>'id')::uuid FOR UPDATE;
  IF to_jsonb(l) IS DISTINCT FROM item->'expected_log' OR to_jsonb(t) IS DISTINCT FROM item->'expected_task'
    THEN RAISE EXCEPTION 'Stale repair snapshot'; END IF;
  amount_new := (item->>'correct_minutes')::numeric;
  IF amount_new IS NULL OR amount_new<>trunc(amount_new) OR amount_new<=l.amount OR amount_new>9999
    OR l.status::text<>'Approved' OR t.assigned_to<>l.user_id THEN RAISE EXCEPTION 'Invalid repair'; END IF;
  SELECT * INTO STRICT p FROM public.profiles WHERE id=l.user_id FOR UPDATE;
  IF NOT before_by_user ? l.user_id::text THEN
   before_by_user := jsonb_set(before_by_user,ARRAY[l.user_id::text],jsonb_build_object('hours',p.hours_approved,'name',p.name,'difference',0));
  END IF;
  delta := amount_new-l.amount;
  before_by_user := jsonb_set(before_by_user,ARRAY[l.user_id::text,'difference'],
    to_jsonb((before_by_user->l.user_id::text->>'difference')::numeric+delta));
 END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(p_repairs) ORDER BY value->'expected_log'->>'id' LOOP
  l := jsonb_populate_record(NULL::public.hour_logs,item->'expected_log');
  amount_new := (item->>'correct_minutes')::numeric; delta := amount_new-l.amount;
  UPDATE public.profiles SET hours_approved=greatest(0,hours_approved+delta),
    points=greatest(0,points+floor(delta/6.0+0.5)) WHERE id=l.user_id;
  -- Aggregate trigger can now overwrite the manual delta exactly once, atomically.
  UPDATE public.hour_logs SET amount=amount_new WHERE id=l.id;
 END LOOP;
 FOR entry IN SELECT key,value FROM jsonb_each(before_by_user) LOOP
  SELECT * INTO STRICT p FROM public.profiles WHERE id=entry.key::uuid;
  result := result || jsonb_build_array(jsonb_build_object('userId',p.id,'name',p.name,
    'reimbursed',(entry.value->>'difference')::numeric,'hoursBefore',(entry.value->>'hours')::numeric,'hoursAfter',p.hours_approved));
 END LOOP;
 RETURN result;
END;$body$;
REVOKE ALL ON FUNCTION public.repair_task_hour_logs_atomic(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.repair_task_hour_logs_atomic(jsonb) TO service_role;
COMMIT;
