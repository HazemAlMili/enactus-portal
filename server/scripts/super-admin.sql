-- ============================================================
-- ENACTUS PORTAL — Super Admin Integration (REVISED)
-- ============================================================

-- STEP 1: Add 'super_admin' to user_role ENUM
-- Note: Run this separately if you get an error when running the entire script.
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'super_admin' BEFORE 'General President';

-- STEP 2: Update RLS Policies
-- We cast 'role' to text to avoid "unsafe use of new enum value" within the same transaction.

-- 2.1 Update Profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "profiles_super_admin_all" ON public.profiles;
CREATE POLICY "profiles_super_admin_all"
  ON public.profiles FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() AND role::text = 'super_admin'
    )
  );

-- 2.2 Update Tasks
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tasks_super_admin_all" ON public.tasks;
CREATE POLICY "tasks_super_admin_all"
  ON public.tasks FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() AND role::text = 'super_admin'
    )
  );

-- 2.3 Update Hour Logs
ALTER TABLE public.hour_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "hour_logs_super_admin_all" ON public.hour_logs;
CREATE POLICY "hour_logs_super_admin_all"
  ON public.hour_logs FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() AND role::text = 'super_admin'
    )
  );

-- 2.4 Update specific authorized policies
DROP POLICY IF EXISTS "hour_logs_select_authorized" ON public.hour_logs;
CREATE POLICY "hour_logs_select_authorized"
  ON public.hour_logs FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id OR
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
      AND (role::text IN ('HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'Head', 'Vice Head', 'super_admin'))
    )
  );

DROP POLICY IF EXISTS "tasks_select_authorized" ON public.tasks;
CREATE POLICY "tasks_select_authorized"
  ON public.tasks FOR SELECT TO authenticated
  USING (
    auth.uid() = assigned_to OR
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
      AND (role::text IN ('HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'Head', 'Vice Head', 'super_admin'))
    )
  );
