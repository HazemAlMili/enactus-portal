-- Proposal only. Auth identity must be created banned through the Admin API first.
-- No schema/RLS/grant/password/session changes; exact two profile rows only.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='20s';
SELECT pg_catalog.pg_advisory_xact_lock(20261019,32);
DO $guard$
DECLARE old_profile public.profiles%ROWTYPE; new_profile public.profiles%ROWTYPE;
BEGIN
 IF current_setting('enactus.account_split_approved',true) IS DISTINCT FROM 'owner-superadmin-kareem-20261120' THEN RAISE EXCEPTION 'ACCOUNT_SPLIT_APPROVAL_REQUIRED'; END IF;
 SELECT * INTO STRICT old_profile FROM public.profiles WHERE id='214bde9b-1cd0-4c2d-a706-3a192480b800' FOR UPDATE;
 SELECT * INTO STRICT new_profile FROM public.profiles WHERE id='1bf5390f-3382-4738-bae1-caf574a51cd5' FOR UPDATE;
 IF old_profile.email IS DISTINCT FROM 'kareem.mohamed@enactus.com' OR old_profile.department::text IS DISTINCT FROM 'IT' OR NOT ((old_profile.role::text,old_profile.title,old_profile.is_highboard) IS NOT DISTINCT FROM ('super_admin','System Root',false) OR (old_profile.role::text,old_profile.title,old_profile.is_highboard) IS NOT DISTINCT FROM ('Head','IT Head',true)) THEN RAISE EXCEPTION 'EXISTING_IDENTITY_CHANGED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=old_profile.id AND email=old_profile.email) THEN RAISE EXCEPTION 'EXISTING_AUTH_IDENTITY_CHANGED'; END IF;
 IF new_profile.email IS DISTINCT FROM 'superadmin@enactus.com' OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=new_profile.id AND email='superadmin@enactus.com' AND banned_until>now() AND raw_app_meta_data->>'portal_account_split'='20261120-kareem-superadmin') THEN RAISE EXCEPTION 'NEW_AUTH_IDENTITY_NOT_SAFELY_STAGED'; END IF;
 IF NOT ((new_profile.role::text,new_profile.department::text,new_profile.position::text,new_profile.title,new_profile.is_highboard,new_profile.is_test) IS NOT DISTINCT FROM ('Member',NULL,'Member',NULL,false,false) OR (new_profile.role::text,new_profile.department::text,new_profile.position::text,new_profile.title,new_profile.is_highboard,new_profile.is_test) IS NOT DISTINCT FROM ('super_admin','General','Member','System Observer',false,false)) THEN RAISE EXCEPTION 'NEW_PROFILE_ALREADY_ASSIGNED'; END IF;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE role::text='Head' AND department::text='IT' AND id<>old_profile.id) THEN RAISE EXCEPTION 'OTHER_IT_HEAD_EXISTS'; END IF;
 IF EXISTS(SELECT 1 FROM public.profiles WHERE role::text='super_admin' AND id NOT IN(old_profile.id,new_profile.id)) THEN RAISE EXCEPTION 'OTHER_ROOT_REQUIRES_REVIEW'; END IF;
 IF EXISTS(SELECT 1 FROM public.recruitment_operations WHERE actor_id=old_profile.id AND state<>'completed') THEN RAISE EXCEPTION 'PENDING_RECRUITMENT_REQUIRES_REVIEW'; END IF;
END $guard$;
CREATE TEMP TABLE account_split_history_before ON COMMIT DROP AS SELECT id,md5(to_jsonb(r)::text) AS fingerprint FROM public.recruitment_operations r WHERE actor_id='214bde9b-1cd0-4c2d-a706-3a192480b800';
UPDATE public.profiles SET role='Head',title='IT Head',is_highboard=true WHERE id='214bde9b-1cd0-4c2d-a706-3a192480b800' AND (role::text,title,is_highboard) IS DISTINCT FROM ('Head','IT Head',true);
UPDATE public.profiles SET name='Super Admin',role='super_admin',department='General',position='Member',title='System Observer',is_highboard=false,is_test=false,responsible_departments='{}' WHERE id='1bf5390f-3382-4738-bae1-caf574a51cd5' AND (name,role::text,department::text,position::text,title,is_highboard,is_test,responsible_departments::text) IS DISTINCT FROM ('Super Admin','super_admin','General','Member','System Observer',false,false,'{}');
DO $verify$ BEGIN
 IF EXISTS(SELECT 1 FROM account_split_history_before b LEFT JOIN public.recruitment_operations r ON r.id=b.id WHERE r.id IS NULL OR md5(to_jsonb(r)::text)<>b.fingerprint) OR (SELECT count(*) FROM account_split_history_before)<>(SELECT count(*) FROM public.recruitment_operations WHERE actor_id='214bde9b-1cd0-4c2d-a706-3a192480b800') THEN RAISE EXCEPTION 'HISTORY_CHANGED'; END IF;
END $verify$;
COMMIT;
