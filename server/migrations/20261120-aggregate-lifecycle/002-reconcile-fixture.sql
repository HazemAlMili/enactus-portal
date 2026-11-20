-- DISPOSABLE FIXTURES ONLY. Never a production-wide repair command.
-- Production reconciliation needs a separately reviewed UUID-scoped proposal.
BEGIN;
DO $guard$ BEGIN
  IF current_database()<>'enactus_ticket3_fixture' AND current_database()!~'^prfr_fixture_[0-9]+$'
  THEN RAISE EXCEPTION 'DISPOSABLE_DATABASE_ONLY'; END IF;
END $guard$;
SELECT pg_catalog.pg_advisory_xact_lock(20261019,32);
LOCK TABLE public.profiles IN SHARE MODE;
INSERT INTO public.departments(name)
  SELECT DISTINCT department FROM public.profiles WHERE department IS NOT NULL AND role='Member'
  ON CONFLICT(name) DO NOTHING;
INSERT INTO public.squads(name,department)
  SELECT DISTINCT team,department FROM public.profiles WHERE department IS NOT NULL AND team IS NOT NULL AND team<>'' AND role='Member'
  ON CONFLICT(name,department) DO NOTHING;
UPDATE public.departments d SET total_hours=s.hours,member_count=s.members,updated_at=now()
FROM (
  SELECT d0.id,COALESCE(sum(p.hours_approved),0) AS hours,count(p.id)::integer AS members
  FROM public.departments d0 LEFT JOIN public.profiles p ON p.department=d0.name AND p.role='Member' GROUP BY d0.id
) s WHERE d.id=s.id AND (d.total_hours,d.member_count) IS DISTINCT FROM (s.hours,s.members);
UPDATE public.squads q SET total_hours=s.hours,member_count=s.members,updated_at=now()
FROM (
  SELECT q0.id,COALESCE(sum(p.hours_approved),0) AS hours,count(p.id)::integer AS members
  FROM public.squads q0 LEFT JOIN public.profiles p ON p.department=q0.department AND p.team=q0.name AND p.role='Member' GROUP BY q0.id
) s WHERE q.id=s.id AND (q.total_hours,q.member_count) IS DISTINCT FROM (s.hours,s.members);
COMMIT;
