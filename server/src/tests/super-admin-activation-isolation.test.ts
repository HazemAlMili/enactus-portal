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
import adminRoutes from '../routes/adminRoutes';
import { getMe } from '../controllers/authController';
import { getUsers, getMemberHistory, getWarningsInsights, getLeaderboard } from '../controllers/userController';
import { getTasks } from '../controllers/taskController';
import { getHours } from '../controllers/hourController';
import { getSystemStats } from '../controllers/adminController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

beforeEach(() => jest.clearAllMocks());

// Mirrors verified live production identities (sanitized synthetic UUIDs/records):
// - Head IT: kareem.mohamed@enactus.com (Head / IT / position=Member / title='IT Head' / is_highboard=true)
// - Super Admin: superadmin@enactus.com (super_admin / General / position=Member / title='System Observer' / is_highboard=false)
function buildActivationFixture(callerKey: 'head_it' | 'super_admin' | 'super_admin_test' | 'super_admin_hr_overlap') {
  const headIt = profile('head-it-uuid', {
    name: 'Kareem Mohamed',
    email: 'kareem.mohamed@enactus.com',
    role: 'Head',
    department: 'IT',
    position: 'Member',
    title: 'IT Head',
    responsible_departments: [],
    is_highboard: true,
    is_test: false,
  });
  const superAdmin = profile('super-admin-uuid', {
    name: 'Super Admin',
    email: 'superadmin@enactus.com',
    role: 'super_admin',
    department: 'General',
    position: 'Member',
    title: 'System Observer',
    responsible_departments: [],
    is_highboard: false,
    is_test: false,
  });
  const superAdminTest = profile('super-admin-test-uuid', {
    name: 'Test Super Admin',
    email: 'test-superadmin@enactus.com',
    role: 'super_admin',
    department: 'General',
    position: 'Member',
    title: 'System Observer',
    responsible_departments: [],
    is_highboard: false,
    is_test: true,
  });
  const superAdminHrOverlap = profile('super-admin-hr-uuid', {
    name: 'Overlap Super Admin',
    email: 'overlap-superadmin@enactus.com',
    role: 'super_admin',
    department: 'HR',
    position: 'Team Leader',
    title: 'HR Coordinator - IT',
    responsible_departments: ['IT', 'PM'],
    is_highboard: false,
    is_test: false,
  });
  const itMember = profile('member-it-uuid', {
    name: 'IT Member',
    email: 'it.member@enactus.com',
    role: 'Member',
    department: 'IT',
    position: 'Member',
    is_highboard: false,
    is_test: false,
    hours_approved: 120,
    warnings: [{ reason: 'Late submission', date: '2026-11-20T00:00:00Z', issuer: 'HR' }],
  });
  const pmMember = profile('member-pm-uuid', {
    name: 'PM Member',
    email: 'pm.member@enactus.com',
    role: 'Member',
    department: 'PM',
    position: 'Member',
    is_highboard: false,
    is_test: false,
    hours_approved: 60,
    warnings: [{ reason: 'Missed standup', date: '2026-11-21T00:00:00Z', issuer: 'HR' }],
  });
  const testMember = profile('member-test-uuid', {
    name: 'Test Member',
    email: 'test.member@enactus.com',
    role: 'Member',
    department: 'IT',
    position: 'Member',
    is_highboard: false,
    is_test: true,
    hours_approved: 30,
  });

  const callerMap = {
    head_it: headIt,
    super_admin: superAdmin,
    super_admin_test: superAdminTest,
    super_admin_hr_overlap: superAdminHrOverlap,
  };
  const caller = callerMap[callerKey];

  const db = mockSupabase({
    profiles: [headIt, superAdmin, superAdminTest, superAdminHrOverlap, itMember, pmMember, testMember],
    tasks: [
      {
        id: 'task-it-1',
        title: 'IT Mission',
        description: 'Build frontend view',
        department: 'IT',
        status: 'Submitted',
        assigned_to: itMember.id,
        assigned_by: headIt.id,
        task_hours: 1.3,
        task_group_id: 'grp-it-1',
        is_test: false,
        created_at: '2026-11-20T10:00:00Z',
      },
      {
        id: 'task-pm-1',
        title: 'PM Mission',
        description: 'Prepare roadmap',
        department: 'PM',
        status: 'Rejected',
        assigned_to: pmMember.id,
        assigned_by: 'other-head',
        task_hours: 2,
        task_group_id: 'grp-pm-1',
        is_test: false,
        created_at: '2026-11-20T11:00:00Z',
      },
      {
        id: 'task-sa-own',
        title: 'Observer Personal Task',
        description: 'Even if assigned to super_admin, mutations remain denied',
        department: 'General',
        status: 'Pending',
        assigned_to: superAdmin.id,
        assigned_by: superAdmin.id,
        task_hours: 1,
        task_group_id: 'grp-sa-1',
        is_test: false,
        created_at: '2026-11-20T12:00:00Z',
      },
    ],
    hour_logs: [
      { id: 'log-it-1', user_id: itMember.id, amount: 60, description: 'IT sprint', status: 'Pending', is_test: false, created_at: '2026-11-21T10:00:00Z', date: '2026-11-21T10:00:00Z' },
      { id: 'log-pm-1', user_id: pmMember.id, amount: 45, description: 'PM sprint', status: 'Pending', is_test: false, created_at: '2026-11-21T11:00:00Z', date: '2026-11-21T11:00:00Z' },
      { id: 'log-test-1', user_id: testMember.id, amount: 30, description: 'Test sprint', status: 'Pending', is_test: true, created_at: '2026-11-21T12:00:00Z', date: '2026-11-21T12:00:00Z' },
    ],
  });
  db.auth.getUser.mockResolvedValue({ data: { user: { id: caller.id } }, error: null });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/hours', hourRoutes);
  app.use('/api/admin', adminRoutes);

  return { app, db, caller, headIt, superAdmin, itMember, pmMember, testMember };
}

describe('ENACTUS-PORTAL-ACTIVATION-2026-11-28-07 — Super Admin Observer & Head IT Separation', () => {
  test('FR-02: Head IT preserves IT departmental operations and has zero Super Admin / cross-department privileges', async () => {
    const { app, db, caller, itMember, pmMember } = buildActivationFixture('head_it');

    // Authorized IT operations
    const me = await invoke(getMe, caller);
    expect(me.statusCode).toBe(200);
    expect(me.body.role).toBe('Head');
    expect(me.body.department).toBe('IT');

    const itUsers = await invoke(getUsers, caller);
    expect(itUsers.statusCode).toBe(200);
    expect(itUsers.body.every((u: any) => u.department === 'IT' && u.role !== 'super_admin')).toBe(true);

    const itHistory = await invoke(getMemberHistory, caller, {}, { id: itMember.id });
    expect(itHistory.statusCode).toBe(200);
    expect(itHistory.body.profile.id).toBe(itMember.id);

    const itInsights = await invoke(getWarningsInsights, caller);
    expect(itInsights.statusCode).toBe(200);
    expect(itInsights.body.every((u: any) => u.department === 'IT')).toBe(true);

    const itTaskCreate = await request(app)
      .post('/api/tasks')
      .auth('tok', { type: 'bearer' })
      .send({ title: 'IT Deploy', description: 'Deploy IT mission safely', taskHours: 1.3 });
    expect(itTaskCreate.status).toBe(201);

    // Denied cross-department and Super Admin operations
    expect((await invoke(getMemberHistory, caller, {}, { id: pmMember.id })).statusCode).toBe(403);
    expect((await request(app).get('/api/admin/stats').auth('tok', { type: 'bearer' })).status).toBe(403);
    expect((await request(app).post('/api/admin/cleanup-test-data').auth('tok', { type: 'bearer' })).status).toBe(403);
    expect((await request(app).post('/api/admin/trigger-backup').auth('tok', { type: 'bearer' })).status).toBe(403);
    expect((await request(app).post('/api/admin/fix-task-approval-logs').auth('tok', { type: 'bearer' })).status).toBe(403);
    expect((await request(app).post('/api/users').auth('tok', { type: 'bearer' }).send({
      name: 'Unauthorized Recruit', email: 'unauth@enactus.com', password: 'Password1!', role: 'Member', department: 'IT', position: 'Member',
    })).status).toBe(403);
    expect((await request(app).post('/api/hours').auth('tok', { type: 'bearer' }).send({
      amount: 30, description: 'Foreign grant', targetUserId: pmMember.id,
    })).status).toBe(403);
    expect((await request(app).post('/api/hours/recalculate/sync').auth('tok', { type: 'bearer' }).send({
      userId: itMember.id,
    })).status).toBe(403);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });

  test('FR-03: Super Admin observer reads org-wide non-test resources including Member History, Warnings Insights, Leaderboard, and /api/admin/stats', async () => {
    const { caller, db, itMember, pmMember, testMember } = buildActivationFixture('super_admin');

    const me = await invoke(getMe, caller);
    expect(me.statusCode).toBe(200);
    expect(me.body.role).toBe('super_admin');
    expect(me.body.department).toBe('General');
    expect(me.body.title).toBe('System Observer');

    const users = await invoke(getUsers, caller);
    expect(users.statusCode).toBe(200);
    const userIds = users.body.map((u: any) => u.id);
    expect(userIds).toContain(itMember.id);
    expect(userIds).toContain(pmMember.id);
    expect(userIds).not.toContain(testMember.id);
    expect(users.body.every((u: any) => u.role !== 'super_admin')).toBe(true);

    const tasks = await invoke(getTasks, caller);
    expect(tasks.statusCode).toBe(200);
    expect(tasks.body.map((t: any) => t.id)).toEqual(expect.arrayContaining(['task-it-1', 'task-pm-1']));

    const hours = await invoke(getHours, caller);
    expect(hours.statusCode).toBe(200);
    expect(hours.body.map((h: any) => h.id)).toEqual(expect.arrayContaining(['log-it-1', 'log-pm-1']));
    expect(hours.body.map((h: any) => h.id)).not.toContain('log-test-1');

    // Organization-wide Member History for both IT and PM members; cross-partition test member denied 403
    expect((await invoke(getMemberHistory, caller, {}, { id: itMember.id })).statusCode).toBe(200);
    expect((await invoke(getMemberHistory, caller, {}, { id: pmMember.id })).statusCode).toBe(200);
    expect((await invoke(getMemberHistory, caller, {}, { id: testMember.id })).statusCode).toBe(403);

    const insights = await invoke(getWarningsInsights, caller);
    expect(insights.statusCode).toBe(200);
    expect(insights.body.map((u: any) => u.id)).toEqual(expect.arrayContaining([itMember.id, pmMember.id]));

    const lb = await invoke(getLeaderboard, caller);
    expect(lb.statusCode).toBe(200);

    const stats = await invoke(getSystemStats, caller);
    expect(stats.statusCode).toBe(200);
    expect(stats.body.data.users.total).toBeGreaterThanOrEqual(4);
    expect(db.writes).toEqual([]);
  });

  test('FR-03: Test-partition super_admin is denied /api/admin/stats (403) and isolated from real members', async () => {
    const { caller, itMember, testMember } = buildActivationFixture('super_admin_test');
    expect((await invoke(getSystemStats, caller)).statusCode).toBe(403);
    expect((await invoke(getMemberHistory, caller, {}, { id: itMember.id })).statusCode).toBe(403);
    expect((await invoke(getMemberHistory, caller, {}, { id: testMember.id })).statusCode).toBe(200);
  });

  test.each(['super_admin', 'super_admin_hr_overlap'] as const)(
    'FR-04: %s is denied 403 OBSERVATION_ONLY across all 18 prohibited mutations (incl. personal task & HR overlap) with zero writes',
    async (callerKey) => {
      const { app, db, itMember } = buildActivationFixture(callerKey);
      const prohibited: Array<['post' | 'put' | 'delete', string, Record<string, any>]> = [
        ['post', '/api/tasks', { title: 'No', description: 'Blocked mission', taskHours: 1 }],
        ['put', '/api/tasks/task-it-1', { status: 'Completed' }],
        ['put', '/api/tasks/task-it-1', { status: 'Rejected' }],
        ['put', '/api/tasks/task-pm-1', { status: 'Pending' }],
        ['put', '/api/tasks/task-sa-own', { status: 'Submitted', submissionLink: ['https://example.com'] }],
        ['put', '/api/tasks/task-it-1/edit', { title: 'Mutated' }],
        ['delete', '/api/tasks/task-it-1', {}],
        ['post', '/api/hours', { amount: 30, description: 'Self hours blocked' }],
        ['post', '/api/hours', { amount: 30, description: 'Target hours blocked', targetUserId: itMember.id }],
        ['put', '/api/hours/log-it-1', { status: 'Approved' }],
        ['delete', '/api/hours/log-it-1', {}],
        ['post', '/api/hours/recalculate/sync', { userId: itMember.id }],
        ['post', '/api/users', { name: 'Blocked', email: 'blocked@enactus.com', password: 'Password1!', role: 'Member', department: 'IT', position: 'Member' }],
        ['delete', `/api/users/${itMember.id}`, {}],
        ['post', `/api/users/${itMember.id}/warning`, { reason: 'Blocked warning' }],
        ['delete', `/api/users/${itMember.id}/warning/0`, {}],
        ['put', '/api/users/avatar', { avatar: 'data:image/png;base64,iVBORw0KGgo=' }],
        ['delete', '/api/users/avatar', { avatar: null }],
        ['post', '/api/admin/cleanup-test-data', {}],
        ['post', '/api/admin/trigger-backup', {}],
        ['post', '/api/admin/fix-task-approval-logs', {}],
      ];

      for (const [method, url, body] of prohibited) {
        const res = await request(app)[method](url).auth('tok', { type: 'bearer' }).send(body);
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('OBSERVATION_ONLY');
      }
      expect(db.writes).toEqual([]);
      expect(db.auth.admin.createUser).not.toHaveBeenCalled();
      expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
    }
  );
});
