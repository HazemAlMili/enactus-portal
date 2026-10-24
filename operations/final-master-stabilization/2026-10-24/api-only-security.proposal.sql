-- PROPOSAL ONLY. No production authorization is implied.
-- Prerequisite: existing approved local RPC/journal package already installed.
BEGIN;
DO $block$
DECLARE v_table text; v_policy record;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['profiles','tasks','hour_logs','squads','departments','recruitment_operations'] LOOP
    IF to_regclass(format('public.%I',v_table)) IS NULL THEN
      RAISE EXCEPTION 'Missing expected business table: %',v_table;
    END IF;
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated',v_table);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',v_table);
    FOR v_policy IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=v_table LOOP
      EXECUTE format('DROP POLICY %I ON public.%I',v_policy.policyname,v_table);
    END LOOP;
    EXECUTE format('CREATE POLICY enactus_express_only ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',v_table);
  END LOOP;
END;
$block$;
-- Current architecture uses public-schema business RPCs only through Express/service_role.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
-- Tables/sequences: future postgres-owned public objects only.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
-- P3a separately approved locally: schema REVOKE cannot remove the implicit
-- global PUBLIC EXECUTE. Existing functions/other owners' defaults are unchanged.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
COMMIT;
