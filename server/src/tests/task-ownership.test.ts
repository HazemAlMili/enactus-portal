jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { updateTask } from '../controllers/taskController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

beforeEach(()=>jest.clearAllMocks());
describe('Assignee controls Mission submissions',()=>{
 test.each([{status:'Submitted',submissionLink:['https://example.com/work']},{submissionLink:['https://example.com/replacement']}])('rejects another user changing submission content',async body=>{
  const db=mockSupabase({tasks:[{id:'task',assigned_to:'owner',assigned_by:'creator',department:'IT',is_test:false,status:'Pending'}]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(updateTask,profile('other',{role:'Member',department:'IT'}),body,{id:'task'})).statusCode).toBe(403);expect(db.writes).toEqual([]);
 });
 test.each(['Member','HR','Head'])('assignee %s keeps normal submission and raw response',async role=>{
  const db=mockSupabase({tasks:[{id:'task',assigned_to:'owner',department:'IT',is_test:false,status:'Pending'}]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const result=await invoke(updateTask,profile('owner',{role,department:'IT'}),{status:'Submitted',submissionLink:['https://example.com/work']},{id:'task'});
  expect(result.statusCode).toBe(200);expect(result.body).toMatchObject({id:'task',status:'Submitted',submission_link:['https://example.com/work']});
 });
 test('existing review without submission edits remains unchanged',async()=>{
  const db=mockSupabase({profiles:[profile('owner')],tasks:[{id:'task',assigned_to:'owner',assigned_by:'creator',department:'IT',is_test:false,status:'Submitted',task_hours:0}],hour_logs:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(updateTask,profile('reviewer',{role:'Head',department:'IT'}),{status:'Completed'},{id:'task'})).statusCode).toBe(200);
 });
});
