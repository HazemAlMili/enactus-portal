-- Separately owner-approved and tested locally. NOT a production authorization.
-- Durable service-only journal; Auth creation/ban/unban stay outside PostgreSQL.
BEGIN;
CREATE TABLE public.recruitment_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL, request_key uuid NOT NULL,
  canonical_email text NOT NULL CHECK(canonical_email = lower(btrim(canonical_email))),
  payload_digest text NOT NULL, profile_payload jsonb NOT NULL,
  mission_templates jsonb NOT NULL CHECK(jsonb_typeof(mission_templates)='array'),
  is_test boolean NOT NULL, auth_user_id uuid,
  state text NOT NULL DEFAULT 'reserved'
    CHECK(state IN('reserved','auth_created','finalized','completed','needs_reconciliation')),
  lease_token uuid NOT NULL, lease_until timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(actor_id,request_key)
);
CREATE UNIQUE INDEX recruitment_one_active_email ON public.recruitment_operations(canonical_email)
  WHERE state <> 'completed';
ALTER TABLE public.recruitment_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.recruitment_operations FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.recruitment_operations TO service_role;

CREATE FUNCTION public.reserve_recruitment_operation(
 p_actor uuid,p_key uuid,p_digest text,p_profile jsonb,p_templates jsonb,p_test boolean,p_lease uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $body$
DECLARE j public.recruitment_operations%ROWTYPE; e text := lower(btrim(p_profile->>'email'));
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(e,2026101933));
 SELECT * INTO j FROM public.recruitment_operations WHERE actor_id=p_actor AND request_key=p_key FOR UPDATE;
 IF FOUND THEN
  IF j.payload_digest<>p_digest OR j.canonical_email<>e OR j.is_test IS DISTINCT FROM p_test
    THEN RAISE EXCEPTION 'Operation payload mismatch'; END IF;
  IF j.state='completed' THEN RETURN to_jsonb(j); END IF;
  IF j.lease_until>clock_timestamp() AND j.lease_token<>p_lease THEN RAISE EXCEPTION 'Operation busy'; END IF;
  UPDATE public.recruitment_operations SET lease_token=p_lease,lease_until=clock_timestamp()+interval '120 seconds',updated_at=now()
    WHERE id=j.id RETURNING * INTO j;
  RETURN to_jsonb(j);
 END IF;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE email=e)
   OR EXISTS(SELECT 1 FROM public.recruitment_operations WHERE canonical_email=e AND state<>'completed')
   THEN RAISE EXCEPTION 'Email exists or operation needs reconciliation'; END IF;
 INSERT INTO public.recruitment_operations(actor_id,request_key,canonical_email,payload_digest,
    profile_payload,mission_templates,is_test,lease_token,lease_until)
  VALUES(p_actor,p_key,e,p_digest,p_profile,p_templates,p_test,p_lease,clock_timestamp()+interval '120 seconds') RETURNING * INTO j;
 RETURN to_jsonb(j);
END;$body$;

CREATE FUNCTION public.finalize_recruitment_operation(p_operation uuid,p_lease uuid,p_auth_user uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $body$
DECLARE j public.recruitment_operations%ROWTYPE; p public.profiles%ROWTYPE;
 t public.tasks%ROWTYPE; item jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(20261019,32);
 SELECT * INTO STRICT j FROM public.recruitment_operations WHERE id=p_operation FOR UPDATE;
 IF j.auth_user_id IS DISTINCT FROM p_auth_user OR j.lease_token IS DISTINCT FROM p_lease
   OR j.lease_until<clock_timestamp() THEN RAISE EXCEPTION 'Operation identity or lease mismatch'; END IF;
 IF j.state IN('finalized','completed') THEN
   SELECT * INTO STRICT p FROM public.profiles WHERE id=p_auth_user; RETURN to_jsonb(p);
 END IF;
 IF j.state<>'auth_created' THEN RAISE EXCEPTION 'Auth reconciliation required'; END IF;
 -- Controller must verify Auth UUID + internal operation marker + canonical email.
 -- Only a newly created, banned Auth identity's skeleton may be finalized.
 SELECT * INTO STRICT p FROM public.profiles WHERE id=p_auth_user FOR UPDATE;
 IF p.email IS DISTINCT FROM j.canonical_email THEN RAISE EXCEPTION 'Skeleton identity mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM public.tasks WHERE assigned_to=p_auth_user)
   THEN RAISE EXCEPTION 'Existing assignments require manual reconciliation'; END IF;
 p := jsonb_populate_record(p,j.profile_payload);
 UPDATE public.profiles SET name=p.name,email=j.canonical_email,role=p.role,department=p.department,
   team=p.team,position=p.position,responsible_departments=p.responsible_departments,title=p.title,is_test=j.is_test
   WHERE id=p_auth_user RETURNING * INTO p;
 FOR item IN SELECT value FROM jsonb_array_elements(j.mission_templates) LOOP
   t := jsonb_populate_record(NULL::public.tasks,item);
   INSERT INTO public.tasks(title,description,assigned_to,assigned_by,department,team,score_value,
       task_hours,target_position,resources_link,status,is_test)
     VALUES(t.title,t.description,p_auth_user,t.assigned_by,t.department,t.team,t.score_value,
       t.task_hours,t.target_position,t.resources_link,'Pending',j.is_test);
 END LOOP;
 -- Same transaction as profile + all assignments: retry cannot copy twice.
 UPDATE public.recruitment_operations SET state='finalized',updated_at=now() WHERE id=j.id;
 RETURN to_jsonb(p);
END;$body$;
REVOKE ALL ON FUNCTION public.reserve_recruitment_operation(uuid,uuid,text,jsonb,jsonb,boolean,uuid),
 public.finalize_recruitment_operation(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_recruitment_operation(uuid,uuid,text,jsonb,jsonb,boolean,uuid),
 public.finalize_recruitment_operation(uuid,uuid,uuid) TO service_role;
COMMIT;
