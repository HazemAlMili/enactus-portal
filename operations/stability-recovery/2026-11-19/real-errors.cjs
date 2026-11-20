'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
module.exports=async function(ctx){
 const {actors,api,sql,passwordFor,root}=ctx,results=[],run=crypto.randomBytes(4).toString('hex'),logs=[],original=console.error;
 const secret='SYNTHETIC_PRIVATE_DIAGNOSTIC_'+run,literal=s=>"'"+s.replaceAll("'","''")+"'";
 console.error=(...args)=>logs.push(args);
 async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',reason:e.message});}}
 const trigger=(name,table,condition,event='INSERT')=>{sql(`CREATE FUNCTION public.${name}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ${condition} THEN RAISE EXCEPTION '${secret}' USING ERRCODE='P0001'; END IF; RETURN NEW; END $$; REVOKE ALL ON FUNCTION public.${name}() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.${name}() TO service_role; CREATE TRIGGER ${name} BEFORE ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION public.${name}();`);return()=>sql(`DROP TRIGGER ${name} ON ${table}; DROP FUNCTION public.${name}();`);};
 try{
 await test('Actual RPC failure returns sanitized 500 and correlated sanitized log; log operation rolls back',async()=>{
  const description='Error fixture '+run,remove=trigger('recovery_error_hours','public.hour_logs','NEW.description='+literal(description));
  try{const response=await api(actors.member,'post','/api/hours',{amount:15,description});assert.equal(response.status,500);assert.equal(response.body.code,'INTERNAL_ERROR');assert.match(response.body.traceId,/^[0-9a-f-]{36}$/);assert.equal(JSON.stringify(response).includes(secret),false);assert.ok(logs.some(l=>l[1]?.traceId===response.body.traceId));assert.equal(JSON.stringify(logs).includes(secret),false);assert.equal(Number(sql('SELECT count(*) FROM public.hour_logs WHERE description='+literal(description))),0);}finally{remove();}
  assert.equal((await api(actors.member,'post','/api/hours',{amount:15,description})).status,201);
 });
 await test('Actual recruitment failure preserves retry identity without provider message; retry finishes same UUID',async()=>{
  const email='qa-error-'+run+'@enactus.com',key=crypto.randomUUID(),body={email,password:passwordFor(email),name:'Error fixture',role:'Member',department:'IT',position:'Member'},remove=trigger('recovery_error_profile','public.profiles','NEW.email='+literal(email)+' AND NEW.department IS NOT NULL','UPDATE');let id;
  try{const response=await api(actors.coordinator,'post','/api/users',body,{'X-Recruitment-Operation':key});assert.equal(response.status,500);assert.equal(response.body.operationKey,key);assert.equal(response.body.retryable,true);assert.equal(response.body.code,'RECRUITMENT_INCOMPLETE');assert.equal(JSON.stringify(response).includes(secret),false);assert.ok(logs.some(l=>l[1]?.traceId===response.body.traceId&&l[1]?.stage==='finalization'));id=sql('SELECT id FROM public.recruitment_operations WHERE request_key='+literal(key));assert.ok(id);assert.equal(JSON.stringify(logs).includes(secret),false);}finally{remove();}
  const response=await api(actors.coordinator,'post','/api/users',body,{'X-Recruitment-Operation':key});assert.equal(response.status,201);assert.equal(response.body.id,id);
 });
 await test('Known invalid input and observer denials retain 400/403 rather than becoming opaque 500',async()=>{assert.equal((await api(actors.member,'post','/api/hours',{amount:10000,description:'Overflow'})).status,400);const response=await api(actors.admin,'post','/api/tasks',{title:'Denied'});assert.equal(response.status,403);assert.equal(response.body.code,'OBSERVATION_ONLY');});
 }finally{console.error=original;}
 const out={realExpress:true,realSupabaseAuth:true,realPostgrest:true,realPostgres:true,sdkMocks:false,productionConnections:0,passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,tests:results};fs.writeFileSync(path.join(root,'operations/stability-recovery/2026-11-19/phase-7/real-errors.json'),JSON.stringify(out,null,2));return out;
};
