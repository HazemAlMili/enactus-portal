jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { createUser } from '../controllers/userController';
import { recruit } from '../lib/recruitment';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const body = { name: 'New Fixture', email: 'new-fixture@enactus.com', password: 'fixture-only-password', role: 'Member', department: 'IT', position: 'Member' };
const template = (id: string, is_test: boolean, overrides: any = {}) => ({ id, title: id, description: 'Fixture mission description', department: 'IT', team: null, assigned_by: 'creator', is_test, task_hours: 1.30, score_value: 5, resources_link: ['https://example.com/resource'], deadline: '2026-11-01T12:00:00Z', target_position: 'Both', ...overrides });
beforeEach(() => jest.clearAllMocks());

const itCoord = (extra: Record<string, unknown> = {}) => profile('caller', { role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', ...extra });

describe('Recruitment template partition', () => {
  test.each([true, false])('only copies caller partition is_test=%s', async is_test => {
    const db=mockSupabase({ profiles:[], tasks:[template('real',false),template('demo',true)] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result=await invoke(createUser,itCoord({is_test}),body);
    expect(result.statusCode).toBe(201);
    expect(result.body).toEqual({id:'new-user',name:body.name,email:body.email,role:'Member'});
    const copies=db.tables.tasks.filter(t=>t.assigned_to==='new-user');
    expect(copies.map(t=>t.title)).toEqual([is_test?'demo':'real']);
    expect(copies[0].is_test).toBe(is_test);
  });
  test('a test recruiter cannot read or copy real templates when no demo templates exist',async()=>{
    const db=mockSupabase({profiles:[],tasks:[template('real',false)]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    expect((await invoke(createUser,itCoord({is_test:true}),body)).statusCode).toBe(201);
    expect(db.tables.tasks.filter(t=>t.assigned_to==='new-user')).toEqual([]);
  });
});

describe('Recruitment mission fidelity',()=>{
  test('carries reward and target position into the assigned mission',async()=>{
    const db=mockSupabase({profiles:[],tasks:[template('mission',false)]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    await invoke(createUser,itCoord(),body);
    expect(db.tables.tasks.find(t=>t.assigned_to==='new-user')).toMatchObject({task_hours:1.30,target_position:'Both',resources_link:['https://example.com/resource'],score_value:5,status:'Pending'});
  });
  test('preserves fresh recruit availability instead of inheriting an expired template deadline',async()=>{
    const db=mockSupabase({profiles:[],tasks:[template('old-template',false,{deadline:'2000-01-01T00:00:00Z'})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    await invoke(createUser,itCoord(),body);
    const copy=db.tables.tasks.find(t=>t.assigned_to==='new-user');expect(copy).toMatchObject({status:'Pending'});expect(copy?.deadline).toBeUndefined();
  });
  test('honors assigned team and target position without losing department-wide tasks',async()=>{
    const db=mockSupabase({profiles:[],tasks:[template('all',false),template('frontend',false,{team:'Frontend'}),template('leader-only',false,{target_position:'Team Leader'})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    await invoke(createUser,itCoord(),body);
    expect(db.tables.tasks.filter(t=>t.assigned_to==='new-user').map(t=>t.title)).toEqual(['all']);
  });
  test('Saga mission matching retains Team Leader and team eligibility independently of recruiter authorization',async()=>{
    const db=mockSupabase({profiles:[],tasks:[template('frontend',false,{team:'Frontend',target_position:'Team Leader'})]});(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    await recruit(db as any,profile('caller'),{...body,team:'Frontend',position:'Team Leader',responsibleDepartments:['IT']});
    expect(db.tables.tasks.filter(t=>t.assigned_to==='new-user')).toHaveLength(1);
  });
  test.each(['select','insert'] as const)('does not report successful recruitment when template %s fails',async action=>{
    const db=mockSupabase({profiles:[],tasks:[template('mission',false)]});db.failNext('tasks',action);(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    expect((await invoke(createUser,itCoord(),body)).statusCode).toBe(500);
  });
});
