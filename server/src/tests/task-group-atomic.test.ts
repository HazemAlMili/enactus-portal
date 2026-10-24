jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { editTask, deleteTask } from '../controllers/taskController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const head = () => profile('head', { role: 'Head', department: 'IT' });
function setup(group = true) {
  const task = { id: 'task', title: 'Mission', assigned_to: 'member', assigned_by: 'head', department: 'IT', is_test: false, status: 'Completed', task_hours: 1.30, task_group_id: group ? 'group' : null };
  const db = mockSupabase({ tasks: group ? [task, { ...task, id: 'sibling', assigned_to: 'other' }] : [task], profiles: ['member', 'other'].map(id => profile(id, { role: 'Member', department: 'IT', hours_approved: 90, points: 15, tasks_completed: 1 })), hour_logs: [{ id: 'log', user_id: 'member', task_id: 'task', amount: 90, status: 'Approved', approved_by: 'head', date: '2026-01-01' }] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}
beforeEach(() => jest.clearAllMocks());

// These are controller/SDK contracts; PostgreSQL integration proves rollback.
describe.each([['edit', editTask, { taskHours: 2 }], ['delete', deleteTask, {}]] as const)('%s atomic boundary', (_name, handler, body) => {
  test.each(['P0001', '40001', '42501', 'PGRST202', '57014'])('RPC failure %s fails closed without separate writes', async code => {
    const db = setup(), before = structuredClone(db.tables);
    db.rpc.mockResolvedValueOnce({ data: null, error: { code } });
    const result = await invoke(handler, head(), body, { id: 'task' });
    expect(result.statusCode).toBe(500); expect(result.body.message).toBe('Server Error');
    expect(db.rpc).toHaveBeenCalledTimes(1); expect(db.writes).toEqual([]); expect(db.tables).toEqual(before);
    expect(db.queries.every(q => q.table === 'tasks' && q.action === 'select')).toBe(true);
  });
  test('Unknown transport outcome has no fallback or automatic retry', async () => {
    const db = setup(); db.rpc.mockRejectedValueOnce(new Error('Lost response'));
    expect((await invoke(handler, head(), body, { id: 'task' })).statusCode).toBe(500);
    expect(db.rpc).toHaveBeenCalledTimes(1); expect(db.writes).toEqual([]);
  });
  test.each([0, 1])('Read failure at stage %s stops before RPC', async skip => {
    const db = setup(); db.failNext('tasks', 'select', skip);
    expect((await invoke(handler, head(), body, { id: 'task' })).statusCode).toBe(skip === 0 ? 404 : 500);
    expect(db.rpc).not.toHaveBeenCalled(); expect(db.writes).toEqual([]);
  });
  test.each([
    { role: 'General President' }, { role: 'Vice President' },
    { role: 'Member', department: 'HR', title: 'HR Coordinator - IT' },
    { role: 'Head', department: 'PR' }, { role: 'Head', is_test: true },
  ])('Existing denial preserved before RPC: %j', async actor => {
    const db = setup();
    expect((await invoke(handler, profile('head', { department: 'IT', ...actor }), body, { id: 'task' })).statusCode).toBe(403);
    expect(db.rpc).not.toHaveBeenCalled(); expect(db.writes).toEqual([]);
  });
  test.each(['department', 'is_test'])('Every sibling is checked: %s', async key => {
    const db = setup(); db.tables.tasks[1][key] = key === 'department' ? 'PR' : true;
    expect((await invoke(handler, head(), body, { id: 'task' })).statusCode).toBe(403);
    expect(db.rpc).not.toHaveBeenCalled(); expect(db.writes).toEqual([]);
  });
});

test.each([1.30, 1.5, 0])('Edit passes exact checked group and existing minute conversion: %s', async hours => {
  const db = setup(), expected = structuredClone(db.tables.tasks);
  const result = await invoke(editTask, head(), { taskHours: hours }, { id: 'task' });
  expect(result.statusCode).toBe(200); expect(result.body).toMatchObject({ id: 'task', task_hours: hours });
  expect(result.body.taskHours).toBeUndefined();
  expect(db.rpc).toHaveBeenCalledWith('apply_task_edit_atomic', { p_task_id: 'task', p_expected_tasks: expected, p_group: true, p_changes: { task_hours: hours }, p_new_minutes: hours === 1.30 ? 90 : hours === 1.5 ? 110 : 0 });
  expect(db.writes).toEqual([]);
});
test('Single edit keeps sibling unchanged and log metadata/status intact', async () => {
  const db = setup(), sibling = structuredClone(db.tables.tasks[1]);
  expect((await invoke(editTask, head(), { title: 'Changed', applyToAll: false }, { id: 'task' })).statusCode).toBe(200);
  expect(db.rpc.mock.calls[0][1]).toMatchObject({ p_group: false, p_new_minutes: null });
  expect(db.rpc.mock.calls[0][1].p_expected_tasks).toHaveLength(1);
  expect(db.tables.tasks[1]).toEqual(sibling);
  expect(db.tables.hour_logs[0]).toMatchObject({ amount: 90, description: 'Changed - Task completed', status: 'Approved', approved_by: 'head', date: '2026-01-01' });
});
test('Deletion passes checked scope, keeps unrelated logs and existing response', async () => {
  const db = setup(), expected = structuredClone(db.tables.tasks);
  db.tables.hour_logs.push({ id: 'manual', task_id: null, amount: 15 });
  expect((await invoke(deleteTask, head(), {}, { id: 'task' })).body).toEqual({ message: 'Task deleted successfully' });
  expect(db.rpc).toHaveBeenCalledWith('apply_task_delete_atomic', { p_task_id: 'task', p_expected_tasks: expected, p_group: true });
  expect(db.tables.tasks).toEqual([]); expect(db.tables.hour_logs).toEqual([{ id: 'manual', task_id: null, amount: 15 }]);
  expect(db.writes).toEqual([]);
});
test('No-log deletion does not introduce a new manual point reversal', async () => {
  const db = setup(false); db.tables.hour_logs = [];
  expect((await invoke(deleteTask, head(), {}, { id: 'task' })).statusCode).toBe(200);
  expect(db.tables.profiles[0]).toMatchObject({ hours_approved: 0, tasks_completed: 0, points: 15 });
  expect(db.rpc.mock.calls[0][1].p_group).toBe(false);
});
test('Vice Head edit succeeds; standalone super_admin deletion is not newly granted', async () => {
  const db = setup();
  expect((await invoke(editTask, profile('vice', { role: 'Vice Head', department: 'IT' }), { title: 'Updated' }, { id: 'task' })).statusCode).toBe(200);
  db.rpc.mockClear();
  expect((await invoke(deleteTask, profile('admin', { role: 'super_admin', department: 'IT' }), {}, { id: 'task' })).statusCode).toBe(403);
  expect(db.rpc).not.toHaveBeenCalled();
});
