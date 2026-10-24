-- Owner approved and tested locally. Production execution remains unapproved.
-- Preserve Auth API and Express service role; contain browser business-data writes/reads.
BEGIN;
REVOKE ALL PRIVILEGES ON TABLE public.profiles,public.tasks,public.hour_logs,
  public.departments,public.squads FROM anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_single_user_aggregates(uuid),
  public.sync_hour_log_aggregates(),public.handle_new_user(),public.set_updated_at()
  FROM PUBLIC,anon,authenticated;
-- Do not change RLS, policy bodies, owner/service privileges, or default privileges here.
COMMIT;
