'use strict';
// Real PostgreSQL migration tests on a task-owned, network-isolated tmpfs container.
// No production config, SDK, Auth provider, browser or external database connection.
const fs=require('fs'),path=require('path'),cp=require('child_process'),assert=require('assert/strict'),crypto=require('crypto');
const root=path.resolve(__dirname,'../../..');
const output=path.join(root,'operations/stability-recovery/2026-11-19/phase-3');
const name='enactus-recovery-20261119-sql',label='enactus.recovery',owner='20261119-prfr';
const results=[];let created=false;
function docker(args,input){const r=cp.spawnSync('docker',args,{input,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:5*1024*1024});if(r.status!==0)throw Object.assign(Error('LOCAL_DOCKER_COMMAND_FAILED'),{detail:(r.stderr||'').slice(-1200)});return r.stdout.trim();}
function sql(database,input,allowFailure=false){if(!/^prfr_fixture_\d+$/.test(database)&&database!=='postgres')throw Error('DATABASE_GUARD');const r=cp.spawnSync('docker',['exec','-i',name,'psql','-U','postgres','-d',database,'-v','ON_ERROR_STOP=1','-X','-A','-t','-q'],{input,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:5*1024*1024});if(r.status!==0&&!allowFailure)throw Object.assign(Error('LOCAL_SQL_FAILED'),{detail:(r.stderr||'').slice(-1400)});return{ok:r.status===0,stdout:r.stdout.trim(),stderr:r.stderr||''};}
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
const packageFile=relative=>sql(current,read(relative));
const uuid=number=>`00000000-0000-4000-8000-${String(number).padStart(12,'0')}`;
const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
let current,serial=0;
const merge=()=>sql(current,fs.readFileSync(path.join(__dirname,'002-merge.sql'),'utf8'),true);
const rows=query=>JSON.parse(sql(current,'SELECT COALESCE(json_agg(t),\'[]\'::json) FROM ('+query+') t;').stdout);
async function fresh(withEnum=true){
  current='prfr_fixture_'+serial++;
  sql('postgres','CREATE DATABASE '+current+';');
  sql(current,"CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text UNIQUE,raw_user_meta_data jsonb DEFAULT '{}'::jsonb); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;");
  let base=read('server/scripts/supabase-schema.sql');
  if(!withEnum)base=base.replace(", 'PR-FR'",'');
  sql(current,base);
  let aggregates=read('server/scripts/aggregate_sync_trigger.sql');
  if(!withEnum)aggregates=aggregates.replace("'PR-FR'::user_department","'PR'::user_department");
  sql(current,aggregates);
  packageFile('operations/gap32-final/2026-10-19/aggregate-locking.proposal.sql');
  packageFile('operations/master-stabilization-e2e/2026-10-19/recruitment-saga.proposal.sql');
  // Keep the same business security plane before/after this migration.
  packageFile('operations/final-master-stabilization/2026-10-24/api-only-security.proposal.sql');
}
function profile(number,department,minutes=0,extra={}){
  const id=uuid(number),email='fixture-'+number+'@example.invalid';
  sql(current,`INSERT INTO auth.users(id,email) VALUES(${literal(id)},${literal(email)}); UPDATE public.profiles SET name='Synthetic fixture',department=${literal(department)},team=${extra.team?literal(extra.team):'NULL'},role=${literal(extra.role||'Member')},position=${literal(extra.position||'Member')},title=${extra.title?literal(extra.title):'NULL'},responsible_departments=${extra.responsibilities?`ARRAY[${extra.responsibilities.map(literal).join(',')}]::public.user_department[]`:'\'{}\''} WHERE id=${literal(id)};`);
  if(minutes)sql(current,`INSERT INTO public.hour_logs(user_id,amount,description,status) VALUES(${literal(id)},${minutes},'Synthetic approved time','Approved');`);
  return id;
}
function journal(number,department,state='completed'){
  const p={name:'Historical fixture',email:'history-'+number+'@example.invalid',role:'Member',department,team:null,position:'Member',responsible_departments:[],title:null,is_test:false};
  const digest=crypto.createHash('sha256').update(JSON.stringify(p)).digest('hex');
  sql(current,`INSERT INTO public.recruitment_operations(id,actor_id,request_key,canonical_email,payload_digest,profile_payload,mission_templates,is_test,state,lease_token,lease_until) VALUES(${literal(uuid(number))},${literal(uuid(9990))},${literal(uuid(number+500))},${literal(p.email)},${literal(digest)},${literal(JSON.stringify(p))}::jsonb,${literal(JSON.stringify([{department,title:'Legacy mission',description:'Immutable history'}]))}::jsonb,false,${literal(state)},${literal(uuid(number+1000))},now()-interval '1 day');`);
}
function snapshot(){return rows("SELECT 'profiles' AS kind,to_jsonb(p) AS row FROM public.profiles p UNION ALL SELECT 'tasks',to_jsonb(t) FROM public.tasks t UNION ALL SELECT 'departments',to_jsonb(d) FROM public.departments d UNION ALL SELECT 'squads',to_jsonb(s) FROM public.squads s UNION ALL SELECT 'journal',to_jsonb(j) FROM public.recruitment_operations j ORDER BY kind,row");}
async function test(testName,fn){try{await fn();results.push({name:testName,pass:true});}catch(error){results.push({name:testName,pass:false,reason:error.message,detail:error.detail});}fs.writeFileSync(path.join(output,'migration-fixtures.json'),JSON.stringify({engine:'PostgreSQL17,actual SQL;Auth table fixture only',network:'none',passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length,tests:results},null,2));}
async function main(){
  fs.mkdirSync(output,{recursive:true});
  if(docker(['ps','-a','--filter','name=^/'+name+'$','--format','{{.Names}}']))throw Error('EXISTING_CONTAINER_REFUSED');
  docker(['run','--detach','--pull=never','--name',name,'--label',label+'='+owner,'--network','none','--tmpfs','/var/lib/postgresql/data:rw,noexec,nosuid','--env','POSTGRES_HOST_AUTH_METHOD=trust','postgres:17-alpine']);created=true;
  for(let i=0;i<80;i++){try{docker(['exec',name,'pg_isready','-U','postgres']);break;}catch{if(i===79)throw Error('LOCAL_POSTGRES_UNAVAILABLE');await new Promise(r=>setTimeout(r,250));}}
  sql('postgres','CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;');
  for(const source of [['PR'],['FR'],['PR','FR'],['PR-FR'],['PR','FR','PR-FR']])await test('merge '+source.join('+')+' preserves identity/minutes/points and canonical totals',async()=>{
    await fresh();source.forEach((department,i)=>profile(i+1,department,30*(i+1),{team:'Shared Team'}));
    sql(current,"INSERT INTO public.departments(name,total_hours,member_count) VALUES('PR',999,99),('FR',999,99),('PR-FR',999,99) ON CONFLICT(name) DO UPDATE SET total_hours=999,member_count=99;");
    const identities=rows('SELECT id,email,points,hours_approved,tasks_completed FROM public.profiles ORDER BY id');
    const deptIds=rows("SELECT id,name FROM public.departments WHERE name IN ('PR','FR','PR-FR') ORDER BY name");
    const result=merge();assert.ok(result.ok,result.stderr);
    assert.deepEqual(rows('SELECT id,email,points,hours_approved,tasks_completed FROM public.profiles ORDER BY id'),identities);
    assert.deepEqual(rows("SELECT id,name FROM public.departments WHERE name IN ('PR','FR','PR-FR') ORDER BY name"),deptIds);
    assert.deepEqual(rows('SELECT DISTINCT department FROM public.profiles'),[{department:'PR-FR'}]);
    const expected=30*source.length*(source.length+1)/2;
    assert.deepEqual(rows("SELECT total_hours::int AS minutes,member_count FROM public.departments WHERE name='PR-FR'"),[{minutes:expected,member_count:source.length}]);
    assert.deepEqual(rows("SELECT total_hours::int AS minutes,member_count FROM public.departments WHERE name IN ('PR','FR') ORDER BY name"),[{minutes:0,member_count:0},{minutes:0,member_count:0}]);
    const first=snapshot();assert.ok(merge().ok);assert.deepEqual(snapshot(),first);
  });
  await test('duplicate squad names preserve all legacy IDs and the existing canonical ID',async()=>{
    await fresh();profile(1,'PR',60,{team:'Shared'});profile(2,'FR',120,{team:'Shared'});
    sql(current,"INSERT INTO public.squads(name,department,total_hours,member_count) VALUES('Shared','PR-FR',999,99) ON CONFLICT(name,department) DO UPDATE SET total_hours=999,member_count=99;");
    const before=rows("SELECT id,department FROM public.squads WHERE name='Shared' ORDER BY department");
    const r=merge();assert.ok(r.ok,r.stderr);assert.deepEqual(rows("SELECT id,department FROM public.squads WHERE name='Shared' ORDER BY department"),before);
    assert.deepEqual(rows("SELECT total_hours::int AS minutes,member_count FROM public.squads WHERE name='Shared' AND department='PR-FR'"),[{minutes:180,member_count:2}]);
  });
  await test('responsibilities deduplicate in order; legacy title changes; email and all journal fields remain identical',async()=>{
    await fresh();profile(1,'HR',0,{position:'Team Leader',responsibilities:['IT','PR','FR','PR-FR','PM']});profile(2,'HR',0,{title:'HR Coordinator - PR'});profile(3,'PR',0);
    journal(100,'PR');const before=rows('SELECT * FROM public.recruitment_operations ORDER BY id');
    const r=merge();assert.ok(r.ok,r.stderr);
    assert.deepEqual(rows('SELECT responsible_departments FROM public.profiles WHERE position=\'Team Leader\''),[{responsible_departments:['IT','PR-FR','PM']}]);
    assert.equal(rows('SELECT title FROM public.profiles WHERE id='+literal(uuid(2)))[0].title,'HR Coordinator - PR-FR');
    assert.deepEqual(rows('SELECT * FROM public.recruitment_operations ORDER BY id'),before);
  });
  for(const state of ['reserved','auth_created','finalized','needs_reconciliation'])await test('unfinished '+state+' legacy job blocks atomically',async()=>{
    await fresh();profile(1,'PR',60);journal(100,'FR',state);const before=snapshot();const r=merge();assert.equal(r.ok,false);assert.ok(r.stderr.includes('PRFR_PENDING_RECRUITMENT'));assert.deepEqual(snapshot(),before);
  });
  await test('ambiguous combined Head scopes require a decision without changing records',async()=>{
    await fresh();profile(1,'PR',0,{role:'Head'});profile(2,'FR',0,{role:'Head'});const before=snapshot();const r=merge();assert.equal(r.ok,false);assert.ok(r.stderr.includes('PRFR_LEADERSHIP_REVIEW'));assert.deepEqual(snapshot(),before);
  });
  await test('late task-write failure rolls back earlier profile/department changes; retry then succeeds',async()=>{
    await fresh();const id=profile(1,'PR',60);sql(current,`INSERT INTO public.tasks(description,assigned_to,department) VALUES('Synthetic rollback case',${literal(id)},'PR'); CREATE FUNCTION public.fixture_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'FIXTURE_FAILURE'; END $$; CREATE TRIGGER fixture_fail BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.fixture_fail();`);
    const before=snapshot();const r=merge();assert.equal(r.ok,false);assert.ok(r.stderr.includes('FIXTURE_FAILURE'));assert.deepEqual(snapshot(),before);sql(current,'DROP TRIGGER fixture_fail ON public.tasks;');assert.ok(merge().ok);
  });
  await test('enum prerequisite commits separately on a genuinely old Enum',async()=>{
    await fresh(false);assert.equal(rows("SELECT enumlabel FROM pg_enum WHERE enumtypid='public.user_department'::regtype AND enumlabel='PR-FR'").length,0);
    sql(current,fs.readFileSync(path.join(__dirname,'001-enum.sql'),'utf8'));profile(1,'PR',60);assert.ok(merge().ok);
  });
  await test('migration leaves constraints/functions/policies/grants unchanged and client reads denied',async()=>{
    await fresh();profile(1,'PR',60);
    const metadata=()=>rows(`SELECT jsonb_build_object(
      'constraints',(SELECT jsonb_agg(jsonb_build_array(c.conname,pg_get_constraintdef(c.oid)) ORDER BY c.conname) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public'),
      'functions',(SELECT jsonb_agg(jsonb_build_array(p.proname,pg_get_functiondef(p.oid),p.proacl) ORDER BY p.proname,p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public'),
      'policies',(SELECT jsonb_agg(to_jsonb(p) ORDER BY tablename,policyname) FROM pg_policies p WHERE schemaname='public'),
      'grants',(SELECT jsonb_agg(to_jsonb(g) ORDER BY table_name,grantee,privilege_type) FROM information_schema.role_table_grants g WHERE table_schema='public')
    ) AS state`);
    const before=metadata();assert.ok(merge().ok);assert.deepEqual(metadata(),before);
    for(const role of ['anon','authenticated']){const denied=sql(current,'BEGIN; SET LOCAL ROLE '+role+'; SELECT id FROM public.profiles LIMIT 0; ROLLBACK;',true);assert.equal(denied.ok,false);assert.ok(denied.stderr.includes('permission denied'));}
  });
  console.log(JSON.stringify({passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).length,evidence:path.relative(root,path.join(output,'migration-fixtures.json'))}));
  if(results.some(r=>!r.pass))process.exitCode=1;
}
main().catch(error=>{console.error(JSON.stringify({error:error.message,detail:error.detail}));process.exitCode=1;}).finally(()=>{
  if(created){try{const labels=JSON.parse(docker(['inspect','--format','{{json .Config.Labels}}',name]));if(labels[label]!==owner)throw Error('CLEANUP_OWNER_GUARD');docker(['rm','--force',name]);}catch(error){console.error(error.message);process.exitCode=1;}}
});
