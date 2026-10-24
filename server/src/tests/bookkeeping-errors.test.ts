jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { updateTask, editTask, deleteTask } from '../controllers/taskController';
import { deleteHourLog } from '../controllers/hourController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const actor = () => profile('head', { role: 'Head', department: 'IT' });
const task = (status: string) => ({ id: 'task', title: 'Mission', description: 'Fixture', status, department: 'IT', is_test: false, assigned_to: 'member', assigned_by: 'head', task_hours: 1.30 });
function setup(status: string, existingLog = false) {
  const completed = status === 'Completed';
  const db = mockSupabase({ tasks: [task(status)], profiles: [profile('member', { role: 'Member', department: 'IT', hours_approved: completed ? 90 : 0, points: completed ? 15 : 0, tasks_completed: completed ? 1 : 0 })], hour_logs: existingLog ? [{ id: 'log', user_id: 'member', task_id: 'task', amount: 90, status: completed ? 'Approved' : 'Pending', is_test: false }] : [] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}
beforeEach(() => jest.clearAllMocks());

// Mission write stages now live in one RPC. Its errors/fail-closed contract are
// covered in task-group-atomic.test.ts; actual stage rollback is PostgreSQL-tested.

test.each(['select', 'update'] as const)('Approved Hour Log deletion stops on profile %s failure', async operation => {
  const db = setup('Completed', true); db.failNext('profiles', operation);
  expect((await invoke(deleteHourLog, actor(), {}, { id: 'log' })).statusCode).toBe(500);
  expect(db.tables.hour_logs).toHaveLength(1);
  expect(db.writes).toEqual([]);
});

test.each([false, true])('successful Mission completion keeps raw contract and reward, existingLog=%s', async existing => {
  const db = setup('Submitted', existing);
  const result = await invoke(updateTask, actor(), { status: 'Completed' }, { id: 'task' });
  expect(result.statusCode).toBe(200); expect(result.body).toMatchObject({ id: 'task', status: 'Completed', task_hours: 1.30 });
  expect(db.tables.profiles[0]).toMatchObject({ hours_approved: 90, points: 15, tasks_completed: 1 });
  expect(db.tables.hour_logs).toHaveLength(1); expect(db.tables.hour_logs[0]).toMatchObject({ user_id: 'member', amount: 90, status: 'Approved' });
});
test('successful rejection reverses the existing reward', async () => {
  const db = setup('Completed', true);
  expect((await invoke(updateTask, actor(), { status: 'Rejected' }, { id: 'task' })).statusCode).toBe(200);
  expect(db.tables.profiles[0]).toMatchObject({ hours_approved: 0, points: 0, tasks_completed: 0 });
  expect(db.tables.hour_logs).toEqual([]);
});
test('successful reward edit keeps the pseudo-decimal conversion', async () => {
  const db = setup('Completed', true);
  expect((await invoke(editTask, actor(), { taskHours: 2 }, { id: 'task' })).statusCode).toBe(200);
  expect(db.tables.profiles[0]).toMatchObject({ hours_approved: 120, points: 20 });
  expect(db.tables.hour_logs[0].amount).toBe(120);
});
test('successful Mission deletion keeps the existing response and count/hour behavior', async () => {
  const db = setup('Completed', true);
  expect((await invoke(deleteTask, actor(), {}, { id: 'task' })).body).toEqual({ message: 'Task deleted successfully' });
  expect(db.tables.tasks).toEqual([]); expect(db.tables.hour_logs).toEqual([]);
  expect(db.tables.profiles[0]).toMatchObject({ hours_approved: 0, tasks_completed: 0 });
});
test.each(['Approved', 'Pending'])('successful %s Hour Log deletion keeps response and arithmetic', async status => {
  const db = setup('Completed', true); db.tables.hour_logs[0].status = status;
  expect((await invoke(deleteHourLog, actor(), {}, { id: 'log' })).body).toEqual({ message: 'Hour log deleted successfully' });
  expect(db.tables.hour_logs).toEqual([]);
  expect(db.tables.profiles[0].hours_approved).toBe(status === 'Approved' ? 0 : 90);
});
