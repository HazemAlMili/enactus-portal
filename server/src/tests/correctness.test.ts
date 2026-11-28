jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { addWarning, deleteWarning, getLeaderboard } from '../controllers/userController';
import { changePassword } from '../controllers/authController';
import { updateHourStatus } from '../controllers/hourController';
import healthRouter from '../routes/health';
import { getSystemStats } from '../controllers/adminController';
import { submitHours, getHours } from '../controllers/hourController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

beforeEach(()=>jest.clearAllMocks());
describe('Hour input and scope query errors',()=>{
 const coordCaller=()=>profile('caller',{role:'Member',department:'HR',position:'Member',title:'HR Coordinator - IT'});
 test.each([0.2,-0.2])('rejects a nonzero input that rounds to zero minutes: %s',async amount=>{const db=mockSupabase({profiles:[coordCaller()]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(submitHours,coordCaller(),{amount,description:'Fixture session'})).statusCode).toBe(400);expect(db.writes).toEqual([]);});
 test('a valid signed integer amount preserves the raw log response',async()=>{const db=mockSupabase({profiles:[coordCaller()]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);const result=await invoke(submitHours,coordCaller(),{amount:-30,description:'Fixture deduction'});expect(result.statusCode).toBe(201);expect(result.body).toMatchObject({amount:-30,status:'Approved',user_id:'caller',is_test:false});});
 test('scope lookup failure is not reported as an empty successful list',async()=>{const db=mockSupabase({profiles:[],hour_logs:[]});db.failNext('profiles');(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(getHours,profile('caller',{role:'Head',department:'IT'}))).statusCode).toBe(500);});
 test('legitimate empty scoped history remains an empty array',async()=>{const db=mockSupabase({profiles:[],hour_logs:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(getHours,profile('caller',{role:'Head',department:'IT'}))).body).toEqual([]);});
});
describe('Admin statistics query failures',()=>{
 test('failed count cannot produce a healthy zero count',async()=>{const db=mockSupabase();db.failNext('profiles');(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(getSystemStats,profile('caller',{role:'super_admin'}))).statusCode).toBe(500);});
 test.each([['super_admin','IT'],['Head','IT']])('diagnostic statistics respect the approved boundary for %s/%s',async(role,department)=>{const db=mockSupabase();(getSupabaseAdmin as jest.Mock).mockReturnValue(db);const result=await invoke(getSystemStats,profile('caller',{role,department}));expect(result.statusCode).toBe(role==='super_admin'?200:403);if(role==='super_admin')expect(result.body.data).toEqual({users:{total:0,test:0},tasks:{total:0,pending:0,completed:0,test:0},hourLogs:{total:0,pending:0,test:0}});else expect(db.queries).toEqual([]);expect(db.writes).toEqual([]);});
 test('non-admin role remains denied',async()=>{const db=mockSupabase();(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(getSystemStats,profile('caller',{role:'Member',department:'IT'}))).statusCode).toBe(403);});
});
describe.each([['add',addWarning],['delete',deleteWarning]] as const)('Warning %s isolation',(_label,handler)=>{
 test.each([[true,false],[false,true]])('rejects caller=%s target=%s without a profile write',async(callerTest,targetTest)=>{
  const db=mockSupabase({profiles:[profile('target',{role:'Member',is_test:targetTest,warnings:[{reason:'Fixture'}]})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(handler,profile('caller',{is_test:callerTest}),{reason:'Fixture'},{id:'target',index:'0'})).statusCode).toBe(403);expect(db.writes).toEqual([]);
 });
 test.each([true,false])('preserves legitimate same-partition operation is_test=%s',async is_test=>{
  const db=mockSupabase({profiles:[profile('target',{role:'Member',is_test,warnings:[{reason:'Fixture'}]})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(handler,profile('caller',{role:'Head',department:'HR',is_test,position:'Member'}),{reason:'Fixture'},{id:'target',index:'0'})).statusCode).toBe(200);
 });
});
describe('Warning index validity',()=>{
 test.each(['abc','1junk','0.5','-1','999','9007199254740993'])('rejects malformed/out-of-range index %s',async index=>{
  const db=mockSupabase({profiles:[profile('target',{warnings:[{reason:'One'},{reason:'Two'}]})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(deleteWarning,profile('caller',{role:'Head',department:'HR',position:'Member'}),{},{id:'target',index})).statusCode).toBe(400);expect(db.writes).toEqual([]);
 });
 test('valid index removes exactly one warning and keeps response shape',async()=>{
  const db=mockSupabase({profiles:[profile('target',{warnings:[{reason:'One'},{reason:'Two'}]})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(deleteWarning,profile('caller',{role:'Head',department:'HR',position:'Member'}),{},{id:'target',index:'0'})).body).toEqual({message:'Warning deleted successfully.',warnings:[{reason:'Two'}]});
 });
});
describe('Leaderboard cached caller rank',()=>{
 test('a second caller gets their own rank from the shared ranking cache',async()=>{
  const db=mockSupabase({profiles:[profile('one',{role:'Member',department:'IT',is_highboard:false,hours_approved:120}),profile('two',{role:'Member',department:'IT',is_highboard:false,hours_approved:60})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const first=await invoke(getLeaderboard,profile('one'));const second=await invoke(getLeaderboard,profile('two'));
  expect(first.body.currentUserRank).toBe(1);expect(second.body.currentUserRank).toBe(2);expect(second.body.topUsers).toEqual(first.body.topUsers);expect(second.headers['X-Cache']).toBe('HIT');expect(db.queries).toHaveLength(1);
  expect((await invoke(getLeaderboard,profile('not-ranked'))).body.currentUserRank).toBeNull();
 });
 test('demo ranking bypasses the real cache and filters real profiles',async()=>{
  const db=mockSupabase({profiles:[profile('demo',{role:'Member',department:'IT',is_highboard:false,is_test:true,hours_approved:5}),profile('real',{role:'Member',department:'IT',is_highboard:false,hours_approved:120})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await invoke(getLeaderboard,profile('demo',{is_test:true}));expect(result.body.topUsers.map((p:any)=>p.id)).toEqual(['demo']);expect(result.headers['X-Cache']).toBe('MISS');
 });
});
describe('Health warm reports actual query failures',()=>{
 const handler=(healthRouter as any).stack.find((l:any)=>l.route?.path==='/warm').route.stack[0].handle;
 test('a resolved SDK error is failed health, not warmed',async()=>{const db=mockSupabase();db.failNext('profiles');(getSupabaseAdmin as jest.Mock).mockReturnValue(db);const result=await invoke(handler,profile());expect(result.statusCode).toBe(500);expect(result.body.status).toBe('failed');});
 test('successful warm retains existing response fields',async()=>{const db=mockSupabase();(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(handler,profile())).body).toMatchObject({status:'warmed',provider:'Supabase PostgreSQL'});});
});
describe('Password request type validity',()=>{
 test.each([12345678,{length:8},['valid-looking']])('rejects a non-string without Auth mutation',async newPassword=>{const db=mockSupabase();(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(changePassword,profile(),{newPassword})).statusCode).toBe(400);expect(db.auth.admin.updateUserById).not.toHaveBeenCalled();});
 test('approved P3 requires the existing-current-password field before any mutation',async()=>{const db=mockSupabase();(getSupabaseAdmin as jest.Mock).mockReturnValue(db);expect((await invoke(changePassword,profile(),{newPassword:'fixture-password'})).statusCode).toBe(400);expect(db.auth.admin.updateUserById.mock.calls.length).toBe(0);});
});
describe('Approved hour exit bookkeeping',()=>{
 const hrHead=()=>profile('caller',{role:'Head',department:'HR',position:'Member'});
 test.each([undefined,'Other',{}])('rejects malformed status before reward writes',async status=>{
  const db=mockSupabase({profiles:[profile('owner')],hour_logs:[{id:'log',user_id:'owner',is_test:false,status:'Approved',amount:60}]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(updateHourStatus,hrHead(),{status},{id:'log'})).statusCode).toBe(400);expect(db.writes).toEqual([]);
 });
 test.each(['Pending','Rejected'])('removes old approved reward on transition to %s',async status=>{
  const db=mockSupabase({profiles:[profile('owner')],hour_logs:[{id:'log',user_id:'owner',is_test:false,status:'Approved',amount:60}]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(updateHourStatus,hrHead(),{status},{id:'log'})).statusCode).toBe(200);expect(db.tables.profiles[0]).toMatchObject({hours_approved:60,points:10});
 });
 test('repeating Approved does not grant the reward twice',async()=>{const db=mockSupabase({profiles:[profile('owner')],hour_logs:[{id:'log',user_id:'owner',is_test:false,status:'Approved',amount:60}]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);await invoke(updateHourStatus,hrHead(),{status:'Approved'},{id:'log'});expect(db.writes.filter(w=>w.table==='profiles')).toEqual([]);});
});
