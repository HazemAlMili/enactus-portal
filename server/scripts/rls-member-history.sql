-- ============================================================
-- ENACTUS PORTAL — Security Patch: RLS Enforcement for Member History
-- ============================================================

-- 1. Tighten hour_logs SELECT policy
-- Only allows a user to see their own logs OR authorized roles to see all logs.
DROP POLICY IF EXISTS "hour_logs_select_authenticated" ON public.hour_logs;

CREATE POLICY "hour_logs_select_authorized"
  ON public.hour_logs FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id OR
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
      AND (role::text IN ('super_admin', 'HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'Head', 'Vice Head'))
    )
  );

-- 2. Tighten tasks SELECT policy
-- Only allows a user to see their assigned tasks OR authorized roles to see all tasks.
DROP POLICY IF EXISTS "tasks_select_authenticated" ON public.tasks;

CREATE POLICY "tasks_select_authorized"
  ON public.tasks FOR SELECT TO authenticated
  USING (
    auth.uid() = assigned_to OR
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
      AND (role::text IN ('super_admin', 'HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'Head', 'Vice Head'))
    )
  );

-- 3. Profiles: Although everyone can see names/roles for the leaderboard, 
-- warnings should technically be protected if possible at a column level.
-- Since Supabase RLS is row-level, we rely on the backend API to filter 
-- 'warnings' data for regular members in other views.
-- However, we ensure that ONLY authorized roles can reach the history endpoint anyway.
