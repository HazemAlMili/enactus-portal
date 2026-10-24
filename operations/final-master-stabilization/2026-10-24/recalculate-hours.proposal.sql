-- PROPOSAL ONLY. Local installation requires explicit approval.
-- Canonical option: preserve the existing trigger's fractional hours-only points.
BEGIN;
CREATE OR REPLACE FUNCTION public.recalculate_hours_atomic(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_minutes numeric;
  v_points numeric;
  v_completed integer;
BEGIN
  -- Same lock and lock order as the already approved Mission/hour writers.
  PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
  PERFORM 1 FROM public.profiles WHERE id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found' USING ERRCODE='P0002'; END IF;
  SELECT coalesce(sum(amount),0) INTO v_minutes
    FROM public.hour_logs WHERE user_id=p_user_id AND status='Approved';
  SELECT count(*)::integer INTO v_completed
    FROM public.tasks WHERE assigned_to=p_user_id AND status='Completed';
  -- Existing helper keeps hours, fractional points and team/department totals together.
  -- Its existing implementation/security model is not replaced by this proposal.
  PERFORM public.sync_single_user_aggregates(p_user_id);
  UPDATE public.profiles SET tasks_completed=v_completed WHERE id=p_user_id;
  SELECT points INTO v_points FROM public.profiles WHERE id=p_user_id;
  RETURN jsonb_build_object('message','User profile synchronized successfully',
    'totalHours',v_minutes,'tasksCompleted',v_completed,'totalPoints',v_points);
END;
$function$;
REVOKE ALL ON FUNCTION public.recalculate_hours_atomic(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_hours_atomic(uuid) TO service_role;
COMMIT;
