jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));
import { createClient } from '@supabase/supabase-js';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { createUser, deleteUser, getMemberHistory } from '../controllers/userController';
import { submitHours, updateHourStatus, deleteHourLog, recalculateUserHours } from '../controllers/hourController';
import { changePassword } from '../controllers/authController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';
import { randomBytes } from 'node:crypto';

const setup=() => {
  const db=mockSupabase({profiles:[profile('target',{role:'Member',department:'PR'})],tasks:[],hour_logs:[{id:'log',user_id:'target',amount:20,status:'Pending',is_test:false}]});
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);return db;
};
beforeEach(()=>jest.clearAllMocks());

describe('Approved completion P1 scope boundaries',()=>{
  const actions=[
    ['account removal',deleteUser,{},{id:'target'}],
    ['private history',getMemberHistory,{},{id:'target'}],
    ['hour grant',submitHours,{targetUserId:'target',amount:20,description:'Scope fixture'},{}],
    ['hour review',updateHourStatus,{status:'Approved'},{id:'log'}],
    ['hour deletion',deleteHourLog,{},{id:'log'}],
    ['hour recalculation',recalculateUserHours,{userId:'target'},{}],
  ] as const;
  test.each(actions)('HR Head foreign %s is denied before mutation',async(_label,handler,body,params)=>{
    const db=setup();const before=structuredClone(db.tables);
    expect((await invoke(handler,profile('actor',{role:'Head',department:'HR'}),body,params)).statusCode).toBe(403);
    expect(db.tables).toEqual(before);expect(db.auth.admin.deleteUser.mock.calls.length).toBe(0);
  });
  test.each(actions)('HR Head legitimate own-HR %s still succeeds',async(label,handler,body,params)=>{
    const db=setup();db.tables.profiles[0].department='HR';
    if(label==='hour recalculation')db.rpc.mockResolvedValueOnce({data:{totalHours:20,totalPoints:3.33,tasksCompleted:0},error:null});
    const result=await invoke(handler,profile('actor',{role:'Head',department:'HR'}),body,params);
    expect(result.statusCode).toBe(label==='hour grant'?201:200);
    if(label==='account removal')expect(db.auth.admin.deleteUser.mock.calls.length).toBe(1);
  });
  test.each([deleteUser,getMemberHistory,deleteHourLog])('Coordinator cannot use foreign known IDs',async handler=>{
    const db=setup();
    const actor=profile('actor',{role:'Member',position:'Member',title:'HR Coordinator - IT'});
    expect((await invoke(handler,actor,{}, {id:handler===deleteHourLog?'log':'target'})).statusCode).toBe(403);
    expect(db.writes.length).toBe(0);expect(db.auth.admin.deleteUser.mock.calls.length).toBe(0);
  });
  test.each([
    profile('hr',{role:'HR',position:'Member'}),
    profile('tl',{role:'Member',position:'Team Leader',responsible_departments:['PR']}),
  ])('Legacy recruiter $id cannot assign leadership after explicit owner approval',async actor=>{
    const db=setup();
    const result=await invoke(createUser,actor,{name:'New Member',email:'scope-fixture@enactus.com',password:randomBytes(16).toString('hex'),role:'Head',department:'PR',position:'Member'});
    expect(result.statusCode).toBe(403);expect(db.writes.length).toBe(0);expect(db.auth.admin.createUser.mock.calls.length).toBe(0);
  });
});

test('Approved P2 recalculation uses service RPC, not a separate profile write',async()=>{
  const db=setup();db.tables.profiles[0].department='HR';db.rpc.mockResolvedValueOnce({data:{message:'User profile synchronized successfully',totalHours:110,tasksCompleted:1,totalPoints:18.33},error:null});
  const result=await invoke(recalculateUserHours,profile('hr',{role:'Head',department:'HR',position:'Member'}),{userId:'target'});
  expect(result.statusCode).toBe(200);expect(result.body.totalPoints).toBe(18.33);
  expect(db.rpc).toHaveBeenCalledWith('recalculate_hours_atomic',{p_user_id:'target'});expect(db.writes.length).toBe(0);
});
test('Approved P2 missing/error RPC fails closed with no split-write fallback',async()=>{
  const db=setup();db.tables.profiles[0].department='HR';db.rpc.mockResolvedValueOnce({data:null,error:{code:'PGRST202'}});
  expect((await invoke(recalculateUserHours,profile('hr',{role:'Head',department:'HR',position:'Member'}),{userId:'target'})).statusCode).toBe(500);
  expect(db.writes.length).toBe(0);
});

describe('Approved P3 current-password verification',()=>{
  const verify=jest.fn(),signOut=jest.fn();
  beforeEach(()=>{
    setup();process.env.SUPABASE_URL='http://127.0.0.1:1';process.env.SUPABASE_SERVICE_ROLE_KEY='offline-test-placeholder';
    verify.mockReset();signOut.mockReset().mockResolvedValue({error:null});
    (createClient as jest.Mock).mockReturnValue({auth:{signInWithPassword:verify,signOut}});
  });
  test('missing current password is rejected before changing credentials',async()=>{
    const db=setup();const result=await invoke(changePassword,profile('actor'),{newPassword:randomBytes(16).toString('hex')});
    expect(result.statusCode).toBe(400);expect(db.auth.admin.updateUserById.mock.calls.length).toBe(0);
  });
  test('incorrect current password cannot use an existing session to change the password',async()=>{
    const db=setup();verify.mockResolvedValue({data:{user:null,session:null},error:{status:400,code:'invalid_credentials'}});
    const result=await invoke(changePassword,profile('actor'),{currentPassword:randomBytes(16).toString('hex'),newPassword:randomBytes(16).toString('hex')});
    expect(result.statusCode).toBe(401);expect(db.auth.admin.updateUserById.mock.calls.length).toBe(0);
  });
  test('valid verification disposes only temporary session and preserves cached admin client',async()=>{
    const db=setup();verify.mockResolvedValue({data:{user:{id:'actor'},session:{}},error:null});
    expect((await invoke(changePassword,profile('actor'),{currentPassword:randomBytes(16).toString('hex'),newPassword:randomBytes(16).toString('hex')})).statusCode).toBe(200);
    expect(verify.mock.calls.length).toBe(1);expect(signOut).toHaveBeenCalledWith({scope:'local'});expect(db.auth.admin.updateUserById.mock.calls.length).toBe(1);
  });
  test('mismatched verification UUID fails closed',async()=>{
    const db=setup();verify.mockResolvedValue({data:{user:{id:'different-user'},session:{}},error:null});
    expect((await invoke(changePassword,profile('actor'),{currentPassword:randomBytes(16).toString('hex'),newPassword:randomBytes(16).toString('hex')})).statusCode).toBe(403);
    expect(db.auth.admin.updateUserById.mock.calls.length).toBe(0);expect(signOut.mock.calls.length).toBe(1);
  });
  test('temporary-session cleanup failure prevents a password mutation',async()=>{
    const db=setup();verify.mockResolvedValue({data:{user:{id:'actor'},session:{}},error:null});signOut.mockResolvedValue({error:{status:503}});
    expect((await invoke(changePassword,profile('actor'),{currentPassword:randomBytes(16).toString('hex'),newPassword:randomBytes(16).toString('hex')})).statusCode).toBe(503);
    expect(db.auth.admin.updateUserById.mock.calls.length).toBe(0);
  });
});
