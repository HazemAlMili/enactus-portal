-- PROPOSAL ONLY: production DATA CORRECTION IS NOT AUTHORIZED.
-- Preview:2026-11-20T01:35:59Z,project yhmopobdjdnzdhflqooy,exact3cache UUIDs.
-- Requires separate owner approval,verified backup and correct-project check.
-- Do not automatically set the approval session flag or include this in001.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $approval$ BEGIN
  IF current_setting('enactus.approved_counter_repair',true) IS DISTINCT FROM '20261120-three-reviewed-cache-rows'
  THEN RAISE EXCEPTION 'PRODUCTION_DATA_REPAIR_NOT_APPROVED'; END IF;
END $approval$;
SELECT pg_catalog.pg_advisory_xact_lock(20261019,32);
LOCK TABLE public.profiles IN SHARE MODE;
SELECT id FROM public.departments WHERE id IN ('f2033fdd-adc4-469e-bf2c-b6d0e072abd7','19ea7b69-921a-4f13-9e5a-14456a213e0b') ORDER BY id FOR UPDATE;
SELECT id FROM public.squads WHERE id='c078f0c9-fd9c-4b7e-bc53-52e39dd08029' FOR UPDATE;
DO $preflight$
BEGIN
  IF (SELECT count(*) FROM public.departments WHERE
      (id='f2033fdd-adc4-469e-bf2c-b6d0e072abd7' AND name='IT') OR
      (id='19ea7b69-921a-4f13-9e5a-14456a213e0b' AND name='PR-FR'))<>2 OR
     NOT EXISTS(SELECT 1 FROM public.squads WHERE id='c078f0c9-fd9c-4b7e-bc53-52e39dd08029' AND name='Frontend' AND department='IT')
  THEN RAISE EXCEPTION 'REVIEWED_CACHE_IDENTITIES_CHANGED'; END IF;
  IF EXISTS(SELECT 1 FROM public.profiles WHERE role='Member' AND department IN ('IT','PR-FR'))
  THEN RAISE EXCEPTION 'SOURCE_CHANGED_REFRESH_PREVIEW_AND_APPROVAL'; END IF;
  IF EXISTS(SELECT 1 FROM public.departments WHERE id IN('f2033fdd-adc4-469e-bf2c-b6d0e072abd7','19ea7b69-921a-4f13-9e5a-14456a213e0b')
    AND NOT ((total_hours=120 AND member_count=1) OR (total_hours=0 AND member_count=0))) OR
     EXISTS(SELECT 1 FROM public.squads WHERE id='c078f0c9-fd9c-4b7e-bc53-52e39dd08029'
    AND NOT ((total_hours=120 AND member_count=1) OR (total_hours=0 AND member_count=0)))
  THEN RAISE EXCEPTION 'CACHE_PREVIEW_CHANGED'; END IF;
END $preflight$;
UPDATE public.departments SET total_hours=0,member_count=0,updated_at=now()
 WHERE id IN('f2033fdd-adc4-469e-bf2c-b6d0e072abd7','19ea7b69-921a-4f13-9e5a-14456a213e0b')
 AND (total_hours,member_count) IS DISTINCT FROM (0,0);
UPDATE public.squads SET total_hours=0,member_count=0,updated_at=now()
 WHERE id='c078f0c9-fd9c-4b7e-bc53-52e39dd08029' AND (total_hours,member_count) IS DISTINCT FROM (0,0);
COMMIT;
