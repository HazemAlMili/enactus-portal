jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
jest.mock('../lib/requestLimits',()=>({markAuthenticatedForRateLimit:jest.fn(),authenticatedRequestLimiter:(_req:any,_res:any,next:any)=>next()}));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import {canonicalDepartment,departmentReadScope,resolveHRDepartment} from '../lib/departments';
import {isInOrganizationalScope} from '../lib/organizationalScope';
import {getUsers,createUser} from '../controllers/userController';
import {createTask,getTasks,updateTask} from '../controllers/taskController';
import {recruit} from '../lib/recruitment';
import userRoutes from '../routes/userRoutes';
import {invoke,mockSupabase,profile} from './helpers/mockSupabase';
const coordinator=profile('caller',{role:'Member',department:'HR',title:'HR Coordinator - PR',position:'Member'});
const body={name:'Synthetic Combined Recruit',email:'combined-fixture@enactus.com',password:'fixture-only-password',role:'Member',department:'PR-FR',position:'Member'};
const operation='00000000-0000-4000-8000-000000000555';
function setup(actor=coordinator){
 const profiles=[actor,...['PR','FR','PR-FR','IT','PM'].map((department,i)=>profile('member-'+i,{role:'Member',department,hours_approved:0,points:0,tasks_completed:0}))];
 const db=mockSupabase({profiles,tasks:[],hour_logs:[]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);return db;
}
beforeEach(()=>jest.clearAllMocks());
test.each([['pr','PR-FR'],['fr','PR-FR'],['pr-fr','PR-FR'],['PRFR','PR-FR'],['it','IT'],['multimedia','Multi-Media'],['logistics','Logistics'],['general','GENERAL'],['unknown','UNKNOWN']])('HR legacy email token %s resolves to %s without unknown/global fallback', (token,expected)=>{expect(resolveHRDepartment(token)).toBe(expected);});
test('PR/FR aliases resolve only to the approved combined department',()=>{expect(canonicalDepartment('PR')).toBe('PR-FR');expect(canonicalDepartment('FR')).toBe('PR-FR');expect(departmentReadScope(['PR','FR','PR-FR','PM'])).toEqual(['PR-FR','PR','FR','PM']);expect(departmentReadScope(['IT'])).toEqual(['IT']);});
test.each(['Head','Vice Head'])('combined %s retains own scope without foreign departments',role=>{
 const actor={id:'caller',role,department:'PR-FR',is_test:false};
 for(const department of ['PR','FR','PR-FR'])expect(isInOrganizationalScope(actor,{id:'target',department,is_test:false})).toBe(true);
 for(const department of ['IT','PM','HR','Logistics'])expect(isInOrganizationalScope(actor,{id:'target',department,is_test:false})).toBe(false);
});
test.each(['HR Coordinator - PR','HR Coordinator - FR','HR Coordinator - PR-FR'])('Coordinator title %s reads the combined roster, excludes foreign/test data',async title=>{
 const actor={...coordinator,title},db=setup(actor);db.tables.profiles.push(profile('test-member',{role:'Member',department:'PR-FR',is_test:true}));
 const response=await invoke(getUsers,actor);expect(response.body.map((p:any)=>p.id).sort()).toEqual(['caller','member-0','member-1','member-2'].sort());expect(response.body.filter((p:any)=>p.id!=='caller').every((p:any)=>p.department==='PR-FR')).toBe(true);
});
test.each(['hr-pr@example.invalid','hr-fr@example.invalid','hr-pr-fr@example.invalid'])('HR email %s reads only the combined department',async email=>{
 const actor=profile('caller',{role:'HR',department:'HR',position:'Member',email});setup(actor);const response=await invoke(getUsers,actor);expect(response.body.map((p:any)=>p.id).sort()).toEqual(['member-0','member-1','member-2']);
});
test('combined Head assigns canonical Missions to all predecessor members only',async()=>{
 const actor=profile('caller',{role:'Head',department:'PR-FR'}),db=setup(actor);
 const response=await invoke(createTask,actor,{title:'Combined mission',description:'Combined department fixture',taskHours:1});expect(response.statusCode).toBe(201);
 expect(db.tables.tasks.map(t=>t.assigned_to).sort()).toEqual(['member-0','member-1','member-2']);expect(db.tables.tasks.every(t=>t.department==='PR-FR')).toBe(true);
});
test('legacy Mission departments are readable/reviewable by combined Head; Coordinator cannot review',async()=>{
 const head=profile('caller',{role:'Head',department:'PR-FR'}),db=setup(head);
 db.tables.tasks.push({id:'legacy-mission',title:'Legacy',description:'Legacy fixture',department:'FR',assigned_to:'member-1',assigned_by:'caller',status:'Submitted',is_test:false,task_hours:0});
 expect((await invoke(getTasks,head)).body[0].department).toBe('PR-FR');expect((await invoke(updateTask,coordinator,{status:'Completed'},{id:'legacy-mission'})).statusCode).toBe(403);
 expect((await invoke(updateTask,head,{status:'Completed'},{id:'legacy-mission'})).statusCode).toBe(200);
});
test('legacy Coordinator can create canonical recruit but no new retired department/team is accepted',async()=>{
 setup();expect((await invoke(createUser,coordinator,body)).statusCode).toBe(201);
 for(const extra of [{department:'PR'},{department:'FR'},{team:'UI/UX'}]){const db=setup();expect((await invoke(createUser,coordinator,{...body,...extra})).statusCode).toBe(400);expect(db.writes).toEqual([]);expect(db.auth.admin.createUser).not.toHaveBeenCalled();}
});
test('completed legacy request replays with unchanged digest/UUID/history and no duplicate writes',async()=>{
 const db=setup(),legacy={...body,department:'PR'};const created=await recruit(db as any,coordinator,legacy,operation);
 db.tables.profiles.find(p=>p.id===created.id)!.department='PR-FR';
 const history=structuredClone(db.tables.recruitment_operations),writeCount=db.writes.length,authCreates=db.auth.admin.createUser.mock.calls.length;
 const app=express();app.use(express.json());app.use('/api/users',userRoutes);
 const response=await request(app).post('/api/users').auth('fixture-token',{type:'bearer'}).set('X-Recruitment-Operation',operation).send(legacy);
 expect(response.status).toBe(201);expect(response.body.id).toBe(created.id);expect(db.tables.recruitment_operations).toEqual(history);expect(db.writes).toHaveLength(writeCount);expect(db.auth.admin.createUser).toHaveBeenCalledTimes(authCreates);
 const tampered=await request(app).post('/api/users').auth('fixture-token',{type:'bearer'}).set('X-Recruitment-Operation',operation).send({...legacy,name:'Changed identity payload'});
 expect(tampered.status).toBe(500);expect(db.writes).toHaveLength(writeCount);expect(db.tables.recruitment_operations).toEqual(history);
});
