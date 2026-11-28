// Ticket 2: actual routers + protect + validation + controllers; all persistence/Auth mocked.
jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import authRoutes from '../routes/authRoutes';
import taskRoutes from '../routes/taskRoutes';
import hourRoutes from '../routes/hourRoutes';
import userRoutes from '../routes/userRoutes';
import { mockSupabase, profile } from './helpers/mockSupabase';

function fixture(isTest = false) {
  const db = mockSupabase({
    profiles: [
      profile('head', {role:'Head', department:'IT', is_test:isTest}),
      profile('member', {role:'Member', department:'IT', position:'Member', is_test:isTest, hours_approved:0, points:0, tasks_completed:0, is_highboard:false}),
      profile('peer', {role:'Member', department:'IT', position:'Member', is_test:isTest, hours_approved:0, points:0, tasks_completed:0, is_highboard:false}),
      profile('hr', {role:'HR', department:'HR', position:'Member', title:'HR Coordinator - IT', is_test:isTest}),
      profile('other-dept', {role:'Member', department:'PR', is_test:isTest}),
      profile('other-partition', {role:'Member', department:'IT', is_test:!isTest}),
    ], tasks:[], hour_logs:[],
  });
  db.auth.getUser.mockImplementation(async (...args: any[]) => {
    const id = args[0];
    return db.tables.profiles.some(p => p.id === id)
      ? {data:{user:{id}},error:null}
      : {data:{user:null as any},error:{message:'Invalid fixture identity'} as any};
  });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const app = express(); app.use(express.json());
  app.use('/api/auth',authRoutes); app.use('/api/tasks',taskRoutes);
  app.use('/api/hours',hourRoutes); app.use('/api/users',userRoutes);
  const as = (id: string) => ({get:(url:string)=>request(app).get(url).auth(id,{type:'bearer'}), post:(url:string,body:any)=>request(app).post(url).auth(id,{type:'bearer'}).send(body), put:(url:string,body:any)=>request(app).put(url).auth(id,{type:'bearer'}).send(body), delete:(url:string)=>request(app).delete(url).auth(id,{type:'bearer'})});
  return {db, app, as};
}
const newMission = {title:'Release fixture mission',description:'A legitimate complete mission description',taskHours:1.30,resourcesLink:['https://example.com/one','https://example.com/two'],deadline:'2027-01-01T12:00:00Z'};
beforeEach(() => jest.clearAllMocks());

describe.each([false,true])('Legitimate Mission lifecycle, is_test=%s', isTest => {
  test('assignment → submit → recall → review/reject → reward edit → group deletion', async () => {
    const {db,as} = fixture(isTest);
    const created = await as('head').post('/api/tasks',newMission);
    expect(created.status).toBe(201); expect(created.body).toHaveLength(2);
    expect(created.body.every((t:any)=>t.is_test===isTest)).toBe(true);
    const target = created.body.find((t:any)=>t.assigned_to==='member');
    // The DB default is represented explicitly; the mock does not emulate SQL defaults/triggers.
    db.tables.tasks.forEach(t=>{t.status='Pending';});
    const ownList = await as('member').get('/api/tasks');
    expect(ownList.status).toBe(200); expect(ownList.body).toHaveLength(1);
    expect(ownList.body[0]).toMatchObject({id:target.id,resourcesLink:newMission.resourcesLink,taskHours:1.30});
    expect(ownList.body[0]).not.toHaveProperty('resources_link');
    expect((await as('member').put(`/api/tasks/${target.id}`,{status:'Submitted',submissionLink:['https://example.com/submission']})).body.status).toBe('Submitted');
    const recall = await as('member').put(`/api/tasks/${target.id}`,{status:'Pending'});
    expect(recall.status).toBe(200); expect(recall.body.submission_link).toEqual([]);
    await as('member').put(`/api/tasks/${target.id}`,{status:'Submitted',submissionLink:['https://example.com/submission']});
    expect((await as('head').put(`/api/tasks/${target.id}`,{status:'Rejected'})).status).toBe(200);
    await as('member').put(`/api/tasks/${target.id}`,{status:'Submitted',submissionLink:['https://example.com/revised']});
    expect((await as('head').put(`/api/tasks/${target.id}`,{status:'Completed'})).status).toBe(200);
    await as('head').put(`/api/tasks/${target.id}`,{status:'Completed'});
    const member = db.tables.profiles.find(p=>p.id==='member')!;
    expect(member).toMatchObject({hours_approved:90,points:15,tasks_completed:1});
    expect(db.tables.hour_logs).toHaveLength(1);
    const edit = await as('head').put(`/api/tasks/${target.id}/edit`,{title:'Reviewed mission',taskHours:2,applyToAll:false});
    expect(edit.status).toBe(200); expect(member.hours_approved).toBe(120);
    expect(db.tables.hour_logs[0].amount).toBe(120);
    expect(db.tables.tasks.find(t=>t.assigned_to==='peer')!.task_hours).toBe(1.30);
    expect((await as('head').delete(`/api/tasks/${target.id}`)).body).toEqual({message:'Task deleted successfully'});
    expect(db.tables.tasks).toHaveLength(0); expect(db.tables.hour_logs).toHaveLength(0);
    expect(member.hours_approved).toBe(0); expect(member.tasks_completed).toBe(0);
    // Existing delete/points semantics are deliberately not redefined by this ticket.
  });
});

describe.each([false,true])('Legitimate hour/warning/recruit workflows, is_test=%s', isTest => {
  test('hour submission → approval → repeat → pending → approval → delete, with minute units', async () => {
    const {db,as} = fixture(isTest), member = db.tables.profiles.find(p=>p.id==='member')!;
    const log = await as('member').post('/api/hours',{amount:75,description:'Release fixture hours'});
    expect(log.status).toBe(201); expect(log.body).toMatchObject({status:'Pending',amount:75,user_id:'member',is_test:isTest});
    expect((await as('head').put(`/api/hours/${log.body.id}`,{status:'Approved'})).status).toBe(200);
    await as('head').put(`/api/hours/${log.body.id}`,{status:'Approved'});
    expect(member).toMatchObject({hours_approved:75,points:13});
    await as('head').put(`/api/hours/${log.body.id}`,{status:'Pending'});
    expect(member).toMatchObject({hours_approved:0,points:0});
    await as('head').put(`/api/hours/${log.body.id}`,{status:'Approved'});
    const history = await as('member').get('/api/hours');
    expect(history.status).toBe(200); expect(history.body[0]).toMatchObject({userId:'member',amount:75,status:'Approved'});
    expect((await as('head').delete(`/api/hours/${log.body.id}`)).body).toEqual({message:'Hour log deleted successfully'});
    expect(member.hours_approved).toBe(0); expect(db.tables.hour_logs).toHaveLength(0);
  });
  test('same-partition HR warning issue/removal stays compatible', async () => {
    const {db,as} = fixture(isTest);
    const issue = await as('hr').post('/api/users/member/warning',{reason:'Release fixture warning'});
    expect(issue.status).toBe(200); expect(db.tables.profiles.find(p=>p.id==='member')!.warnings).toHaveLength(1);
    const remove = await as('hr').delete('/api/users/member/warning/0');
    expect(remove.status).toBe(200); expect(db.tables.profiles.find(p=>p.id==='member')!.warnings).toEqual([]);
  });
  test('HR recruitment returns established identity fields and eligible reward templates', async () => {
    const {db,as} = fixture(isTest);
    db.tables.tasks.push({id:'template',title:'Recruit mission',description:'Existing assignment fixture',department:'IT',assigned_by:'head',target_position:'Member',team:null,is_test:isTest,task_hours:1.30,resources_link:['https://example.com/resource']});
    const result = await as('hr').post('/api/users',{name:'Recruited Fixture',email:'recruit-fixture@enactus.com',password:'fixture-password',role:'Member',department:'IT',position:'Member'});
    expect(result.status).toBe(201); expect(Object.keys(result.body).sort()).toEqual(['email','id','name','role']);
    expect(db.tables.profiles.find(p=>p.id==='new-user')!.is_test).toBe(isTest);
    expect(db.tables.tasks.find(t=>t.assigned_to==='new-user')).toMatchObject({status:'Pending',task_hours:1.30,target_position:'Member',is_test:isTest});
    expect(db.auth.admin.createUser).toHaveBeenCalledTimes(1);
  });
});

describe('HTTP boundaries and view contracts', () => {
  test('fresh profile and password contracts pass actual Auth routes', async () => {
    const {as} = fixture();
    const me = await as('member').get('/api/auth/me');
    expect(me.status).toBe(200); expect(me.body).toMatchObject({id:'member',role:'Member',isTest:false,hoursApproved:0});
    expect(me.body).not.toHaveProperty('hours_approved');
    // P3 explicitly requires reauthentication; a bare existing token is insufficient.
    expect((await as('member').post('/api/auth/change-password',{newPassword:'fixture-password'})).status).toBe(400);
  });
  test('Head squad/department inputs preserve scope and profile mapping', async () => {
    const {as} = fixture();
    const users = await as('head').get('/api/users');
    expect(users.status).toBe(200); expect(users.body.map((u:any)=>u.id).sort()).toEqual(['head','member','peer']);
    expect(users.body.every((u:any)=>u.department==='IT' && u.isTest===false)).toBe(true);
    const missions = await as('head').get('/api/tasks?view=responsible');
    expect(missions.status).toBe(200); expect(missions.body).toEqual([]);
  });
  test('missing/invalid Auth and ordinary Member management denials remain intact', async () => {
    const {app,as,db} = fixture();
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await as('invalid').get('/api/auth/me')).status).toBe(401);
    expect((await as('member').post('/api/tasks',newMission)).status).toBe(403);
    expect((await as('member').post('/api/users',{})).status).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each([false,true])('cross-partition HTTP mutations are denied, caller is_test=%s', async isTest => {
    const {as,db} = fixture(isTest);
    db.tables.tasks.push({id:'foreign',is_test:!isTest,assigned_to:'other-partition',assigned_by:'head',status:'Pending'});
    db.tables.hour_logs.push({id:'foreign-log',is_test:!isTest,user_id:'other-partition',status:'Pending',amount:60});
    expect((await as('head').put('/api/tasks/foreign',{status:'Completed'})).status).toBe(403);
    expect((await as('head').delete('/api/hours/foreign-log')).status).toBe(403);
    expect((await as('hr').post('/api/users/other-partition/warning',{reason:'Fixture'})).status).toBe(403);
    expect(db.writes).toEqual([]);
  });
});
