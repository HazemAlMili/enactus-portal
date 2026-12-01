jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { createTask, getTasks, updateTask, editTask, deleteTask } from '../controllers/taskController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const mission = (extra: any = {}) => ({ id: 'mission', title: 'Mission', description: 'Policy fixture', assigned_to: 'member', assigned_by: 'creator', department: 'IT', status: 'Submitted', task_hours: 1.30, is_test: false, ...extra });
const coordinator = { role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', responsible_departments: ['IT'] };
const teamLeader = { role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] };
const executiveReadonlyProfiles = [{ role: 'General President', department: 'PM' }, { role: 'Vice President', department: 'PM' }];
const hrSupervisorProfiles = [coordinator, teamLeader];
const createBody = { title: 'Mission', description: 'A complete policy fixture description' };
function setup(tasks = [mission()]) {
  const db = mockSupabase({ tasks, profiles: [profile('member', { role: 'Member', department: 'IT', hours_approved: 0, tasks_completed: 0, points: 0 })], hour_logs: [] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}
beforeEach(() => jest.clearAllMocks());

describe.each(executiveReadonlyProfiles)('Owner-approved view-only Missions (Executive): $role', actor => {
  test('cannot create even if the controller is reached through a middleware exception', async () => {
    const db = setup();
    expect((await invoke(createTask, profile('caller', actor), createBody)).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each(['Completed', 'Rejected', 'Pending', 'Submitted'])('cannot set %s even as assignee/creator', async status => {
    const db = setup([mission({ assigned_to: 'caller', assigned_by: 'caller', department: 'HR' })]);
    expect((await invoke(updateTask, profile('caller', actor), { status }, { id: 'mission' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each([['edit', editTask], ['delete', deleteTask]] as const)('cannot %s even as creator', async (_name, handler) => {
    const db = setup([mission({ assigned_by: 'caller' })]);
    expect((await invoke(handler, profile('caller', actor), { title: 'Changed' }, { id: 'mission' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
});

describe.each(hrSupervisorProfiles)('Revision 03 HR supervisor Missions ($position / $title): personal HR Member rights, read-only Department Missions', actor => {
  test('cannot create even if the controller is reached through a middleware exception', async () => {
    const db = setup();
    expect((await invoke(createTask, profile('caller', actor), createBody)).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each(['Completed', 'Rejected', 'Pending', 'Submitted'])('cannot mutate non-HR departmental mission (%s) even if assigned/created', async status => {
    const db = setup([mission({ department: 'IT', status: 'Pending', assigned_to: 'caller', assigned_by: 'caller' })]);
    expect((await invoke(updateTask, profile('caller', actor), { status }, { id: 'mission' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each([['edit', editTask], ['delete', deleteTask]] as const)('cannot %s supervised Department or own HR missions even as creator', async (_name, handler) => {
    for (const department of ['IT', 'HR']) {
      const db = setup([mission({ department, assigned_by: 'caller' })]);
      expect((await invoke(handler, profile('caller', actor), { title: 'Changed' }, { id: 'mission' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    }
  });
  test.each(['Pending', 'Rejected'])('can submit (%s) and recall own legitimate HR personal mission, but never approve/reject/reopen', async status => {
    const db = setup([mission({ department: 'HR', status, assigned_to: 'caller' })]);
    const caller = profile('caller', actor);
    expect((await invoke(updateTask, caller, { status: 'Submitted', submissionLink: ['https://example.com/hr-work'] }, { id: 'mission' })).statusCode).toBe(200);
    expect((await invoke(updateTask, caller, { status: 'Pending' }, { id: 'mission' })).statusCode).toBe(200);
    expect(db.tables.tasks[0]).toMatchObject({ status: 'Pending', submission_link: [] });

    for (const adminStatus of ['Completed', 'Rejected', 'Pending']) {
      const db2 = setup([mission({ department: 'HR', status: 'Completed', assigned_to: 'caller' })]);
      expect((await invoke(updateTask, caller, { status: adminStatus }, { id: 'mission' })).statusCode).toBe(403);
      expect((await invoke(updateTask, caller, { status: 'Submitted', submissionLink: ['https://example.com/revert'] }, { id: 'mission' })).statusCode).toBe(403);
      expect(db2.writes).toEqual([]);
    }
  });
});

describe('Member execution, not administrative review', () => {
  test.each([
    { role: 'Member', department: 'IT' },
    { role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] },
  ])('position alone grants no review exception: %j', async actor => {
    for (const status of ['Completed', 'Rejected', 'Pending']) {
      const db = setup([mission({ status: 'Completed', assigned_to: 'caller' })]);
      expect((await invoke(updateTask, profile('caller', actor), { status }, { id: 'mission' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    }
  });
  test.each(['Pending', 'Rejected'])('assignee can submit %s and withdraw personally', async status => {
    const db = setup([mission({ status, assigned_to: 'caller' })]);
    const actor = profile('caller', { role: 'Member', department: 'IT' });
    expect((await invoke(updateTask, actor, { status: 'Submitted', submissionLink: ['https://example.com/work'] }, { id: 'mission' })).statusCode).toBe(200);
    expect((await invoke(updateTask, actor, { status: 'Pending' }, { id: 'mission' })).statusCode).toBe(200);
    expect(db.tables.tasks[0]).toMatchObject({ status: 'Pending', submission_link: [] });
  });
});

describe.each(['Head', 'Vice Head'])('%s department authority', role => {
  test('can issue to own department', async () => {
    setup();
    expect((await invoke(createTask, profile('caller', { role, department: 'IT' }), createBody)).statusCode).toBe(201);
  });
  test.each(['Completed', 'Rejected'])('can review %s in own department without new self-review rule', async status => {
    const db = setup([mission({ assigned_to: 'caller' })]);
    db.tables.profiles.push(profile('caller', { role, department: 'IT' }));
    expect((await invoke(updateTask, profile('caller', { role, department: 'IT' }), { status }, { id: 'mission' })).statusCode).toBe(200);
  });
  test('cannot review unrelated department even as creator', async () => {
    const db = setup([mission({ assigned_by: 'caller' })]);
    expect((await invoke(updateTask, profile('caller', { role, department: 'PR' }), { status: 'Completed' }, { id: 'mission' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each([['edit', editTask], ['delete', deleteTask]] as const)('%s validates every sibling scope before writes', async (_name, handler) => {
    const db = setup([mission({ task_group_id: 'group', assigned_by: 'caller' }), mission({ id: 'other', department: 'PR', task_group_id: 'group', assigned_by: 'caller' })]);
    expect((await invoke(handler, profile('caller', { role, department: 'IT' }), { title: 'Changed' }, { id: 'mission' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test('explicit responsibility supports existing review/read path', async () => {
    setup();
    const actor = profile('caller', { role, department: 'PR', responsible_departments: ['IT'] });
    expect((await invoke(updateTask, actor, { status: 'Completed' }, { id: 'mission' })).statusCode).toBe(200);
    const list = await invoke(getTasks, actor);
    expect(list.body.map((t: any) => t.id)).toEqual(['mission']);
  });
});

test('HR Head observes globally but reviews only HR despite an additional responsibility value', async () => {
  const db = setup();
  const actor = profile('caller', { role: 'Head', department: 'HR', responsible_departments: ['IT'] });
  expect((await invoke(updateTask, actor, { status: 'Completed' }, { id: 'mission' })).statusCode).toBe(403);
  expect((await invoke(getTasks, actor)).body.map((task: any) => task.id)).toEqual(['mission']);
  expect(db.writes).toEqual([]);
});
test('HR Head can review HR Missions', async () => {
  setup([mission({ department: 'HR' })]);
  expect((await invoke(updateTask, profile('caller', { role: 'Head', department: 'HR' }), { status: 'Completed' }, { id: 'mission' })).statusCode).toBe(200);
});
test('Coordinator default listing returns legitimate HR personal assignments only while responsible view returns supervised department only', async () => {
  setup([
    mission(),
    mission({ id: 'outside', title: 'PR Invalid Non-HR', department: 'PR', assigned_to: 'caller' }),
    mission({ id: 'hr', title: 'HR Personal', department: 'HR', assigned_to: 'caller' }),
  ]);
  const actor = profile('caller', coordinator);
  expect((await invoke(getTasks, actor)).body.map((t: any) => t.id)).toEqual(['hr']);
  const respRes: any = { statusCode: 200, status(code: number) { this.statusCode = code; return this; }, json(body: any) { this.body = body; return this; } };
  await getTasks({ user: actor, query: { view: 'responsible' } } as any, respRes);
  expect(respRes.statusCode).toBe(200);
  expect(respRes.body.map((t: any) => t.id)).toEqual(['mission']);
});
test('Coordinator title fallback and absent scope do not grant global access', async () => {
  setup();
  const getResponsible = async (actor: any) => {
    const res: any = { statusCode: 200, status(code: number) { this.statusCode = code; return this; }, json(body: any) { this.body = body; return this; } };
    await getTasks({ user: actor, query: { view: 'responsible' } } as any, res);
    return res;
  };
  expect((await getResponsible(profile('caller', { ...coordinator, responsible_departments: [] }))).body).toHaveLength(1);
  expect((await getResponsible(profile('caller', { ...coordinator, title: 'HR Coordinator', responsible_departments: [] }))).body).toEqual([]);
});
test('owner-approved coordinator scope keeps title precedence and responsibility fallback on responsible view', async () => {
  setup([mission(), mission({ id: 'pr', department: 'PR' })]);
  const getResponsible = async (actor: any) => {
    const res: any = { statusCode: 200, status(code: number) { this.statusCode = code; return this; }, json(body: any) { this.body = body; return this; } };
    await getTasks({ user: actor, query: { view: 'responsible' } } as any, res);
    return res;
  };
  const conflicting = profile('caller', { ...coordinator, responsible_departments: ['PR'] });
  expect((await getResponsible(conflicting)).body.map((t: any) => t.id)).toEqual(['mission']);
  expect((await getResponsible({ ...conflicting, title: 'HR Coordinator' })).body.map((t: any) => t.id)).toEqual(['pr']);
});
test('non-coordinator HR Member retains personal/default and historical responsible-view reads', async () => {
  setup([mission(), mission({ id: 'own', department: 'HR', assigned_to: 'caller' })]);
  const actor = profile('caller', { role: 'Member', department: 'HR', position: 'Member', title: 'Officer - IT' });
  expect((await invoke(getTasks, actor)).body.map((t: any) => t.id)).toEqual(['own']);
  const res: any = { statusCode: 200, status(code: number) { this.statusCode = code; return this; }, json(body: any) { this.body = body; return this; } };
  await getTasks({ user: actor, query: { view: 'responsible' } } as any, res);
  expect(res.statusCode).toBe(200); expect(res.body.map((t: any) => t.id)).toEqual(['mission']);
});
test.each(['General President', 'Vice President'])('%s retains existing PM viewing', async role => {
  setup([mission({ department: 'PM' }), mission({ id: 'outside' })]);
  expect((await invoke(getTasks, profile('caller', { role, department: null }))).body.map((t: any) => t.id)).toEqual(['mission']);
});
test('observation-only super_admin cannot edit, review or delete Missions', async () => {
  const db=setup();
  const actor = profile('caller', { role: 'super_admin', department: 'IT' });
  expect((await invoke(updateTask, actor, { status: 'Completed' }, { id: 'mission' })).statusCode).toBe(403);
  expect((await invoke(editTask, actor, { title: 'Changed' }, { id: 'mission' })).statusCode).toBe(403);
  expect((await invoke(deleteTask, actor, {}, { id: 'mission' })).statusCode).toBe(403);
  expect(db.writes).toEqual([]);
});
