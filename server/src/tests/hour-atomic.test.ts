jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { submitHours, updateHourStatus, deleteHourLog } from '../controllers/hourController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const log = { id: 'log', user_id: 'target', amount: 30, status: 'Pending', is_test: false, approved_by: null };
const caller = profile('hr', { role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT' });
const setup = (approved = false) => {
  const db = mockSupabase({ profiles: [profile('target', { role: 'Member', department: 'IT', hours_approved: approved ? 30 : 0, points: approved ? 5 : 0 })], hour_logs: [{ ...log, status: approved ? 'Approved' : 'Pending' }] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db); return db;
};
test.each(['insert','update','delete'] as const)('%s failure rolls back profile changes in contract fixture', async operation => {
  const db = setup(operation === 'delete'), before = structuredClone(db.tables);
  db.failNext('hour_logs', operation);
  const result = operation === 'insert'
    ? await invoke(submitHours, caller, { amount: 30, description: 'Atomic failure', targetUserId: 'target' })
    : await invoke(operation === 'update' ? updateHourStatus : deleteHourLog, caller, { status: 'Approved' }, { id: 'log' });
  expect(result.statusCode).toBe(500); expect(db.tables).toEqual(before);
});
test('approved status repeated does not reward twice and leaving Approved reverses once', async () => {
  const db = setup();
  for (let i=0;i<2;i++) expect((await invoke(updateHourStatus, caller, {status:'Approved'}, {id:'log'})).statusCode).toBe(200);
  expect(db.tables.profiles[0]).toMatchObject({hours_approved:30,points:5});
  for (let i=0;i<2;i++) expect((await invoke(updateHourStatus, caller, {status:'Rejected'}, {id:'log'})).statusCode).toBe(200);
  expect(db.tables.profiles[0]).toMatchObject({hours_approved:0,points:0});
});
test.each([submitHours,updateHourStatus,deleteHourLog])('absent/error RPC fails closed, never uses legacy writes', async handler => {
  const db=setup(); db.rpc.mockResolvedValue({data:null,error:{code:'PGRST202'}});
  const result=await invoke(handler,caller,{amount:30,description:'Missing dependency',targetUserId:'target',status:'Approved'},{id:'log'});
  expect(result.statusCode).toBe(500); expect(db.writes).toEqual([]);
});
test('controller passes checked full log snapshot and exact service operation', async () => {
  const db=setup(); await invoke(updateHourStatus,caller,{status:'Approved'},{id:'log'});
  expect(db.rpc).toHaveBeenCalledWith('mutate_hour_log_atomic',{p_operation:'status',p_log:{status:'Approved',approved_by:'hr'},p_expected:log});
});
