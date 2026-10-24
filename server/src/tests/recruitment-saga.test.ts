import { recruit, RecruitmentFailure } from '../lib/recruitment';
import { mockSupabase, profile } from './helpers/mockSupabase';
const key='7ed7bd75-97d4-49e4-af69-72e90347ad83';
const body={name:'Saga Fixture',email:'saga-fixture@enactus.com',password:'fixture-only-password',role:'Member',department:'IT',position:'Member'};
const setup=()=>mockSupabase({profiles:[],tasks:[{id:'source',title:'Existing Mission',description:'Existing assignment',department:'IT',is_test:false,assigned_by:'head',task_hours:1.30,target_position:'Both'}]});
test('failed copies retain a banned identity and retry completes exactly once',async()=>{
 const db=setup();db.failNext('tasks','insert');
 await expect(recruit(db as any,profile(),body,key)).rejects.toBeInstanceOf(RecruitmentFailure);
 expect(db.tables.profiles.find(p=>p.id==='new-user')!.department).toBeNull();
 expect(db.authUsers.get('new-user')!.banned_until).not.toBeNull();
 expect(db.tables.tasks.filter(t=>t.assigned_to==='new-user')).toEqual([]);
 await recruit(db as any,profile(),body,key);await recruit(db as any,profile(),body,key);
 expect(db.auth.admin.createUser).toHaveBeenCalledTimes(1);
 expect(db.tables.tasks.filter(t=>t.assigned_to==='new-user')).toHaveLength(1);
 expect(db.authUsers.get('new-user')!.banned_until).toBeNull();
 expect(db.tables.recruitment_operations[0].state).toBe('completed');
});
test('template read failure occurs before any Auth creation',async()=>{
 const db=setup();db.failNext('tasks','select');
 await expect(recruit(db as any,profile(),body,key)).rejects.toBeInstanceOf(RecruitmentFailure);
 expect(db.auth.admin.createUser).not.toHaveBeenCalled();expect(db.tables.profiles).toEqual([]);
});
test('operation cannot be reused for a changed profile intent',async()=>{
 const db=setup();await recruit(db as any,profile(),body,key);
 await expect(recruit(db as any,profile(),{...body,role:'Head'},key)).rejects.toBeInstanceOf(RecruitmentFailure);
 expect(db.tables.profiles[0].role).toBe('Member');expect(db.auth.admin.createUser).toHaveBeenCalledTimes(1);
});
test('preexisting legitimate profile is never adopted or deleted',async()=>{
 const db=setup();db.tables.profiles.push(profile('legitimate',{email:body.email}));
 await expect(recruit(db as any,profile(),body,key)).rejects.toMatchObject({status:400});
 expect(db.auth.admin.createUser).not.toHaveBeenCalled();expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
 expect(db.tables.profiles[0].id).toBe('legitimate');
});
test('ambiguous Auth create response reconciles predetermined UUID without recreating',async()=>{
 const db=setup(),create=db.auth.admin.createUser.getMockImplementation()!;
 db.auth.admin.createUser.mockImplementationOnce(async attrs=>{await create(attrs);throw Error('Lost response');});
 const result=await recruit(db as any,profile(),body,key);
 expect(result.id).toBe('new-user');expect(db.auth.admin.createUser).toHaveBeenCalledTimes(1);
});
test('activation failure retains finalized data for retry without duplicate copies',async()=>{
 const db=setup();db.auth.admin.updateUserById.mockRejectedValueOnce(Error('Auth unavailable'));
 await expect(recruit(db as any,profile(),body,key)).rejects.toBeInstanceOf(RecruitmentFailure);
 expect(db.tables.recruitment_operations[0].state).toBe('finalized');
 expect(db.authUsers.get('new-user')!.banned_until).not.toBeNull();
 await recruit(db as any,profile(),body,key);
 expect(db.tables.tasks.filter(t=>t.assigned_to==='new-user')).toHaveLength(1);
 expect(db.authUsers.get('new-user')!.banned_until).toBeNull();
});
