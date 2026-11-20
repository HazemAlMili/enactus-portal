jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
import request from 'supertest';
import app from '../index';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { getSystemStats, cleanupTestData, triggerBackup, fixTaskApprovalLogs } from '../controllers/adminController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

beforeEach(()=>jest.clearAllMocks());
describe.each(['super_admin','Head'])('Test administrator %s cannot enter the global maintenance plane',role=>{
 test.each([['stats',getSystemStats],['cleanup',cleanupTestData],['backup',triggerBackup],['repair',fixTaskApprovalLogs]] as const)('controller %s denies before any data/Auth operation',async(_label,handler)=>{
  const caller=profile('caller',{role,department:'IT',is_test:true}),db=mockSupabase({profiles:[caller],tasks:[],hour_logs:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await invoke(handler,caller);
  expect(result.statusCode).toBe(403);expect(db.queries).toEqual([]);expect(db.writes).toEqual([]);expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
 });
 test.each([['get','stats'],['post','cleanup-test-data'],['post','trigger-backup'],['post','fix-task-approval-logs']] as const)('route %s /admin/%s denies the stored test profile',async(method,path)=>{
  const db=mockSupabase({profiles:[profile('caller',{role,department:'IT',is_test:true})],tasks:[],hour_logs:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await request(app)[method]('/api/admin/'+path).set('Authorization','Bearer fixture-token');expect(result.status).toBe(403);expect(db.writes).toEqual([]);expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
 });
});
test.each(['Head','super_admin'])('stats access distinguishes ordinary IT Head from diagnostic %s',async role=>{
 const db=mockSupabase({profiles:[profile('caller',{role,department:'IT',is_test:false})],tasks:[],hour_logs:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
 const result=await request(app).get('/api/admin/stats').set('Authorization','Bearer fixture-token');expect(result.status).toBe(role==='super_admin'?200:403);if(role==='super_admin')expect(result.body.database.status).toBe('connected');
});
