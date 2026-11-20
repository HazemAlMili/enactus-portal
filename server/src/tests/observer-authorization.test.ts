jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => ({ markAuthenticatedForRateLimit: jest.fn(), authenticatedRequestLimiter: (_req: any, _res: any, next: any) => next() }));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import userRoutes from '../routes/userRoutes';
import taskRoutes from '../routes/taskRoutes';
import hourRoutes from '../routes/hourRoutes';
import adminRoutes from '../routes/adminRoutes';
import { authorize, authorizeHROnly } from '../middleware/authMiddleware';
import { createUser, deleteUser, updateAvatar, addWarning, deleteWarning } from '../controllers/userController';
import { createTask, updateTask, editTask, deleteTask } from '../controllers/taskController';
import { submitHours, updateHourStatus, deleteHourLog, recalculateUserHours } from '../controllers/hourController';
import { getSystemStats, cleanupTestData, triggerBackup, fixTaskApprovalLogs } from '../controllers/adminController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

beforeEach(() => jest.clearAllMocks());
const writes = [createUser, deleteUser, updateAvatar, addWarning, deleteWarning, createTask, updateTask, editTask, deleteTask,
  submitHours, updateHourStatus, deleteHourLog, recalculateUserHours, cleanupTestData, triggerBackup, fixTaskApprovalLogs];
const endpoints = [
  ['post', '/users'], ['delete', '/users/member'], ['put', '/users/avatar'], ['delete', '/users/avatar'],
  ['post', '/users/member/warning'], ['delete', '/users/member/warning/0'],
  ['post', '/tasks'], ['put', '/tasks/mission'], ['put', '/tasks/mission/edit'], ['delete', '/tasks/mission'],
  ['post', '/hours'], ['put', '/hours/log'], ['delete', '/hours/log'], ['post', '/hours/recalculate/sync'],
  ['post', '/admin/cleanup-test-data'], ['post', '/admin/trigger-backup'], ['post', '/admin/fix-task-approval-logs'],
] as const;
function fixture(role = 'super_admin', department = 'IT', email = 'fixture@enactus.com') {
  const actor = profile('caller', { role, department, email });
  const db = mockSupabase({ profiles: [actor, profile('member', { role: 'Member', department: 'IT' })], tasks: [], hour_logs: [] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const app = express(); app.use(express.json());
  app.use('/api/users', userRoutes); app.use('/api/tasks', taskRoutes); app.use('/api/hours', hourRoutes); app.use('/api/admin', adminRoutes);
  return { actor, db, app };
}

describe.each(['IT', 'HR'])('Observation-only root in department %s', department => {
  test.each(writes.map(fn => [fn.name, fn] as const))('direct controller %s denies before dependency access', async (_name, fn) => {
    const { actor, db } = fixture('super_admin', department);
    const result = await invoke(fn, actor, { role: 'Head', department: 'HR', is_test: false }, { id: 'member', index: '0' });
    expect(result.statusCode).toBe(403); expect(result.body.code).toBe('OBSERVATION_ONLY');
    expect(getSupabaseAdmin).not.toHaveBeenCalled(); expect(db.writes).toEqual([]);
  });
  test.each(endpoints)('%s %s rejects a forged role/department and method override header', async (method, url) => {
    const { app, db } = fixture('super_admin', department, 'admin@enactus.com');
    const result = await request(app)[method]('/api' + url).auth('fixture-token', { type: 'bearer' })
      .set('X-HTTP-Method-Override', 'GET').send({ role: 'Head', department: 'HR', userId: 'member', dryRun: true });
    expect(result.status).toBe(403); expect(result.body.code).toBe('OBSERVATION_ONLY');
    expect(db.writes).toEqual([]); expect(db.auth.admin.createUser).not.toHaveBeenCalled(); expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(db.queries).toEqual([{ table: 'profiles', action: 'select' }]);
  });
});

test.each(['Head', 'Vice Head', 'Member'])('admin email grants no HR gate bypass to %s in IT', role => {
  const actor = profile('caller', { role, department: 'IT', email: 'admin@enactus.com' });
  for (const guard of [authorize('HR'), authorizeHROnly]) {
    const next = jest.fn(); const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    guard({ user: actor } as any, res, next); expect(next).not.toHaveBeenCalled(); expect(res.status).toHaveBeenCalledWith(403);
  }
});

test.each([['get', '/admin/stats'], ...endpoints.filter(([, url]) => url.startsWith('/admin'))] as const)('IT Head has no global %s %s access', async (method, url) => {
  const { app, db } = fixture('Head', 'IT', 'admin@enactus.com');
  const result = await request(app)[method]('/api' + url).auth('fixture-token', { type: 'bearer' });
  expect(result.status).toBe(403); expect(db.writes).toEqual([]);
});
test('IT Head keeps normal departmental mission creation, not leadership recruitment', async () => {
  const { app, db } = fixture('Head', 'IT');
  db.tables.profiles.push(profile('foreign', { role: 'Member', department: 'PR' }));
  const result = await request(app).post('/api/tasks').auth('fixture-token', { type: 'bearer' })
    .send({ title: 'IT mission', description: 'Scoped mission fixture', taskHours: 1, department: 'PR', role: 'super_admin' });
  expect(result.status).toBe(201); expect(db.tables.tasks.map(t => t.assigned_to)).toEqual(['member']);
  expect(db.tables.tasks[0].department).toBe('IT');
  const recruit = await request(app).post('/api/users').auth('fixture-token', { type: 'bearer' }).send({ role: 'Head', department: 'HR' });
  expect(recruit.status).toBe(403); expect(db.auth.admin.createUser).not.toHaveBeenCalled();
});
test('root diagnostics remain read-only and test-root remains denied', async () => {
  const { actor, db } = fixture();
  expect((await invoke(getSystemStats, actor)).statusCode).toBe(200); expect(db.writes).toEqual([]);
  expect((await invoke(getSystemStats, { ...actor, is_test: true })).statusCode).toBe(403);
});
test('unauthenticated write remains 401 and a client-supplied root role grants nothing', async () => {
  const { app, db } = fixture('Member');
  expect((await request(app).post('/api/users').send({ role: 'super_admin' })).status).toBe(401);
  expect((await request(app).post('/api/users').auth('fixture-token', { type: 'bearer' }).send({ role: 'super_admin', department: 'HR' })).status).toBe(403);
  expect(db.writes).toEqual([]);
});
