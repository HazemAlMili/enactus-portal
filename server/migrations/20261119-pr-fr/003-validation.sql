-- Read-only pre/postflight; inspect results, not a repair script.
BEGIN READ ONLY;
SELECT enumlabel,enumsortorder FROM pg_enum WHERE enumtypid='public.user_department'::regtype ORDER BY enumsortorder;
SELECT id,name,total_hours,member_count FROM public.departments WHERE name IN ('PR','FR','PR-FR') ORDER BY name;
SELECT department,role,is_test,count(*) FROM public.profiles WHERE department IN ('PR','FR','PR-FR') GROUP BY department,role,is_test;
SELECT count(*) AS legacy_tasks FROM public.tasks WHERE department IN ('PR','FR');
SELECT count(*) AS unfinished_recruitments FROM public.recruitment_operations WHERE state<>'completed';
SELECT name,count(*) FROM public.squads WHERE department IN ('PR','FR','PR-FR') GROUP BY name HAVING count(*)>1;
SELECT d.name,d.total_hours,d.member_count,COALESCE(sum(p.hours_approved),0) AS expected_minutes,count(p.id) AS expected_members
FROM public.departments d LEFT JOIN public.profiles p ON p.department=d.name AND p.role='Member'
WHERE d.name IN ('PR','FR','PR-FR') GROUP BY d.id,d.name,d.total_hours,d.member_count;
ROLLBACK;
