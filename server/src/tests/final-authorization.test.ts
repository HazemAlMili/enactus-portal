jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { updateTask, getTasks, editTask, deleteTask } from '../controllers/taskController';
import { createUser, getUsers } from '../controllers/userController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const task = (department = 'IT', status = 'Submitted') => ({ id: 'mission', title: 'Mission', description: 'Permission fixture', department, status, assigned_to: 'member', assigned_by: 'caller', is_test: false, task_hours: 1.30 });
function setup(department = 'IT', status = 'Submitted') {
  const db = mockSupabase({ tasks: [task(department, status)], profiles: [profile('member', { role: 'Member', department, hours_approved: 0, points: 0, tasks_completed: 0 })], hour_logs: [] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}

describe('Final owner Mission review matrix', () => {
  test.each(['Operation Director', 'Creative Director'])('retired %s cannot approve, reject, or reopen even as creator or assignee', async role => {
    for (const status of ['Completed', 'Rejected', 'Pending', 'Submitted']) {
      const db = setup('IT', status === 'Pending' ? 'Rejected' : 'Submitted');
      db.tables.tasks[0].assigned_to = 'caller';
      expect((await invoke(updateTask, profile('caller', { role }), { status }, { id: 'mission' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    }
  });
  test('ambiguous legacy HR (R7) cannot approve, reject, or reopen even as creator', async () => {
    for (const status of ['Completed', 'Rejected', 'Pending']) {
      const db = setup('IT', status === 'Pending' ? 'Completed' : 'Submitted');
      expect((await invoke(updateTask, profile('caller', { role: 'HR' }), { status }, { id: 'mission' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    }
  });
  test.each(['Head', 'Vice Head'])('HR %s reviews HR only, including with non-HR responsibility', async role => {
    const actor = profile('caller', { role, department: 'HR', responsible_departments: ['IT'] });
    const db = setup();
    expect((await invoke(updateTask, actor, { status: 'Completed' }, { id: 'mission' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
    setup('HR');
    expect((await invoke(updateTask, actor, { status: 'Completed' }, { id: 'mission' })).statusCode).toBe(200);
  });
  test.each([editTask, deleteTask])('HR Head and HR Vice Head global observation adds no foreign Mission mutation', async handler => {
    for (const role of ['Head', 'Vice Head']) {
      const db = setup();
      const actor = profile('caller', { role, department: 'HR', responsible_departments: ['IT'] });
      expect((await invoke(handler, actor, { title: 'Changed' }, { id: 'mission' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    }
  });
  test.each(['Head', 'Vice Head', 'Member'])('HR Head and HR Vice Head receive identical global partitioned organizational reads with field minimization (%s)', async role => {
    const db = setup();
    db.tables.tasks.push({ ...task('PR'), id: 'other-partition', is_test: true });
    const actor = profile('caller', { role, department: 'HR', title: '' });
    const response = await invoke(getTasks, actor);
    const isHRLeadership = role === 'Head' || role === 'Vice Head';
    expect(response.body.map((item: any) => item.id)).toEqual(isHRLeadership ? ['mission'] : []);
    const users = await invoke(getUsers, actor);
    if (isHRLeadership) {
      expect(users.body[0]).toMatchObject({ id: 'member', department: 'IT' });
      for (const field of ['email', 'warnings', 'hoursApproved', 'responsibleDepartments', 'isHighboard']) expect(users.body[0]).not.toHaveProperty(field);
    }
  });
});

const recruitBody = { name: 'Ordinary Member', email: 'ordinary@enactus.com', password: 'local-fixture-password', role: 'Member', position: 'Member', department: 'HR' };
describe('Final owner recruitment matrix', () => {
  test.each(['Head', 'Vice Head'])('HR %s may recruit an ordinary HR Member, without automatically appointing Coordinator', async role => {
    setup('HR');
    expect((await invoke(createUser, profile('caller', { role, department: 'HR' }), recruitBody)).statusCode).toBe(201);
  });
  const forbidden = [
    { role: 'HR' }, { role: 'Head' }, { role: 'Vice Head' }, { role: 'General President' },
    { position: 'Team Leader' }, { title: 'HR Coordinator - PR' }, { responsibleDepartments: ['PR'] },
  ];
  test.each(forbidden)('HR Head rejects forbidden roles or malformed specialty %j before any Auth/journal write', async extra => {
    const db = setup();
    expect((await invoke(createUser, profile('caller', { role: 'Head', department: 'HR' }), { ...recruitBody, ...extra })).statusCode).toBe('role' in extra?403:400);
    expect(db.writes).toEqual([]);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });
  test.each(['Head', 'Vice Head'])('HR %s cannot recruit outside HR', async role => {
    const db = setup();
    expect((await invoke(createUser, profile('caller', { role, department: 'HR' }), { ...recruitBody, department: 'PR' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  const coordinator = profile('caller', { role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - PR', responsible_departments: [] });
  test('legacy PR Coordinator recruits a canonical PR-FR Member', async () => {
    setup();
    expect((await invoke(createUser, coordinator, { ...recruitBody, department: 'PR-FR' })).statusCode).toBe(201);
  });
  test.each([
    ['PR-FR', 'Member', 201], ['IT', 'Member', 403], ['PR-FR', 'Head', 403],
  ])('overlapping Coordinator/TL preserves existing responsibility precedence: %s %s → %s', async (department, role, expected) => {
    const db = setup();
    const actor = { ...coordinator, title: 'HR Coordinator - IT', position: 'Team Leader', responsible_departments: ['PR'] };
    expect((await invoke(createUser, actor, { ...recruitBody, department, role })).statusCode).toBe(expected);
    if (expected === 403) expect(db.writes).toEqual([]);
  });
  test.each([{ department: 'HR' }, { department: 'Marketing' }, ...forbidden])('Coordinator rejects crafted boundary %j', async extra => {
    const db = setup();
    expect((await invoke(createUser, coordinator, { ...recruitBody, department: 'PR', ...extra })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });
  test.each(['HR Coordinator', 'HR Coordinator - invalid'])('missing/invalid responsibility fails closed: %s', async title => {
    const db = setup();
    expect((await invoke(createUser, { ...coordinator, title }, { ...recruitBody, department: 'PR' })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each(['General President', 'Head', 'HR'])('observation-only super_admin cannot provision %s', async role => {
    const db=setup();
    expect((await invoke(createUser, profile('caller', { role: 'super_admin', department: 'IT' }), { ...recruitBody, role, position: 'Team Leader', responsibleDepartments: ['IT'] })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });
});
