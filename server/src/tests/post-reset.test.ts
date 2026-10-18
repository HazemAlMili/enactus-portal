// Synthetic six-account state only. Actual routers/controllers; no SDK or production I/O.
jest.mock('../lib/supabaseAdmin',()=>({__esModule:true,default:jest.fn()}));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import authRoutes from '../routes/authRoutes';
import userRoutes from '../routes/userRoutes';
import taskRoutes from '../routes/taskRoutes';
import hourRoutes from '../routes/hourRoutes';
import {mockSupabase,profile} from './helpers/mockSupabase';

function fixture(){
  const roles=['super_admin','Vice Head','Vice Head','General President','Vice President','Vice President'];
  const profiles=roles.map((role,i)=>profile('lead-'+i,{role,department:i<3?'IT':null,position:'Member',email:`synthetic-${i}@enactus.com`,title:i===0?'System Root':'Synthetic leadership',is_highboard:i!==0,is_test:false,hours_approved:0,points:0,tasks_completed:0}));
  const db=mockSupabase({profiles,tasks:[],hour_logs:[]});
  db.auth.getUser.mockImplementation(async (...args:any[])=>({data:{user:{id:args[0]}},error:null}));
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const app=express();app.use(express.json());
  app.use('/api/auth',authRoutes);app.use('/api/users',userRoutes);app.use('/api/tasks',taskRoutes);app.use('/api/hours',hourRoutes);
  return {app,db,profiles};
}
beforeEach(()=>jest.clearAllMocks());

describe('Post-reset six leadership accounts, synthetic state',()=>{
  test.each([0,1,2,3,4,5])('lead-%s profile and empty-state contracts',async i=>{
    const {app,db,profiles}=fixture(),get=(url:string)=>request(app).get(url).auth('lead-'+i,{type:'bearer'});
    const me=await get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({role:profiles[i].role,department:profiles[i].department,position:'Member',isTest:false,isHighboard:i!==0,hoursApproved:0,tasksCompleted:0,warnings:[]});
    for(const url of ['/api/tasks','/api/hours']){const r=await get(url);expect(r.status).toBe(200);expect(r.body).toEqual([]);}
    const leaderboard=await get('/api/users/leaderboard');expect(leaderboard.status).toBe(200);expect(leaderboard.body).toEqual({topUsers:[],currentUserRank:null});
    const roster=await get('/api/users');expect(roster.status).toBe(200);
    expect(roster.body).toHaveLength(i===1||i===2?2:5);
    expect(db.writes).toEqual([]);
  });
  test.each([1,2,3,4,5])('lead-%s retains existing HR-only recruitment denial',async i=>{
    const {app,db}=fixture();
    const r=await request(app).post('/api/users').auth('lead-'+i,{type:'bearer'}).send({name:'Synthetic recruit',email:'synthetic-recruit@enactus.com',password:'fixture-only-secret',role:'Member',department:'IT',position:'Member'});
    expect(r.status).toBe(403);expect(db.auth.admin.createUser).not.toHaveBeenCalled();expect(db.writes).toEqual([]);
  });
  test.each([
    {role:'General President',department:undefined},
    {role:'Head',department:'HR'},
    {role:'Member',department:'IT'},
  ])('IT super_admin can use established onboarding for $role / $department',async target=>{
    const {app,db}=fixture();
    const r=await request(app).post('/api/users').auth('lead-0',{type:'bearer'}).send({name:'Synthetic recruit',email:'synthetic-recruit@enactus.com',password:'fixture-only-secret',position:'Member',...target});
    expect(r.status).toBe(201);expect(r.body.role).toBe(target.role);
    expect(db.tables.profiles.find(p=>p.id==='new-user')).toMatchObject({role:target.role,department:target.department||null,is_test:false});
    expect(db.tables.tasks).toEqual([]);
  });
  test.each(['Operation Director','Creative Director','Member'])('%s retains representative action denials',async role=>{
    const {app,db}=fixture();
    db.tables.profiles.push(profile('restricted',{role,department:'IT',position:'Member',hours_approved:0,points:0,tasks_completed:0}));
    db.tables.hour_logs.push({id:'restricted-log',user_id:'lead-1',status:'Pending',amount:60,is_test:false});
    const tasks=await request(app).post('/api/tasks').auth('restricted',{type:'bearer'}).send({title:'Synthetic mission',description:'Synthetic mission description',taskHours:1});
    expect(tasks.status).toBe(403);
    const approval=await request(app).put('/api/hours/restricted-log').auth('restricted',{type:'bearer'}).send({status:'Approved'});
    expect(approval.status).toBe(403);expect(db.writes).toEqual([]);
  });
});
