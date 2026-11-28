jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => ({
  markAuthenticatedForRateLimit: jest.fn(),
  authenticatedRequestLimiter: (_req: any, _res: any, next: any) => next(),
}));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import authRoutes from '../routes/authRoutes';
import userRoutes from '../routes/userRoutes';
import taskRoutes from '../routes/taskRoutes';
import hourRoutes from '../routes/hourRoutes';
import { mockSupabase, profile } from './helpers/mockSupabase';

const depts = ['PR', 'FR', 'PR-FR', 'PM', 'IT', 'Logistics', 'Marketing'];

function fixture(role: 'Operation Director' | 'Creative Director' = 'Operation Director', status = 'Pending') {
  const actor = profile('caller', { role, department: null });
  const members = depts.map((department, i) =>
    profile('member-' + i, { role: 'Member', department, is_highboard: false, hours_approved: 0, points: 0, tasks_completed: 0 })
  );
  const tasks = members.map((m, i) => ({
    id: 'mission-' + i, title: 'Mission ' + i, description: 'Synthetic director fixture',
    department: m.department, assigned_to: m.id, assigned_by: 'other-head', status, is_test: false, task_hours: 0,
  }));
  const logs = members.map((m, i) => ({ id: 'log-' + i, user_id: m.id, amount: 30, status: 'Pending', is_test: false }));
  const db = mockSupabase({
    profiles: [actor, ...members, profile('test-member', { role: 'Member', department: 'PR-FR', is_test: true })],
    tasks: [...tasks, { ...tasks[0], id: 'test-mission', is_test: true }],
    hour_logs: logs,
  });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/hours', hourRoutes);
  const api = (method: 'get' | 'post' | 'put' | 'delete', url: string, body?: any) => {
    const req = request(app)[method]('/api' + url).auth('fixture-token', { type: 'bearer' });
    return body === undefined ? req : req.send(body);
  };
  return { db, api };
}

beforeEach(() => jest.clearAllMocks());

// Owner decision ENACTUS-PORTAL-FIX-2026-11-28-06:
// Operation Director and Creative Director functional permissions are fully retired.
describe.each(['Operation Director', 'Creative Director'] as const)('Retired %s functional retirement', (role) => {
  test.each([
    ['get', '/users'],
    ['get', '/users?view=squad'],
    ['get', '/tasks'],
    ['get', '/tasks?view=responsible'],
    ['get', '/hours'],
    ['get', '/hours?department=PR-FR'],
    ['get', '/hours?department=Marketing'],
    ['get', '/users/member-0/history'],
    ['get', '/users/member-6/history'],
    ['get', '/users/caller/history'],
    ['get', '/users/warnings-insights'],
  ] as const)('denies retired operational read %s %s with 403', async (method, url) => {
    const { api, db } = fixture(role);
    expect((await api(method, url)).status).toBe(403);
    expect(db.writes).toEqual([]);
  });

  test.each([
    ['post', '/tasks', { title: 'Forged mission', description: 'Synthetic forbidden mission', department: 'PR-FR', role: 'Head' }],
    ['put', '/tasks/mission-2', { status: 'Completed' }],
    ['put', '/tasks/mission-2', { status: 'Rejected' }],
    ['put', '/tasks/mission-2', { status: 'Pending' }],
    ['put', '/tasks/mission-2', { status: 'Submitted', submissionLink: ['https://example.com/work'] }],
    ['put', '/tasks/mission-2/edit', { title: 'Changed title' }],
    ['delete', '/tasks/mission-2', undefined],
    ['post', '/hours', { amount: 30, description: 'Self hours attempt' }],
    ['post', '/hours', { amount: 30, description: 'Target hours attempt', targetUserId: 'member-2' }],
    ['put', '/hours/log-2', { status: 'Approved' }],
    ['delete', '/hours/log-2', undefined],
    ['post', '/hours/recalculate/sync', { userId: 'member-2' }],
    ['post', '/users', { name: 'Synthetic forbidden recruit', email: 'forged@enactus.com', password: 'fixture-only-password', role: 'Member', department: 'PR-FR' }],
    ['post', '/users/member-2/warning', { reason: 'Forged warning' }],
    ['delete', '/users/member-2/warning/0', undefined],
    ['delete', '/users/member-2', undefined],
  ] as const)('denies retired operational mutation %s %s with 403 and zero writes', async (method, url, body) => {
    const { api, db } = fixture(role, 'Rejected');
    db.tables.tasks[2].assigned_by = 'caller';
    db.tables.tasks[2].assigned_to = 'caller';
    expect((await api(method, url, body)).status).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
    expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  test('preserves universal non-privileged profile, leaderboard, and own avatar self-service', async () => {
    const { api } = fixture(role);
    const me = await api('get', '/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.role).toBe(role);

    const lb = await api('get', '/users/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.currentUserRank).toBeNull();

    const av = await api('put', '/users/avatar', { avatar: 'data:image/png;base64,abc' });
    expect(av.status).toBe(200);
  });
});
