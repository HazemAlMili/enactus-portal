-- B-COUNTER-CASCADE explicitly APPROVED LOCALLY2026-11-20;not production.
-- Review/retest patch only;001 contains the same approved final definition.
-- The aggregate sync trigger must support existing authorized GoTrue cascades;
-- do not grant Auth administrators direct department/squad write privileges.
BEGIN;
SELECT pg_catalog.pg_advisory_xact_lock(20261019,32);
ALTER FUNCTION public.enactus_sync_profile_membership() SECURITY DEFINER;
ALTER FUNCTION public.enactus_sync_profile_membership() OWNER TO postgres;
ALTER FUNCTION public.enactus_sync_profile_membership() SET search_path=pg_catalog,public,pg_temp;
REVOKE ALL ON FUNCTION public.enactus_sync_profile_membership() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enactus_sync_profile_membership() TO service_role;
COMMIT;
