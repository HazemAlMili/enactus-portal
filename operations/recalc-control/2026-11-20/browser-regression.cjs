'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),assert=require('assert/strict');
const root=path.resolve(__dirname,'../../..');
const{chromium}=require(path.join(root,'operations/stability-recovery/2026-11-19/private/browser-tools/node_modules/playwright'));
const input=JSON.parse(fs.readFileSync(path.join(__dirname,'private/runtime/fixture-private.json')));
assert.equal(input.frontend,'http://127.0.0.1:44144');assert.equal(input.api,'http://127.0.0.1:44145/api');
const tests=[],diagnostics={pageErrors:[],httpFailures:[],blockedExternal:[]};let browser;
const safe=s=>Object.values(input.actors).flatMap(a=>[a.password,a.token]).filter(Boolean).reduce((v,k)=>v.replaceAll(k,'[REDACTED]'),String(s));
function state(id){assert.match(id,/^[a-f0-9-]{36}$/);return JSON.parse(cp.execFileSync('docker',['exec','enactus-recalc-20261120-db','psql','-XqAt','-U','postgres','-d','enactus_ticket3_fixture','-v','ON_ERROR_STOP=1','-c',"SELECT json_build_object('minutes',p.hours_approved,'points',p.points,'missions',p.tasks_completed,'logs',(SELECT count(*) FROM public.hour_logs WHERE user_id=p.id)) FROM public.profiles p WHERE p.id='"+id+"'"],{encoding:'utf8',windowsHide:true,timeout:30000}).trim());}
function save(){fs.writeFileSync(path.join(__dirname,'browser-after.json'),JSON.stringify({realBrowser:true,realExpress:true,realAuth:true,realPostgrest:true,realPostgres:true,mockedHttp:false,productionConnections:0,passed:tests.filter(t=>t.status==='PASS').length,failed:tests.filter(t=>t.status==='FAIL').length,tests,diagnostics},null,2));}
async function test(name,fn){try{await fn();tests.push({name,status:'PASS'});}catch(e){tests.push({name,status:'FAIL',reason:safe(e.message)});}save();}
async function context(key,width=1440){
 const c=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});
 await c.route('**/*',r=>{const u=new URL(r.request().url());if(['http:','https:'].includes(u.protocol)&&u.hostname!=='127.0.0.1'){diagnostics.blockedExternal.push(u.origin+u.pathname);return r.abort();}return r.continue();});
 const p=await c.newPage();p.setDefaultTimeout(25000);p.setDefaultNavigationTimeout(60000);p.on('pageerror',e=>diagnostics.pageErrors.push(safe(e.message)));
 p.on('response',r=>{if(r.status()>=400)diagnostics.httpFailures.push({path:new URL(r.url()).pathname,status:r.status()});});
 await p.goto(input.frontend);await p.locator('#email').fill(input.actors[key].email);await p.locator('#password').fill(input.actors[key].password);
 const grant=p.waitForResponse(r=>new URL(r.url()).pathname==='/auth/v1/token');await p.getByRole('button',{name:'LOGIN',exact:true}).click();
 const token=(await(await grant).json()).access_token;await p.waitForURL('**/dashboard');await p.goto(input.frontend+'/dashboard/hours');return{c,p,token};
}
async function select(p,name){await p.getByPlaceholder('TYPE NAME...').fill(name);await p.getByText(new RegExp('^'+name+'\\s+\\(Member\\)$')).click();}
async function main(){
 assert.equal(cp.execFileSync('docker',['inspect','--format','{{index .Config.Labels "enactus.task"}}','enactus-recalc-20261120-db'],{encoding:'utf8',windowsHide:true}).trim(),'enactus-recalc-20261120');
 browser=await chromium.launch({headless:true,executablePath:'C:/Users/User/AppData/Local/ms-playwright/chromium-1234/chrome-win64/chrome.exe'});
 for(const[key,width]of[['coordinator',390],['hrtl',1440]])await test(key+' hides Recalc,retains grant,and forged recalculation is403 with no persisted change',async()=>{
  const{c,p,token}=await context(key,width);try{
   await select(p,'QA member');assert.equal(await p.getByRole('button',{name:'RECALC TOTAL',exact:true}).count(),0);
   assert.equal(await p.getByRole('button',{name:'GRANT REWARDS',exact:true}).isEnabled(),true);
   const before=state(input.actors.member.id),response=await p.request.post(input.api+'/hours/recalculate/sync',{headers:{Authorization:'Bearer '+token},data:{userId:input.actors.member.id}});
   assert.equal(response.status(),403);assert.deepEqual(state(input.actors.member.id),before);
   await p.screenshot({path:path.join(__dirname,key+'-after.png'),fullPage:true});
  }finally{await c.close();}
 });
 for(const[key,target]of[['hr','member'],['hrhead','hrmember'],['hrvice','hrmember']])await test(key+' recalculates with HTTP200 and unchanged stored totals;filled form submits no grant',async()=>{
  const{c,p,token}=await context(key);try{
   const seeded=await p.request.post(input.api+'/hours',{headers:{Authorization:'Bearer '+token},data:{targetUserId:input.actors[target].id,amount:110,description:'Synthetic recalc source '+key}});
   assert.equal(seeded.status(),201);assert.equal((await seeded.json()).status,'Approved');
   assert.equal(await p.getByRole('button',{name:'RECALC TOTAL',exact:true}).count(),0);await select(p,'QA '+target);
   const button=p.getByRole('button',{name:'RECALC TOTAL',exact:true});await button.waitFor();assert.equal(await button.getAttribute('type'),'button');
   await p.getByPlaceholder('WHAT WAS ACCOMPLISHED?').fill('Must remain an unsubmitted grant');await p.getByPlaceholder('1.30').fill('1.30');
   const grantRequests=[];p.on('request',r=>{if(r.url()===input.api+'/hours'&&r.method()==='POST')grantRequests.push(true);});
   const before=state(input.actors[target].id),finished=p.waitForResponse(r=>r.url()===input.api+'/hours/recalculate/sync'&&r.request().method()==='POST');
   await button.click();const response=await finished;assert.equal(response.status(),200);const data=await response.json();assert.equal(data.totalHours,before.minutes);assert.equal(data.totalPoints,before.points);assert.equal(data.tasksCompleted,before.missions);
   await p.getByText(/^Recalculation complete!/).waitFor();await p.waitForTimeout(500);
   assert.deepEqual(state(input.actors[target].id),before);assert.equal(grantRequests.length,0);
   assert.equal(await p.getByPlaceholder('WHAT WAS ACCOMPLISHED?').inputValue(),'Must remain an unsubmitted grant');
   await p.getByPlaceholder('TYPE NAME...').fill('');assert.equal(await p.getByRole('button',{name:'RECALC TOTAL',exact:true}).count(),0);
  }finally{await c.close();}
 });
 await browser.close();save();console.log(JSON.stringify({passed:tests.filter(t=>t.status==='PASS').length,failed:tests.filter(t=>t.status==='FAIL').length,tests,diagnostics}));if(tests.some(t=>t.status==='FAIL'))process.exitCode=1;
}
main().catch(async e=>{if(browser)await browser.close();console.error(safe(e.message));process.exitCode=1;});
