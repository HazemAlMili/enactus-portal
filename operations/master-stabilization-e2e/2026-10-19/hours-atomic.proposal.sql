-- Owner approved local installation/controller integration; isolated tests executed.
-- Not a production installer. Requires the separately approved Mission lock convention.
BEGIN;
CREATE FUNCTION public.mutate_hour_log_atomic(
  p_operation text, p_log jsonb, p_expected jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public, pg_temp AS $body$
DECLARE
  v_old public.hour_logs%ROWTYPE;
  v_new public.hour_logs%ROWTYPE;
  v_user uuid;
  v_delta numeric := 0;
  v_points_delta numeric := 0;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
  IF p_operation = 'create' THEN
    v_new := jsonb_populate_record(NULL::public.hour_logs, p_log);
    v_user := v_new.user_id;
    IF v_new.amount IS NULL OR v_new.amount = 0 OR v_new.amount <> trunc(v_new.amount)
       OR abs(v_new.amount) > 9999 OR v_new.status::text NOT IN ('Pending','Approved')
       OR v_new.task_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid independent hour log'; END IF;
    IF v_new.status::text = 'Approved' THEN
      v_delta := v_new.amount;
      v_points_delta := floor(v_new.amount / 6.0 + 0.5); -- JS Math.round, including negative ties
    END IF;
  ELSIF p_operation IN ('status','delete') THEN
    SELECT * INTO STRICT v_old FROM public.hour_logs
      WHERE id = (p_expected->>'id')::uuid FOR UPDATE;
    IF to_jsonb(v_old) IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Stale hour log'; END IF;
    v_user := v_old.user_id;
    IF p_operation = 'delete' THEN
      IF v_old.status::text = 'Approved' THEN
        v_delta := -v_old.amount;
        v_points_delta := -floor(v_old.amount / 6.0 + 0.5);
      END IF;
    ELSE
      IF p_log->>'status' IS NULL OR p_log->>'status' NOT IN ('Pending','Approved','Rejected')
        THEN RAISE EXCEPTION 'Invalid status'; END IF;
      IF p_log->>'status' = 'Approved' AND v_old.status::text <> 'Approved' THEN
        v_delta := v_old.amount; v_points_delta := floor(v_old.amount / 6.0 + 0.5);
      ELSIF p_log->>'status' <> 'Approved' AND v_old.status::text = 'Approved' THEN
        v_delta := -v_old.amount; v_points_delta := -floor(v_old.amount / 6.0 + 0.5);
      END IF;
    END IF;
  ELSE RAISE EXCEPTION 'Invalid operation'; END IF;
  PERFORM 1 FROM public.profiles WHERE id = v_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing profile'; END IF;
  IF v_delta <> 0 THEN
    UPDATE public.profiles SET hours_approved = greatest(0,hours_approved + v_delta),
      points = greatest(0,points + v_points_delta) WHERE id = v_user;
  END IF;
  IF p_operation = 'create' THEN
    INSERT INTO public.hour_logs(user_id,amount,description,date,status,is_test,approved_by)
      VALUES(v_new.user_id,v_new.amount,v_new.description,coalesce(v_new.date,now()),
        v_new.status,coalesce(v_new.is_test,false),v_new.approved_by) RETURNING * INTO v_new;
  ELSIF p_operation = 'status' THEN
    UPDATE public.hour_logs SET status = (p_log->>'status')::public.hour_status,
      approved_by = CASE WHEN p_log->>'status' = 'Approved' AND v_old.status::text <> 'Approved'
        THEN (p_log->>'approved_by')::uuid ELSE approved_by END
      WHERE id = v_old.id RETURNING * INTO v_new;
  ELSE
    DELETE FROM public.hour_logs WHERE id = v_old.id;
    RETURN jsonb_build_object('message','Hour log deleted successfully');
  END IF;
  RETURN to_jsonb(v_new);
END;
$body$;
REVOKE ALL ON FUNCTION public.mutate_hour_log_atomic(text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mutate_hour_log_atomic(text,jsonb,jsonb) TO service_role;
COMMIT;
