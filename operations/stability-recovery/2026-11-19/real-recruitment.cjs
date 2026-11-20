'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
module.exports=async function(ctx){
 const{actors,identity,admin,anon,api,sql,must,passwordFor,root,faults}=ctx;
 const folder=path.join(root,'operations/stability-recovery/2026-11-19/phase-5');fs.mkdirSync(folder,{recursive:true});
 const results=[],run=crypto.randomBytes(4).toString('hex');
 const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
 const rows=query=>JSON.parse(sql("SELECT COALESCE(json_agg(t),'[]'::json) FROM ("+query+') t;'));
 const body=(suffix,extra={})=>{const email='qa-r5-'+run+'-'+suffix+'@enactus.com';return{name:'Synthetic '+suffix,email,password:passwordFor(email),role:'Member',department:'IT',position:'Member',team:'Frontend',...extra};};
 const recruit=(actor,data,key)=>api(actor,'post','/api/users',data,{'X-Recruitment-Operation':key});
 const journal=(key,actor=actors.coordinator)=>rows('SELECT * FROM public.recruitment_operations WHERE actor_id='+literal(actor.id)+' AND request_key='+literal(key))[0];
 const profile=id=>rows('SELECT id,role,department,position,title,responsible_departments,hours_approved,points,is_test FROM public.profiles WHERE id='+literal(id))[0];
 const copies=id=>rows('SELECT id,title,department,status,task_hours,resources_link,task_group_id,deadline FROM public.tasks WHERE assigned_to='+literal(id));
 const authCount=email=>rows('SELECT count(*)::int AS n FROM auth.users WHERE email='+literal(email))[0].n;
 async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(error){results.push({name,status:'FAIL',reason:error.message});}fs.writeFileSync(path.join(folder,'real-recruitment.json'),JSON.stringify({realExpress:true,realSupabaseAuth:true,realPostgrest:true,realPostgres:true,sdkMocks:false,productionConnections:0,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,tests:results},null,2));}
 async function login(data){const client=anon(),result=await client.auth.signInWithPassword({email:data.email,password:data.password});return{client,...result};}
 function inject(name,table,condition,event=table==='auth.users'?'INSERT':table==='public.profiles'?'UPDATE':'INSERT'){sql(`CREATE FUNCTION public.${name}() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$ BEGIN IF ${condition} THEN RAISE EXCEPTION 'ISOLATED_RECRUITMENT_FAILURE'; END IF; RETURN NEW; END $$; REVOKE ALL ON FUNCTION public.${name}() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.${name}() TO service_role; CREATE TRIGGER ${name} BEFORE ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION public.${name}();`);return()=>sql(`DROP TRIGGER ${name} ON ${table}; DROP FUNCTION public.${name}();`);}
 let expectedITCopies=rows("SELECT DISTINCT title,description FROM public.tasks WHERE department='IT' AND is_test=false").length+1;
 const initial=await api(actors.head,'post','/api/tasks',{title:'R5 template '+run,description:'Actual recruitment template fixture',taskHours:1.30,resourcesLink:['https://example.com/fixture'],targetPosition:'Both'});
 assert.equal(initial.status,201,'fixture Head mission creation');
 let success;
 await test('successful HTTP recruitment persists Auth/profile/Mission and allows actual password login',async()=>{
   const data=body('success'),key=crypto.randomUUID(),response=await recruit(actors.coordinator,data,key);assert.equal(response.status,201);success={data,key,id:response.body.id};
   assert.equal(authCount(data.email),1);assert.deepEqual(profile(success.id),{id:success.id,role:'Member',department:'IT',position:'Member',title:null,responsible_departments:[],hours_approved:0,points:0,is_test:false});
   const assigned=copies(success.id);assert.equal(assigned.length,expectedITCopies);const current=assigned.find(t=>t.title==='R5 template '+run);assert.ok(current);assert.equal(current.task_hours,1.3);assert.equal(current.status,'Pending');assert.equal(current.task_group_id,null);assert.equal(current.deadline,null);
   assert.equal(journal(key).state,'completed');const signed=await login(data);assert.equal(signed.error,null);assert.equal(signed.data.user.id,success.id);
   const me=await api({token:signed.data.session.access_token},'get','/api/auth/me');assert.equal(me.status,200);assert.equal(me.body.id,success.id);assert.equal(me.body.department,'IT');assert.equal(me.body.hoursApproved,0);
 });
 await test('completed retry retains UUID/history and exactly one Auth identity and assignment',async()=>{
   assert.ok(success);const before=journal(success.key),assigned=copies(success.id);
   const response=await recruit(actors.coordinator,success.data,success.key);assert.equal(response.status,201);assert.equal(response.body.id,success.id);assert.equal(authCount(success.data.email),1);assert.deepEqual(copies(success.id),assigned);assert.deepEqual(journal(success.key),before);
 });
 await test('duplicate new operation cannot replace a legitimate existing identity/profile',async()=>{
   assert.ok(success);const before=profile(success.id);const response=await recruit(actors.coordinator,{...success.data,name:'Different attempted identity'},crypto.randomUUID());assert.equal(response.status,400);assert.equal(authCount(success.data.email),1);assert.deepEqual(profile(success.id),before);
 });
 for(const [suffix,position,title,responsibilities]of [['coordinator','Member','HR Coordinator - IT',[]],['leader','Team Leader','',['IT','PR-FR']]])await test('HR Head/Vice appointment persists '+suffix+' through actual Auth and mapping',async()=>{
   const data=body(suffix,{department:'HR',team:undefined,position,title,responsibleDepartments:responsibilities}),actor=suffix==='coordinator'?actors.hrhead:actors.hrvice;
   const response=await recruit(actor,data,crypto.randomUUID());assert.equal(response.status,201);const p=profile(response.body.id);assert.equal(p.role,'Member');assert.equal(p.department,'HR');assert.equal(p.position,position);assert.deepEqual(p.responsible_departments,responsibilities);
   const signed=await login(data);assert.equal(signed.error,null);const me=await api({token:signed.data.session.access_token},'get','/api/auth/me');assert.equal(me.status,200);assert.equal(me.body.position,position);assert.equal(me.body.title,title||null);assert.deepEqual(me.body.responsibleDepartments,responsibilities);
 });
 await test('Auth creation failure retains reserved operation; same-key retry creates its predetermined UUID',async()=>{
   const data=body('authfail'),key=crypto.randomUUID(),remove=inject('recovery_auth_fail','auth.users','NEW.email='+literal(data.email));let failed;
   try{const response=await recruit(actors.coordinator,data,key);assert.equal(response.status,500);failed=journal(key);assert.ok(failed);assert.equal(failed.state,'reserved');assert.equal(authCount(data.email),0);}finally{remove();}
   const retry=await recruit(actors.coordinator,data,key);assert.equal(retry.status,201);assert.equal(retry.body.id,failed.id);assert.equal(authCount(data.email),1);assert.equal(copies(failed.id).length,expectedITCopies);assert.equal(journal(key).state,'completed');
 });
 await test('profile finalization failure leaves a banned skeleton and zero assignments; retry preserves identity',async()=>{
   const data=body('profilefail'),key=crypto.randomUUID(),remove=inject('recovery_profile_fail','public.profiles','NEW.email='+literal(data.email)+' AND NEW.department IS NOT NULL');let failed;
   try{const response=await recruit(actors.coordinator,data,key);assert.equal(response.status,500);failed=journal(key);assert.equal(failed.state,'auth_created');assert.equal(profile(failed.id).department,null);assert.equal(copies(failed.id).length,0);const user=must(await admin.auth.admin.getUserById(failed.id),'READ_BANNED_USER').user;assert.ok(Date.parse(user.banned_until)>Date.now());const denied=await login(data);assert.ok(denied.error);assert.equal(denied.data.session,null);}finally{remove();}
   const retry=await recruit(actors.coordinator,data,key);assert.equal(retry.status,201);assert.equal(retry.body.id,failed.id);assert.equal(profile(failed.id).department,'IT');assert.equal(copies(failed.id).length,expectedITCopies);assert.equal(authCount(data.email),1);assert.equal((await login(data)).error,null);
 });
 await test('Late Mission-copy failure rolls back an earlier inserted assignment/profile; activation response loss safely recovers',async()=>{
   const secondary=await api(actors.head,'post','/api/tasks',{title:'R5 secondary '+run,description:'Second template makes the injected failure occur after one insert',taskHours:2});assert.equal(secondary.status,201);expectedITCopies++;
   const data=body('copyfail'),key=crypto.randomUUID(),remove=inject('recovery_copy_fail','public.tasks','EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.assigned_to AND p.email='+literal(data.email)+') AND EXISTS(SELECT 1 FROM public.tasks t WHERE t.assigned_to=NEW.assigned_to)');let failed;
   try{const response=await recruit(actors.coordinator,data,key);assert.equal(response.status,500);failed=journal(key);assert.equal(failed.state,'auth_created');assert.equal(profile(failed.id).department,null);assert.equal(copies(failed.id).length,0);assert.ok((await login(data)).error);}finally{remove();}
   faults.dropAuthActivateId=failed.id;
   try{const retry=await recruit(actors.coordinator,data,key);assert.equal(retry.status,201);assert.equal(retry.body.id,failed.id);assert.equal(authCount(data.email),1);assert.equal(copies(failed.id).length,expectedITCopies);assert.equal(journal(key).state,'completed');assert.equal((await login(data)).error,null);}finally{faults.dropAuthActivateId=null;}
 });
 await test('response loss after Auth commit is reconciled by the predetermined UUID',async()=>{
   const data=body('response'),key=crypto.randomUUID();faults.dropAuthCreateFor=data.email;
   try{const response=await recruit(actors.coordinator,data,key);assert.equal(response.status,201);assert.equal(response.body.id,journal(key).id);assert.equal(authCount(data.email),1);assert.equal(copies(response.body.id).length,expectedITCopies);}finally{faults.dropAuthCreateFor=null;}
 });
 await test('concurrent same-key requests converge on one active identity and one assignment',async()=>{
   const data=body('samekey'),key=crypto.randomUUID(),responses=await Promise.all([recruit(actors.coordinator,data,key),recruit(actors.coordinator,data,key)]);assert.ok(responses.some(r=>r.status===201));assert.ok(responses.every(r=>[201,500].includes(r.status)));
   const retry=await recruit(actors.coordinator,data,key);assert.equal(retry.status,201);assert.equal(authCount(data.email),1);assert.equal(copies(retry.body.id).length,expectedITCopies);assert.equal(rows('SELECT count(*)::int AS n FROM public.recruitment_operations WHERE canonical_email='+literal(data.email))[0].n,1);
 });
 await test('different-key requests for the same email cannot create duplicate accounts/assignments',async()=>{
   const data=body('emailrace'),responses=await Promise.all([recruit(actors.coordinator,data,crypto.randomUUID()),recruit(actors.coordinator,data,crypto.randomUUID())]);assert.equal(responses.filter(r=>r.status===201).length,1);assert.ok(responses.every(r=>[201,400,500].includes(r.status)));const id=responses.find(r=>r.status===201).body.id;assert.equal(authCount(data.email),1);assert.equal(copies(id).length,expectedITCopies);
 });
 await test('canonical recruitment deliberately copies canonical and legacy department templates only',async()=>{
   const hr=actors.hrtl,person=actors.pr;
   const priorMerged=rows("SELECT DISTINCT title,description FROM public.tasks WHERE department IN ('PR','FR','PR-FR') AND is_test=false").length;
   must(await admin.from('tasks').insert(['PR','FR','PR-FR'].map((department,i)=>({title:'R5 merged '+run+' '+i,description:'Combined template fixture',department,assigned_to:person.id,assigned_by:actors.otherhead.id,task_hours:0,is_test:false}))), 'SEED_LEGACY_TEMPLATES');
   const data=body('merged',{department:'PR-FR',team:undefined}),response=await recruit(hr,data,crypto.randomUUID());assert.equal(response.status,201);const assigned=copies(response.body.id);assert.equal(assigned.length,priorMerged+3);assert.ok(assigned.every(t=>t.department==='PR-FR'&&t.status==='Pending'));assert.equal(authCount(data.email),1);
 });

 await test('Auth-created checkpoint failure retains the banned UUID and retries without a second identity',async()=>{
   const data=body('checkpoint'),key=crypto.randomUUID(),remove=inject('recovery_checkpoint_fail','public.recruitment_operations','NEW.canonical_email='+literal(data.email)+" AND NEW.state='auth_created'",'UPDATE');let failed;
   try{assert.equal((await recruit(actors.coordinator,data,key)).status,500);failed=journal(key);assert.equal(failed.state,'reserved');assert.equal(authCount(data.email),1);assert.equal(profile(failed.id).department,null);assert.equal(copies(failed.id).length,0);assert.ok((await login(data)).error);}finally{remove();}
   const response=await recruit(actors.coordinator,data,key);assert.equal(response.status,201);assert.equal(response.body.id,failed.id);assert.equal(authCount(data.email),1);assert.equal(copies(failed.id).length,expectedITCopies);
 });
 await test('activation failure after data finalization keeps login blocked; retry does not duplicate finalized Missions',async()=>{
   const data=body('activate'),key=crypto.randomUUID(),remove=inject('recovery_activation_fail','auth.users','NEW.email='+literal(data.email)+" AND OLD.banned_until>now() AND (NEW.banned_until IS NULL OR NEW.banned_until<=now())",'UPDATE');let failed,assigned;
   try{assert.equal((await recruit(actors.coordinator,data,key)).status,500);failed=journal(key);assert.equal(failed.state,'finalized');assert.equal(profile(failed.id).department,'IT');assigned=copies(failed.id);assert.equal(assigned.length,expectedITCopies);assert.ok((await login(data)).error);}finally{remove();}
   const response=await recruit(actors.coordinator,data,key);assert.equal(response.status,201);assert.equal(response.body.id,failed.id);assert.deepEqual(copies(failed.id),assigned);assert.equal(authCount(data.email),1);assert.equal((await login(data)).error,null);
 });
 await test('completion-marker failure leaves only a fully finalized active account; retry reconciles journal without copying',async()=>{
   const data=body('complete'),key=crypto.randomUUID(),remove=inject('recovery_completion_fail','public.recruitment_operations','NEW.canonical_email='+literal(data.email)+" AND NEW.state='completed'",'UPDATE');let failed,assigned;
   try{assert.equal((await recruit(actors.coordinator,data,key)).status,500);failed=journal(key);assert.equal(failed.state,'finalized');assert.equal(profile(failed.id).department,'IT');assigned=copies(failed.id);assert.equal(assigned.length,expectedITCopies);assert.equal((await login(data)).error,null);}finally{remove();}
   const response=await recruit(actors.coordinator,data,key);assert.equal(response.status,201);assert.equal(response.body.id,failed.id);assert.deepEqual(copies(failed.id),assigned);assert.equal(journal(key).state,'completed');
 });

 for(const [key,actor,extra]of [['observer',actors.admin,{}],['ithead',actors.head,{}],['headrole',actors.hrhead,{role:'Head',department:'HR'}]])await test('forbidden '+key+' request creates no Auth, profile or journal record',async()=>{
   const data=body('forged-'+key,extra),operationKey=crypto.randomUUID(),response=await recruit(actor,data,operationKey);assert.equal(response.status,403);assert.equal(authCount(data.email),0);assert.equal(rows('SELECT count(*)::int AS n FROM public.recruitment_operations WHERE request_key='+literal(operationKey))[0].n,0);
 });
 const result={passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,tests:results};return result;
};
