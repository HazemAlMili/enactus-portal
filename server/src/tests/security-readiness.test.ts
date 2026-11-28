jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { cleanupTestData } from '../controllers/adminController';
import { submitHours, updateHourStatus } from '../controllers/hourController';
import { mockSupabase, profile, invoke } from './helpers/mockSupabase';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import ts from 'typescript';

beforeEach(()=>jest.clearAllMocks());

describe('Post-reset hour submission must surface bookkeeping errors',()=>{
  test.each(['target-read','target-write','own-write'])('%s failure must not create an approved log',async stage=>{
    const caller=profile('caller',{role:'Member',department:'HR',position:'Member',title:'HR Coordinator - IT',hours_approved:0,points:0});
    const db=mockSupabase({profiles:[caller,profile('target',{role:'Member',department:'IT',hours_approved:0,points:0})],hour_logs:[]});
    db.failNext('profiles',stage==='target-read'?'select':'update');
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result=await invoke(submitHours,caller,{amount:60,description:'Synthetic bookkeeping failure',...(stage==='own-write'?{}:{targetUserId:'target'})});
    expect(result.statusCode).toBe(500);
    expect(db.tables.hour_logs).toEqual([]);
    expect(db.writes).toEqual([]);
  });
  test.each([false,true])('successful approved submission preserves calculations and raw response, own=%s',async own=>{
    const caller=profile('caller',{role:'Member',department:'HR',position:'Member',title:'HR Coordinator - IT',hours_approved:0,points:0});
    const db=mockSupabase({profiles:[caller,profile('target',{role:'Member',department:'IT',hours_approved:0,points:0})],hour_logs:[]});
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result=await invoke(submitHours,caller,{amount:60,description:'Synthetic approved hours',...(own?{}:{targetUserId:'target'})});
    const id=own?'caller':'target';
    expect(result.statusCode).toBe(201);expect(result.body).toMatchObject({amount:60,status:'Approved',user_id:id,approved_by:'caller',is_test:false});
    expect(db.tables.profiles.find(p=>p.id===id)).toMatchObject({hours_approved:60,points:10});
    expect(db.tables.hour_logs).toHaveLength(1);
  });
});
describe('GAP-27 manual bootstrap credential boundary, never executed against Auth',()=>{
  // Execute the actual main function body only; omit its CLI footer and env/SDK imports.
  function load(password?:string,existing=false){
    const file=path.join(__dirname,'../scripts/createSuperAdmin.ts'),source=fs.readFileSync(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
    const main=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='main')!;
    const db=mockSupabase({profiles:[]}),listUsers=jest.fn(async()=>({data:{users:existing?[{id:'fixture-admin',email:emailLiteral()}]:[]},error:null}));
    const admin={...db.auth.admin,listUsers,updateUserById:jest.fn(async()=>({data:{user:{id:'fixture-admin'}},error:null}))};
    function emailLiteral(){let email='';function visit(n:ts.Node){if(ts.isVariableDeclaration(n)&&n.name.getText(tree)==='email'&&n.initializer&&ts.isStringLiteral(n.initializer))email=n.initializer.text;ts.forEachChild(n,visit);}visit(tree);return email;}
    const output:any[]=[];const context:any={getSupabaseAdmin:jest.fn(()=>({...db,auth:{admin}})),process:{env:{SUPABASE_URL:'http://127.0.0.1',SUPABASE_SERVICE_ROLE_KEY:'fixture-only',ENACTUS_BOOTSTRAP_PASSWORD:password},exit:(exitCode:number)=>{throw {exitCode};}},console:{log:(...args:any[])=>output.push(args),error:(...args:any[])=>output.push(args)}};
    const js=ts.transpileModule(main.getText(tree),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
    vm.runInNewContext(js+';globalThis.run=main;',context);
    return {context,db,admin,output};
  }
  test.each([undefined,'','short'])('missing/short operator secret fails before accessing SDK (%s)',async value=>{
    const f=load(value);await expect(f.context.run()).rejects.toEqual({exitCode:1});
    expect(f.context.getSupabaseAdmin).not.toHaveBeenCalled();expect(f.admin.listUsers).not.toHaveBeenCalled();expect(f.db.writes).toEqual([]);
  });
  test.each([false,true])('uses exact operator input without logging it, existing=%s',async existing=>{
    const password=' fixture operator secret ',f=load(password,existing);
    await expect(f.context.run()).rejects.toEqual({exitCode:0});
    const sent=existing?f.admin.updateUserById.mock.calls[0]:f.admin.createUser.mock.calls[0];
    expect(JSON.stringify(sent)).toContain(password);
    expect(JSON.stringify(f.output)).not.toContain(password);
    expect(f.db.tables.profiles[0]).toMatchObject({role:'super_admin',department:'IT',position:'Member',is_test:false});
  });
});

describe.each(['select','update'] as const)('GAP-32 hour status must not advance after failed profile %s',stage=>{
  test.each([
    ['Pending','Approved',0,0],
    ['Approved','Rejected',60,10],
    ['Approved','Pending',60,10],
  ])('%s → %s preserves the log if profile bookkeeping fails',async (from,to,hours,points)=>{
    const db=mockSupabase({profiles:[profile('owner',{hours_approved:hours,points})],hour_logs:[{id:'log',user_id:'owner',status:from,amount:60,is_test:false}]});
    db.failNext('profiles',stage);(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result=await invoke(updateHourStatus,profile('hr',{role:'Head',department:'HR',position:'Member'}),{status:to},{id:'log'});
    expect(result.statusCode).toBe(500);expect(db.tables.hour_logs[0].status).toBe(from);
    expect(db.writes.some(w=>w.table==='hour_logs')).toBe(false);
  });
});

describe('Portal cleanup is unavailable to ordinary IT Head, even with dependency failures',()=>{
  const caller=profile('operator',{role:'Head',department:'IT'});
  function fixture(){const db=mockSupabase({profiles:[profile('demo',{is_test:true}),profile('real')],tasks:[{id:'test-task',is_test:true}],hour_logs:[{id:'test-log',is_test:true}]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);return db;}
  test.each([0,1,2])('denial precedes count failure %s and all mutations',async skip=>{
    const db=fixture();db.failNext(['profiles','tasks','hour_logs'][skip]);
    expect((await invoke(cleanupTestData,caller)).statusCode).toBe(403);expect(db.queries).toEqual([]);expect(db.writes).toEqual([]);expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
  });
  test('denial precedes profile enumeration or Auth deletion',async()=>{
    const db=fixture();db.failNext('profiles','select',1);
    expect((await invoke(cleanupTestData,caller)).statusCode).toBe(403);expect(db.queries).toEqual([]);expect(db.writes).toEqual([]);expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
  });
  test('unavailable Auth service cannot turn denied cleanup into an attempted deletion',async()=>{
    const db=fixture();db.auth.admin.deleteUser.mockResolvedValue({error:{message:'Injected fixture Auth error'} as any});
    const result=await invoke(cleanupTestData,caller);expect(result.statusCode).toBe(403);expect(db.writes).toEqual([]);expect(result.body.success).not.toBe(true);expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
  });
  test.each(['tasks','hour_logs'])('denial precedes %s deletion even if the dependency is broken',async table=>{
    const db=fixture();db.failNext(table,'delete');const result=await invoke(cleanupTestData,caller);expect(result.statusCode).toBe(403);expect(result.body.success).not.toBe(true);expect(db.writes).toEqual([]);
  });
  test('a healthy database does not grant IT Head cleanup; real and test rows are retained',async()=>{
    const db=fixture(),result=await invoke(cleanupTestData,caller);
    expect(result.statusCode).toBe(403);expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(db.tables.tasks).toHaveLength(1);expect(db.tables.hour_logs).toHaveLength(1);expect(db.tables.profiles).toHaveLength(2);expect(db.writes).toEqual([]);
  });
});
