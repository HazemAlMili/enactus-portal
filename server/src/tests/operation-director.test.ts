jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
jest.mock('../lib/requestLimits',()=>({markAuthenticatedForRateLimit:jest.fn(),authenticatedRequestLimiter:(_req:any,_res:any,next:any)=>next()}));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import userRoutes from '../routes/userRoutes';
import taskRoutes from '../routes/taskRoutes';
import hourRoutes from '../routes/hourRoutes';
import {mockSupabase,profile} from './helpers/mockSupabase';
const depts=['PR','FR','PR-FR','PM','IT','Logistics','Marketing'];
function fixture(status='Pending'){
 const actor=profile('caller',{role:'Operation Director',department:null}),members=depts.map((department,i)=>profile('member-'+i,{role:'Member',department,is_highboard:false,hours_approved:0,points:0,tasks_completed:0}));
 const tasks=members.map((m,i)=>({id:'mission-'+i,title:'Mission '+i,description:'Synthetic director fixture',department:m.department,assigned_to:m.id,assigned_by:'other-head',status,is_test:false,task_hours:0}));
 const logs=members.map((m,i)=>({id:'log-'+i,user_id:m.id,amount:30,status:'Pending',is_test:false}));
 const db=mockSupabase({profiles:[actor,...members,profile('test-member',{role:'Member',department:'PR-FR',is_test:true})],tasks:[...tasks,{...tasks[0],id:'test-mission',is_test:true}],hour_logs:logs});
 (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
 const app=express();app.use(express.json());app.use('/api/users',userRoutes);app.use('/api/tasks',taskRoutes);app.use('/api/hours',hourRoutes);
 const api=(method:'get'|'post'|'put'|'delete',url:string,body?:any)=>{const req=request(app)[method]('/api'+url).auth('fixture-token',{type:'bearer'});return body===undefined?req:req.send(body);};
 return{db,api};
}
beforeEach(()=>jest.clearAllMocks());
test('actual roster route combines PR/FR/PR-FR+PM, with no Logistics/IT/test exposure',async()=>{const{api,db}=fixture();const response=await api('get','/users?view=squad');expect(response.status).toBe(200);expect(response.body.map((p:any)=>p.id).sort()).toEqual(['member-0','member-1','member-2','member-3']);expect(new Set(response.body.map((p:any)=>p.department))).toEqual(new Set(['PR-FR','PM']));expect(db.writes).toEqual([]);});
test('actual Mission route reads canonical and legacy combined scope only',async()=>{const{api,db}=fixture();const response=await api('get','/tasks');expect(response.status).toBe(200);expect(response.body.map((t:any)=>t.id).sort()).toEqual(['mission-0','mission-1','mission-2','mission-3']);expect(db.writes).toEqual([]);});
test('Hours route cannot be broadened by a forged department query',async()=>{const{api,db}=fixture();const response=await api('get','/hours?department=IT&role=super_admin');expect(response.status).toBe(200);expect(response.body.map((t:any)=>t.id).sort()).toEqual(['log-0','log-1','log-2','log-3']);expect(db.writes).toEqual([]);});
test.each(depts.map((department,i)=>[department,i,['PR','FR','PR-FR','PM'].includes(department)?200:403] as const))('private history follows approved %s scope',async(_department,index,expected)=>{const{api,db}=fixture();expect((await api('get','/users/member-'+index+'/history')).status).toBe(expected);expect(db.writes).toEqual([]);});
test.each(['Completed','Rejected'])('Director cannot review %s even in PR-FR or as creator',async status=>{const{api,db}=fixture('Submitted');db.tables.tasks[2].assigned_by='caller';expect((await api('put','/tasks/mission-2',{status})).status).toBe(403);expect(db.writes).toEqual([]);});
test.each([
 ['post','/tasks',{title:'Forged mission',description:'Synthetic forbidden mission',department:'PR-FR',role:'Head'}],
 ['post','/users',{name:'Synthetic forbidden recruit',email:'forged@enactus.com',password:'fixture-only-password',role:'Member',department:'PR-FR'}],
 ['post','/users/member-2/warning',{reason:'Forged warning'}],
 ['delete','/users/member-2',undefined],
 ['put','/hours/log-2',{status:'Approved'}],
 ['delete','/hours/log-2',undefined],
 ['post','/hours/recalculate/sync',{userId:'member-2'}],
] as const)('ordinary stored Director cannot perform %s %s',async(method,url,body)=>{const{api,db}=fixture();expect((await api(method,url,body)).status).toBe(403);expect(db.writes).toEqual([]);expect(db.auth.admin.createUser).not.toHaveBeenCalled();expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();});
test.each(['mission-2','mission-4'])('noncreator edit/delete stays denied for %s',async id=>{for(const method of ['put','delete'] as const){const{api,db}=fixture();expect((await api(method,'/tasks/'+id+(method==='put'?'/edit':''),method==='put'?{title:'Changed title'}:undefined)).status).toBe(403);expect(db.writes).toEqual([]);}});
// The owner explicitly preserved existing Director Reopen in GAP-29. Read scope
// does not imply a new restriction on this separately approved legacy action.
test.each(['mission-2','mission-3','mission-4'])('owner-preserved Reopen remains for %s; no Approve/Reject entitlement follows',async id=>{const{api,db}=fixture('Completed');expect((await api('put','/tasks/'+id,{status:'Pending'})).status).toBe(200);expect(db.tables.tasks.find(t=>t.id===id)?.status).toBe('Pending');expect((await api('put','/tasks/'+id,{status:'Completed'})).status).toBe(403);});
