-- LOCAL TESTING / OWNER REVIEW. No production installation authorized.
-- Profile totals retain their existing approved-hour/point/Mission rules.
-- These functions return trigger, not a new externally callable business RPC.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL search_path=public,pg_temp;
SELECT pg_catalog.pg_advisory_xact_lock(20261019,32);

CREATE OR REPLACE FUNCTION public.enactus_lock_aggregate_writes()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $lock$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(20261019,32);
  RETURN NULL;
END;
$lock$;

CREATE OR REPLACE FUNCTION public.enactus_sync_profile_membership()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $sync$
DECLARE
  old_department public.user_department; new_department public.user_department;
  old_team text; new_team text; target_department public.user_department; target record;
BEGIN
  IF TG_TABLE_SCHEMA<>'public' OR TG_TABLE_NAME<>'profiles' OR TG_WHEN<>'AFTER' OR TG_LEVEL<>'ROW'
  THEN RAISE EXCEPTION 'Profile lifecycle trigger only'; END IF;
  IF TG_OP='UPDATE' AND (OLD.department,OLD.team,OLD.role,OLD.hours_approved)
    IS NOT DISTINCT FROM (NEW.department,NEW.team,NEW.role,NEW.hours_approved) THEN RETURN NULL; END IF;
  IF TG_OP<>'INSERT' THEN old_department:=OLD.department;old_team:=OLD.team; END IF;
  IF TG_OP<>'DELETE' THEN new_department:=NEW.department;new_team:=NEW.team; END IF;

  -- Refresh both original and destination scopes from surviving Member profiles.
  -- No profile/log/task write, no delta counting and no recursive profile trigger.
  FOR target_department IN SELECT DISTINCT d FROM unnest(ARRAY[old_department,new_department]) d
    WHERE d IS NOT NULL ORDER BY d
  LOOP
    INSERT INTO public.departments(name,total_hours,member_count,updated_at)
      SELECT target_department,COALESCE(sum(p.hours_approved),0),count(*)::integer,now()
      FROM public.profiles p WHERE p.department=target_department AND p.role='Member'
    ON CONFLICT(name) DO UPDATE SET total_hours=EXCLUDED.total_hours,member_count=EXCLUDED.member_count,updated_at=EXCLUDED.updated_at
    WHERE (departments.total_hours,departments.member_count) IS DISTINCT FROM (EXCLUDED.total_hours,EXCLUDED.member_count);
  END LOOP;

  FOR target IN SELECT DISTINCT d,t FROM (VALUES(old_department,old_team),(new_department,new_team)) scopes(d,t)
    WHERE d IS NOT NULL AND t IS NOT NULL AND t<>'' ORDER BY d,t
  LOOP
    INSERT INTO public.squads(name,department,total_hours,member_count,updated_at)
      SELECT target.t,target.d,COALESCE(sum(p.hours_approved),0),count(*)::integer,now()
      FROM public.profiles p WHERE p.department=target.d AND p.team=target.t AND p.role='Member'
    ON CONFLICT(name,department) DO UPDATE SET total_hours=EXCLUDED.total_hours,member_count=EXCLUDED.member_count,updated_at=EXCLUDED.updated_at
    WHERE (squads.total_hours,squads.member_count) IS DISTINCT FROM (EXCLUDED.total_hours,EXCLUDED.member_count);
  END LOOP;
  RETURN NULL;
END;
$sync$;
-- B-COUNTER-CASCADE explicitly approved locally2026-11-20. Supports existing
-- GoTrue FK cascades without granting Auth administrators direct cache writes.
ALTER FUNCTION public.enactus_sync_profile_membership() OWNER TO postgres;

REVOKE ALL ON FUNCTION public.enactus_lock_aggregate_writes(),public.enactus_sync_profile_membership() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enactus_lock_aggregate_writes(),public.enactus_sync_profile_membership() TO service_role;

-- Take the shared mutex before the statement's row locks; atomic RPCs already
-- use it. Avatar/name/warning-only updates do not touch aggregate sources.
DROP TRIGGER IF EXISTS enactus_profiles_aggregate_lock ON public.profiles;
CREATE TRIGGER enactus_profiles_aggregate_lock
  BEFORE INSERT OR DELETE OR UPDATE OF department,team,role,hours_approved ON public.profiles
  FOR EACH STATEMENT EXECUTE FUNCTION public.enactus_lock_aggregate_writes();
DROP TRIGGER IF EXISTS enactus_hours_aggregate_lock ON public.hour_logs;
CREATE TRIGGER enactus_hours_aggregate_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.hour_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.enactus_lock_aggregate_writes();
DROP TRIGGER IF EXISTS enactus_profiles_aggregate_sync ON public.profiles;
CREATE TRIGGER enactus_profiles_aggregate_sync
  AFTER INSERT OR DELETE OR UPDATE OF department,team,role,hours_approved ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enactus_sync_profile_membership();
COMMIT;
