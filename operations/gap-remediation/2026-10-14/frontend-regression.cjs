'use strict';
// Executes actual TSX handlers with mocked React/UI/Auth/API dependencies.
// This is focused unit coverage, not browser or hosted-session verification.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),root=path.resolve(__dirname,'../../..'),req=createRequire(path.join(root,'client/package.json')),ts=req('typescript');
const results=[];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function load(file,options={}){
 let index=0;const states=options.states||[],values={},effects=[];
 const react={useRef:current=>({current}),useState(initial){const i=index++,value=i<states.length?states[i]:typeof initial==='function'?initial():initial;return[value,next=>{values[i]=typeof next==='function'?next(value):next;}];},useEffect(fn){effects.push(fn);},useMemo:fn=>fn(),useCallback:fn=>fn,memo:fn=>fn};
 const widgets=new Proxy({},{get:(_t,k)=>String(k)});
 const jsx=(type,props,key)=>({type,props:props||{},key});
 const api=options.api||{get:async()=>({data:[]}),put:async()=>({data:{}})};
 const imports={react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'next/navigation':{useRouter:()=>({push:options.push||(()=>{})})},'@/lib/api':{__esModule:true,default:api},'@/components/ui/notification':{useNotification:()=>({showNotification(){}})},'@/hooks/useTaskNotifications':{useTaskNotifications:()=>({refreshNotifications(){}})},'@/lib/timeUtils':{formatMinutesToPseudoDecimal:v=>String(v)},'@/lib/utils':{cn:()=>''},'framer-motion':{motion:widgets},...(options.imports||{})};
 const module={exports:{}};
 const context={module,exports:module.exports,require(name){if(imports[name])return imports[name];if(name.startsWith('@/components/')||name==='lucide-react')return widgets;throw new Error('Unmocked dependency: '+name);},console:{log(){},error(){},warn(){}},process:{env:{}},Date,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout,sessionStorage:options.storage||{getItem:()=>null,setItem(){}}};
 const source=fs.readFileSync(path.join(root,file),'utf8');
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(compiled+(options.extra||''),context,{filename:file});
 return{exports:module.exports,values,effects};
}
function nodes(tree){if(!tree||typeof tree!=='object')return[];if(Array.isArray(tree))return tree.flatMap(nodes);return[tree,...nodes(tree.props?.children)];}
function textContent(tree){if(typeof tree==='string')return tree;if(Array.isArray(tree))return tree.map(textContent).join('');return tree&&typeof tree==='object'?textContent(tree.props?.children):'';}
async function test(name,fn){try{await fn();results.push({name,status:'PASS'});}catch(e){results.push({name,status:'FAIL',message:e.message});}}
async function retry(){
 for(const legacy of [false,true])await test('Leaderboard retry '+(legacy?'legacy array':'current object response'),async()=>{
  const topUsers=[{id:'fixture',name:'Fixture',hoursApproved:60}],payload=legacy?topUsers:{topUsers,currentUserRank:4};
  const m=load('client/app/dashboard/leaderboard/page.tsx',{states:[[],true,'Fixture request failed',null],api:{get:async()=>({data:payload})}});
  const tree=m.exports.default(),button=nodes(tree).find(n=>n.type==='button'&&n.props.onClick);assert.ok(button);button.props.onClick();await tick();
  assert.deepEqual(m.values[0],topUsers);if(!legacy)assert.equal(m.values[3],4);assert.equal(m.values[1],false);
 });
}
async function resources(){
 const links=['https://example.com/one','https://example.com/two'];
 const props={task:{id:'task',title:'Fixture title',description:'Fixture description',status:'Pending',department:'IT',resourcesLink:links,assignedBy:{id:'caller'},assignedTo:{id:'member'}},canCreate:true,canManage:false,isHeadView:true,isStrictMember:false,getStatusColor:()=>'',user:{id:'caller',role:'Head',department:'IT'},updateStatus(){},handleEditTask(){},handleDeleteTask(){}};
 await test('Mission renders each resource as its own link',()=>{
  const m=load('client/app/dashboard/tasks/page.tsx',{extra:';module.exports.fixtureTaskItem=TaskItem;'});
  const anchors=nodes(m.exports.fixtureTaskItem(props)).filter(n=>n.type==='a'&&n.props.href);
  assert.deepEqual(anchors.map(n=>n.props.href),links);
 });
 await test('Mission resource editor sends the existing array contract',()=>{
  let sent;const m=load('client/app/dashboard/tasks/page.tsx',{states:[true,true,false,'Fixture title','Fixture description','','','https://example.com/one\nhttps://example.com/two'],extra:';module.exports.fixtureTaskItem=TaskItem;'});
  const save=nodes(m.exports.fixtureTaskItem({...props,handleEditTask:(_id,payload)=>{sent=payload;}})).find(n=>typeof n.props.onClick==='function'&&textContent(n).includes('SAVE CHANGES'));
  assert.ok(save);save.props.onClick();assert.deepEqual(Array.from(sent.resourcesLink),links);
 });
 // Exercise the existing Departments callback directly, extracted from its AST.
 await test('Departments resource editor sends an array',async()=>{
  const source=fs.readFileSync(path.join(root,'client/app/dashboard/departments/page.tsx'),'utf8'),ast=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let declaration;
  function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='handleEditTask')declaration=node;ts.forEachChild(node,visit);}visit(ast);assert.ok(declaration);
  let sent;const context={api:{put:async(_url,payload)=>{sent=payload;}},editTitle:'Fixture title',editDescription:'Fixture description',editResources:links.join('\n'),editDeadline:'',editHours:'',fetchTasks(){},setIsEditOpen(){},showNotification(){},console:{error(){}}};
  const js=ts.transpileModule('const '+declaration.getText(ast)+';',{compilerOptions:{target:ts.ScriptTarget.ES2020}}).outputText;
  vm.runInNewContext(js+';globalThis.callback=handleEditTask;',context);await context.callback('task');assert.deepEqual(Array.from(sent.resourcesLink),links);
 });
}
async function proxy(){
 await test('Auth redirect retains cookie cleanup',async()=>{
  const cookieJar=()=>{const values=new Map();return{getAll:()=>[...values.values()],set(...args){const c=typeof args[0]==='object'?args[0]:{name:args[0],value:args[1],...(args[2]||{})};values.set(c.name,c);}};};
  const response=redirect=>({redirect,cookies:cookieJar()});
  const request={url:'https://example.com/dashboard',nextUrl:{pathname:'/dashboard'},headers:{},cookies:cookieJar()};request.cookies.set('sb-fixture-auth','expired');
  // Supply only fake public env values; the Auth implementation is mocked.
  const source=fs.readFileSync(path.join(root,'client/proxy.ts'),'utf8'),js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  const module={exports:{}};vm.runInNewContext(js,{module,exports:module.exports,URL,process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://fixture.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'fixture-public-key'}},require:n=>n==='next/server'?{NextResponse:{next:()=>response(false),redirect:()=>response(true)}}:{createServerClient:()=>({auth:{getUser:async()=>({data:{user:null},error:{message:'Refresh Token expired'}})}})},console:{error(){}}});
  const actual=await module.exports.default(request);assert.equal(actual.redirect,true);assert.equal(actual.cookies.getAll().find(c=>c.name==='sb-fixture-auth')?.maxAge,-1);
 });
}
async function layout(){
 for(const stored of [null,'invalid-json'])await test('Dashboard restores authenticated profile with '+(stored===null?'missing':'invalid')+' cache',async()=>{
  const ownProfile={id:'fixture',role:'Member',department:'IT'};let cached;
  const m=load('client/app/dashboard/layout.tsx',{api:{get:async()=>({data:ownProfile})},storage:{getItem:()=>stored,setItem:(_key,value)=>{cached=value;}}});m.exports.default({children:'Fixture'});m.effects[0]();await tick();assert.deepEqual(m.values[0],ownProfile);assert.equal(cached,JSON.stringify(ownProfile));
 });
 await test('Valid cached dashboard profile keeps the existing path',async()=>{
  let reads=0;const ownProfile={id:'fixture',role:'HR',department:'HR'};const m=load('client/app/dashboard/layout.tsx',{api:{get:async()=>{reads++;return{data:ownProfile};}},storage:{getItem:()=>JSON.stringify(ownProfile),setItem(){}}});m.exports.default({children:'Fixture'});m.effects[0]();await tick();assert.equal(reads,0);assert.deepEqual(JSON.parse(JSON.stringify(m.values[0])),ownProfile);
 });
 await test('Dashboard denies access when authenticated profile fetch fails',async()=>{
  const redirects=[];let writes=0;const m=load('client/app/dashboard/layout.tsx',{api:{get:async()=>{throw new Error('Fixture unauthorized');}},push:url=>redirects.push(url),storage:{getItem:()=>null,setItem:()=>writes++}});assert.equal(m.exports.default({children:'Fixture'}),null);m.effects[0]();await tick();assert.deepEqual(redirects,['/']);assert.equal(writes,0);
 });
 await test('Unmounted dashboard cannot write a late profile response',async()=>{
  let finish,writes=0;const pending=new Promise(resolve=>{finish=resolve;}),m=load('client/app/dashboard/layout.tsx',{api:{get:()=>pending},storage:{getItem:()=>null,setItem:()=>writes++}});m.exports.default({children:'Fixture'});const cleanup=m.effects[0]();cleanup();finish({data:{id:'fixture'}});await tick();assert.equal(writes,0);assert.equal(m.values[0],undefined);
 });
}
async function login(){
 const file=path.join(root,'client/components/auth/LoginForm.tsx'),source=fs.readFileSync(file,'utf8'),ast=ts.createSourceFile('LoginForm.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let declaration;
 function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='handleLogin')declaration=node;ts.forEachChild(node,visit);}visit(ast);assert.ok(declaration);
 const middleware=fs.readFileSync(path.join(root,'server/src/middleware/authMiddleware.ts'),'utf8'),specialEmail=middleware.match(/user\?\.email === '([^']+)'/)?.[1];assert.ok(specialEmail);
 await test('Special account still has a visible password field',()=>{
  const m=load('client/components/auth/LoginForm.tsx',{states:[specialEmail,'','','','',false,false],imports:{'@/lib/supabase':{createClient:()=>({})},'@/lib/sounds':{playClick(){},playSuccess(){},playError(){}}}});
  assert.ok(nodes(m.exports.default()).find(n=>n.props.id==='password'),'A password input must remain available for legitimate administrator login');
 });
 for(const item of [{name:'Special login uses the supplied password',email:specialEmail,password:'fixture-entered-secret',allowed:true},{name:'Special login still requires a password',email:specialEmail,password:'',allowed:false},{name:'Ordinary password whitespace remains part of the secret',email:'fixture@enactus.com',password:' fixture-entered-secret ',allowed:true}])await test(item.name,async()=>{
  let called=false,matches=false;
  const context={email:item.email,password:item.password,validateEmail:()=>true,validatePassword:p=>p.length>=6,setError(){},setIsLoading(){},playClick(){},playSuccess(){},playError(){},createClient:()=>({auth:{signInWithPassword:async input=>{called=true;matches=input.password===item.password;return{error:null};}}}),router:{push(){}},sessionStorage:{setItem(){},removeItem(){}},localStorage:{removeItem(){}},setTimeout:fn=>fn(),require:()=>({__esModule:true,default:{get:async()=>({data:{id:'fixture'}})}})};
  const js=ts.transpileModule('const '+declaration.getText(ast)+';',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;vm.runInNewContext(js+';globalThis.callback=handleLogin;',context);await context.callback({preventDefault(){}});
  assert.equal(called,item.allowed,'Auth must require typed credentials');if(item.allowed)assert.equal(matches,true,'Auth must receive the exact typed fixture password');
 });
}
async function missionPolicy(){
 for(const actor of [{role:'General President',department:'PM'},{role:'Vice President',department:'PM'},{role:'Member',department:'HR',title:'HR Coordinator - IT'},{role:'Head',department:'IT'},{role:'Vice Head',department:'IT'}]){
  const allowed=['Head','Vice Head'].includes(actor.role),user={id:'caller',...actor};
  await test('Mission create control '+actor.role+' '+(actor.title||''),()=>{
   const m=load('client/app/dashboard/tasks/page.tsx',{states:[[],user,false]});
   const tree=m.exports.default();assert.equal(textContent(tree).includes('COMMAND CENTER'),allowed);
  });
  await test('Mission edit control '+actor.role+' '+(actor.title||''),()=>{
   const m=load('client/app/dashboard/tasks/page.tsx',{extra:';module.exports.fixtureTaskItem=TaskItem;'});
   const task={id:'mission',title:'Fixture',description:'Fixture description',status:'Pending',department:'IT',assignedBy:{id:'caller'},assignedTo:{id:'caller'}};
   const tree=m.exports.fixtureTaskItem({task,user,canCreate:allowed,getStatusColor:()=>'',updateStatus(){},handleEditTask(){},handleDeleteTask(){}});
   const buttons=nodes(tree).filter(n=>typeof n.props.onClick==='function');assert.equal(buttons.some(n=>textContent(n).includes('EDIT')),allowed);
   if(!allowed)assert.equal(buttons.some(n=>/SUBMIT|UNSUBMIT|RECALL/.test(textContent(n))),false);
  });
 }
}
async function departmentScope(){
 for(const role of ['Head','Vice Head'])for(const item of [{name:'own only',responsible:[],select:false},{name:'duplicate own department',responsible:['IT'],select:false},{name:'explicit additional department',responsible:['IT','PR','PR'],select:true}])await test('Department filter '+role+' '+item.name,()=>{
  const user={id:'caller',role,department:'IT',responsibleDepartments:item.responsible};
  const m=load('client/app/dashboard/departments/page.tsx',{states:[[],[],'members','IT',user,false,'All']});
  const tree=m.exports.default(),filter=nodes(tree).find(n=>n.type==='Select'&&n.props.value==='IT');
  assert.equal(!!filter,item.select);
  if(filter)assert.deepEqual(nodes(filter).filter(n=>n.type==='SelectItem').map(n=>n.props.value),['IT','PR']);
 });
}
async function departmentMissions(){
 for(const actor of [{role:'Head',department:'IT'},{role:'Vice Head',department:'IT'},{role:'General President',department:'PM'},{role:'Vice President',department:'PM'},{role:'Member',department:'HR',title:'HR Coordinator - IT'}])await test('Departments Mission cards '+actor.role+' '+(actor.title||''),()=>{
  const dept=['General President','Vice President'].includes(actor.role)?'PM':'IT',user={id:'caller',responsibleDepartments:[],...actor};
  const task={id:'mission',title:'Authorized fixture mission',description:'Fixture mission description',status:'Pending',department:dept,taskGroupId:'group',assignedTo:{id:'member',name:'Fixture Member'},assignedBy:{id:'caller',name:'Fixture Head'}};
  const m=load('client/app/dashboard/departments/page.tsx',{states:[[],[task],'missions',dept,user,false,'All']});
  const tree=m.exports.default();assert.ok(textContent(tree).includes(task.title));
  const controls=nodes(tree).filter(n=>n.type==='Button'&&typeof n.props.onClick==='function');
  assert.equal(controls.some(n=>textContent(n).includes('EDIT')),['Head','Vice Head'].includes(actor.role));
  assert.equal(controls.some(n=>textContent(n).includes('DELETE')),['Head','Vice Head'].includes(actor.role));
 });
}
(async()=>{
 const cases={retry,resources,proxy,layout,login,missionPolicy,departmentScope,departmentMissions},chosen=process.argv.find(v=>v.startsWith('--case='))?.slice(7)||'all';
 for(const [name,run]of Object.entries(cases))if(chosen==='all'||chosen===name)await run();
 const out={mode:'Offline unit tests of actual frontend handlers; all Auth/API mocked',passed:results.filter(r=>r.status==='PASS').length,failed:results.filter(r=>r.status==='FAIL').length,tests:results};
 const label=process.argv.find(v=>v.startsWith('--label='))?.slice(8)||'latest';if(!/^[a-z0-9-]+$/.test(label))throw new Error('Invalid evidence label');
 fs.writeFileSync(path.join(__dirname,'frontend-'+label+'.json'),JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify(out,null,2));if(out.failed)process.exitCode=1;
})().catch(e=>{console.log(JSON.stringify({status:'test harness failure',message:e.message}));process.exitCode=1;});
