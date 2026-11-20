-- LOCAL TESTED MIGRATION PROPOSAL. Production requires a fresh verified backup,
-- writer maintenance window, preflight review and separate owner approval.
-- Requires001 committed and the installed recruitment/aggregate schema package.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = public, pg_temp;
SELECT pg_catalog.pg_advisory_xact_lock(20261019,32);
LOCK TABLE public.profiles, public.tasks, public.hour_logs,
  public.recruitment_operations, public.squads, public.departments IN SHARE ROW EXCLUSIVE MODE;

-- Histories are immutable. An unfinished legacy job must be reconciled before
-- migrating; never change its snapshots/digest or silently reactivate its Auth user.
DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.recruitment_operations
    WHERE state <> 'completed' AND (
      profile_payload->>'department' IN ('PR','FR') OR
      profile_payload->>'title' IN ('HR Coordinator - PR','HR Coordinator - FR') OR
      EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(profile_payload->'responsible_departments','[]'::jsonb)) d WHERE d IN ('PR','FR')) OR
      EXISTS (SELECT 1 FROM jsonb_array_elements(mission_templates) t WHERE t->>'department' IN ('PR','FR'))
    )
  ) THEN RAISE EXCEPTION 'PRFR_PENDING_RECRUITMENT: reconcile unfinished legacy operations first'; END IF;
  -- Multiple Head records from separate predecessor departments need an explicit
  -- organizational decision. This guard does not invent a one-Head-per-dept rule.
  IF EXISTS (
    SELECT 1 FROM public.profiles WHERE role='Head' AND department IN ('PR','FR','PR-FR')
    GROUP BY is_test HAVING count(DISTINCT department)>1
  ) THEN RAISE EXCEPTION 'PRFR_LEADERSHIP_REVIEW: review the combined Head scopes before migration'; END IF;
END
$guard$;

CREATE TEMP TABLE recovery_prfr_journal_before ON COMMIT DROP AS
  SELECT id, md5(to_jsonb(j)::text) AS fingerprint
  FROM public.recruitment_operations j;
CREATE TEMP TABLE recovery_prfr_identity_before ON COMMIT DROP AS
  SELECT id, md5((to_jsonb(p)-'department'-'title'-'responsible_departments'-'updated_at')::text) AS fingerprint
  FROM public.profiles p;
CREATE TEMP TABLE recovery_prfr_tasks_before ON COMMIT DROP AS
  SELECT id,md5((to_jsonb(t)-'department'-'updated_at')::text) AS fingerprint
  FROM public.tasks t;

-- Preserve the canonical row ID if it already exists. Legacy department/squad
-- IDs remain as historical metadata; no UNIQUE-conflicting rename or deletion.
INSERT INTO public.departments(name) VALUES ('PR-FR') ON CONFLICT(name) DO NOTHING;
INSERT INTO public.squads(name,department)
  SELECT DISTINCT name, 'PR-FR'::public.user_department FROM public.squads WHERE department IN ('PR','FR')
  ON CONFLICT(name,department) DO NOTHING;

UPDATE public.profiles SET department='PR-FR' WHERE department IN ('PR','FR');
UPDATE public.tasks SET department='PR-FR' WHERE department IN ('PR','FR');
UPDATE public.profiles SET title='HR Coordinator - PR-FR'
  WHERE department='HR' AND title IN ('HR Coordinator - PR','HR Coordinator - FR');

-- Keep the first occurrence order while mapping/de-duplicating responsibilities.
UPDATE public.profiles p SET responsible_departments = (
  SELECT COALESCE(array_agg(mapped ORDER BY first_ordinal), '{}'::public.user_department[])
  FROM (
    SELECT CASE WHEN d IN ('PR','FR') THEN 'PR-FR'::public.user_department ELSE d END AS mapped,
      min(ordinality) AS first_ordinal
    FROM unnest(p.responsible_departments) WITH ORDINALITY AS source(d,ordinality)
    GROUP BY CASE WHEN d IN ('PR','FR') THEN 'PR-FR'::public.user_department ELSE d END
  ) unique_departments
) WHERE 'PR'=ANY(responsible_departments) OR 'FR'=ANY(responsible_departments);

INSERT INTO public.squads(name,department)
  SELECT DISTINCT team,department FROM public.profiles
  WHERE department='PR-FR' AND role='Member' AND team IS NOT NULL AND team<>''
  ON CONFLICT(name,department) DO NOTHING;

-- Counters are sourced from Member profiles, not sums of untrusted old caches.
-- Preserve the installed aggregate convention (all Member test partitions).
UPDATE public.departments d SET total_hours=s.hours,member_count=s.members,updated_at=now()
FROM (
  SELECT d0.id,COALESCE(sum(p.hours_approved),0) AS hours,count(p.id)::integer AS members
  FROM public.departments d0 LEFT JOIN public.profiles p ON p.department=d0.name AND p.role='Member'
  WHERE d0.name IN ('PR','FR','PR-FR') GROUP BY d0.id
) s WHERE d.id=s.id AND (d.total_hours,d.member_count) IS DISTINCT FROM (s.hours,s.members);
UPDATE public.squads s0 SET total_hours=s.hours,member_count=s.members,updated_at=now()
FROM (
  SELECT q.id,COALESCE(sum(p.hours_approved),0) AS hours,count(p.id)::integer AS members
  FROM public.squads q LEFT JOIN public.profiles p
    ON p.department=q.department AND p.team=q.name AND p.role='Member'
  WHERE q.department IN ('PR','FR','PR-FR') GROUP BY q.id
) s WHERE s0.id=s.id AND (s0.total_hours,s0.member_count) IS DISTINCT FROM (s.hours,s.members);

DO $verify$
BEGIN
  IF EXISTS(SELECT 1 FROM public.profiles WHERE department IN ('PR','FR')) OR
     EXISTS(SELECT 1 FROM public.tasks WHERE department IN ('PR','FR')) OR
     EXISTS(SELECT 1 FROM public.profiles WHERE 'PR'=ANY(responsible_departments) OR 'FR'=ANY(responsible_departments)) OR
     EXISTS(SELECT 1 FROM public.profiles WHERE department='HR' AND title IN ('HR Coordinator - PR','HR Coordinator - FR'))
  THEN RAISE EXCEPTION 'PRFR_VALIDATION_FAILED'; END IF;
  IF EXISTS (
    SELECT 1 FROM recovery_prfr_identity_before b FULL JOIN public.profiles p ON p.id=b.id
    WHERE b.id IS NULL OR p.id IS NULL OR b.fingerprint IS DISTINCT FROM
      md5((to_jsonb(p)-'department'-'title'-'responsible_departments'-'updated_at')::text)
  ) THEN RAISE EXCEPTION 'PRFR_IDENTITY_CHANGED'; END IF;
  IF EXISTS (
    SELECT 1 FROM recovery_prfr_tasks_before b FULL JOIN public.tasks t ON t.id=b.id
    WHERE b.id IS NULL OR t.id IS NULL OR b.fingerprint IS DISTINCT FROM md5((to_jsonb(t)-'department'-'updated_at')::text)
  ) THEN RAISE EXCEPTION 'PRFR_MISSION_CHANGED'; END IF;
  IF EXISTS (
    SELECT 1 FROM recovery_prfr_journal_before b FULL JOIN public.recruitment_operations j ON j.id=b.id
    WHERE b.id IS NULL OR j.id IS NULL OR b.fingerprint IS DISTINCT FROM md5(to_jsonb(j)::text)
  ) THEN RAISE EXCEPTION 'PRFR_HISTORY_CHANGED'; END IF;
END
$verify$;
COMMIT;
