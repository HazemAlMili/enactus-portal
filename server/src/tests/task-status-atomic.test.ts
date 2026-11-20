jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { updateTask } from '../controllers/taskController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const head = () => profile('head', { role: 'Head', department: 'IT' });
function setup(status = 'Pending') {
  const db = mockSupabase({ tasks: [{ id: 'task', title: 'Mission', assigned_to: 'member', assigned_by: 'head', department: 'IT', is_test: false, status, task_hours: 1.30, submission_link: [] }], profiles: [profile('member', { hours_approved: 0, points: 0, tasks_completed: 0 })], hour_logs: [] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}
beforeEach(() => jest.clearAllMocks());

test.each(['P0001', '40001', '42501', 'PGRST202', '57014'])('RPC error %s returns500 without separate writes or fallback', async code => {
  const db = setup(), before = structuredClone(db.tables);
  db.rpc.mockResolvedValueOnce({ data: null, error: { code } });
  const r = await invoke(updateTask, head(), { status: 'Completed' }, { id: 'task' });
  expect(r.statusCode).toBe(500); expect(r.body).toEqual(expect.objectContaining({ message: 'Server Error', code: 'INTERNAL_ERROR', traceId: expect.any(String) }));
  expect(db.rpc).toHaveBeenCalledTimes(1); expect(db.tables).toEqual(before); expect(db.writes).toEqual([]);
  expect(db.queries).toEqual([{ table: 'tasks', action: 'select' }]);
});
test.each(['before response', 'unknown commit outcome'])('Transport failure %s has no fallback or automatic retry', async message => {
  const db = setup(); db.rpc.mockRejectedValueOnce(new Error(message));
  expect((await invoke(updateTask, head(), { status: 'Completed' }, { id: 'task' })).statusCode).toBe(500);
  expect(db.rpc).toHaveBeenCalledTimes(1); expect(db.writes).toEqual([]);
});
test('Task read failure stops before the RPC', async () => {
  const db = setup(); db.failNext('tasks', 'select');
  expect((await invoke(updateTask, head(), { status: 'Completed' }, { id: 'task' })).statusCode).toBe(404);
  expect(db.rpc).not.toHaveBeenCalled();
});
test('One trusted RPC receives the checked snapshot and returns the existing raw contract', async () => {
  const db = setup(), expected = structuredClone(db.tables.tasks[0]);
  const result = await invoke(updateTask, head(), { status: 'Completed' }, { id: 'task' });
  expect(result.statusCode).toBe(200); expect(result.body).toMatchObject({ id: 'task', status: 'Completed', task_hours: 1.30 });
  expect(db.rpc).toHaveBeenCalledWith('apply_task_status_atomic', { p_task_id: 'task', p_expected_task: expected, p_actor_id: 'head', p_status: 'Completed', p_set_submission_links: false, p_submission_links: null });
  expect(db.writes).toEqual([]); // No controller-level profile/log/task writes remain.
});
test('Personal submit and withdrawal preserve links and do not add review authority', async () => {
  const db = setup(), member = profile('member', { role: 'Member', department: 'IT' });
  const links = ['https://example.com/work'];
  expect((await invoke(updateTask, member, { status: 'Submitted', submissionLink: links }, { id: 'task' })).body.submission_link).toEqual(links);
  expect((await invoke(updateTask, member, { status: 'Pending' }, { id: 'task' })).body.submission_link).toEqual([]);
  db.rpc.mockClear();
  expect((await invoke(updateTask, member, { status: 'Completed' }, { id: 'task' })).statusCode).toBe(403);
  expect(db.rpc).not.toHaveBeenCalled();
});
test.each([
  { role: 'General President' }, { role: 'Vice President' },
  { role: 'Member', department: 'HR', title: 'HR Coordinator - IT' },
  { role: 'Head', department: 'PR' }, { role: 'Head', is_test: true },
])('Existing authorization rejects before RPC: %j', async actor => {
  const db = setup();
  const r = await invoke(updateTask, profile('head', { department: 'IT', ...actor }), { status: 'Completed' }, { id: 'task' });
  expect(r.statusCode).toBe(403); expect(db.rpc).not.toHaveBeenCalled(); expect(db.writes).toEqual([]);
});
