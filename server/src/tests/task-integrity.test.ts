jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { createTask, editTask, deleteTask, getTasks } from '../controllers/taskController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const mission=(id:string,extra:any={})=>({id,title:'Mission',description:'Fixture description',task_group_id:'group',assigned_by:'caller',assigned_to:'member',department:'IT',status:'Pending',task_hours:1,is_test:false,...extra});
beforeEach(()=>jest.clearAllMocks());

describe('Distinct Mission group listing',()=>{
 test('keeps repeated content from distinct groups while deduplicating within a group',async()=>{
  const db=mockSupabase({tasks:[mission('one',{task_group_id:'group-one'}),mission('duplicate',{task_group_id:'group-one',status:'Completed'}),mission('two',{task_group_id:'group-two'})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await invoke(getTasks,profile('caller',{role:'Head',department:'IT'}));
  expect(result.statusCode).toBe(200);expect(result.body.map((t:any)=>t.id)).toEqual(['duplicate','two']);
 });
});

describe('Mission create fields',()=>{
 test('stores validated resources and deadline and preserves pseudo-decimal reward',async()=>{
  const db=mockSupabase({profiles:[profile('member',{role:'Member',department:'IT'})],tasks:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await invoke(createTask,profile('caller',{role:'Head',department:'IT'}),{title:'Mission',description:'A complete fixture description',resourcesLink:['https://example.com/resource'],deadline:'2026-11-01T12:00:00Z',taskHours:1.30});
  expect(result.statusCode).toBe(201);
  expect(db.tables.tasks[0]).toMatchObject({resources_link:['https://example.com/resource'],deadline:'2026-11-01T12:00:00Z',task_hours:1.30,assigned_to:'member'});
 });
});

describe.each([['edit',editTask],['delete',deleteTask]] as const)('Mission group %s authorization',(_label,handler)=>{
 test.each([
  ['partition',mission('other',{is_test:true})],
  ['creator',mission('other',{assigned_by:'someone-else'})],
 ])('rejects unauthorized sibling %s before any mutation',async(_reason,sibling)=>{
  const db=mockSupabase({tasks:[mission('anchor'),sibling],profiles:[profile('member')],hour_logs:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await invoke(handler,profile('caller',{role:'Member',department:'IT'}),{title:'Changed'},{id:'anchor'});
  expect(result.statusCode).toBe(403);expect(db.writes).toEqual([]);
 });
 test('a coordinator cannot extend group changes into another department',async()=>{
  const db=mockSupabase({tasks:[mission('anchor',{assigned_by:'creator'}),mission('other',{assigned_by:'creator',department:'PR'})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await invoke(handler,profile('caller',{role:'Member',department:'HR',title:'HR Coordinator - IT'}),{title:'Changed'},{id:'anchor'});
  expect(result.statusCode).toBe(403);expect(db.writes).toEqual([]);
 });
 test('same-partition creator group operations remain allowed',async()=>{
  const db=mockSupabase({tasks:[mission('anchor'),mission('other')]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(handler,profile('caller',{role:'Member',department:'IT'}),{title:'Changed'},{id:'anchor'})).statusCode).toBe(200);
  expect(_label==='edit'?db.tables.tasks.every(t=>t.title==='Changed'):db.tables.tasks.length===0).toBe(true);
 });
 test('preserves explicitly delegated Head authority',async()=>{
  const db=mockSupabase({tasks:[mission('anchor',{assigned_by:'other'}),mission('sibling',{assigned_by:'other'})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(handler,profile('caller',{role:'Head',department:'PR',responsible_departments:['IT']}),{title:'Changed'},{id:'anchor'})).statusCode).toBe(200);
 });
 test('sibling query error cannot fall through to a broad group write',async()=>{
  const db=mockSupabase({tasks:[mission('anchor')]});db.failNext('tasks','select',1);(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(handler,profile('caller',{role:'Head',department:'IT',position:'Member'}),{title:'Changed'},{id:'anchor'})).statusCode).toBe(500);expect(db.writes).toEqual([]);
 });
});

describe('Completed group reward fidelity',()=>{
 const run=async(body:any)=>{
  const db=mockSupabase({tasks:[mission('anchor',{status:'Completed',assigned_to:'one',task_hours:1}),mission('sibling',{status:'Completed',assigned_to:'two',task_hours:2})],profiles:[profile('one',{hours_approved:60,points:10}),profile('two',{hours_approved:120,points:20})],hour_logs:[{id:'log-one',task_id:'anchor',user_id:'one',amount:60},{id:'log-two',task_id:'sibling',user_id:'two',amount:120}]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(editTask,profile('caller',{role:'Head',department:'IT',position:'Member'}),body,{id:'anchor'})).statusCode).toBe(200);return db;
 };
 test('title-only edit preserves different sibling rewards',async()=>{const db=await run({title:'Renamed'});expect(db.tables.hour_logs.map(l=>l.amount)).toEqual([60,120]);expect(db.tables.profiles.map(p=>p.hours_approved)).toEqual([60,120]);});
 test('a new common reward uses each sibling previous reward',async()=>{const db=await run({taskHours:3});expect(db.tables.profiles.map(p=>p.hours_approved)).toEqual([180,180]);expect(db.tables.hour_logs.map(l=>l.amount)).toEqual([180,180]);});
 test('reward matching the anchor still updates a different sibling',async()=>{const db=await run({taskHours:1});expect(db.tables.profiles.map(p=>p.hours_approved)).toEqual([60,60]);expect(db.tables.hour_logs.map(l=>l.amount)).toEqual([60,60]);});
});
