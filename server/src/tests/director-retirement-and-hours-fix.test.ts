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
import { isRetiredDirectorActor, isRetiredDirectorRole } from '../lib/hrRecruitmentPolicy';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import { mockSupabase, profile } from './helpers/mockSupabase';

function setupWorld() {
  const profiles = [
    profile('op-dir', { name: 'Op Director', role: 'Operation Director', department: 'General', email: 'opdir@enactus.com' }),
    profile('cr-dir', { name: 'Creative Director', role: 'Creative Director', department: 'General', email: 'crdir@enactus.com' }),
    // Overlapping HR/TL/CO attributes on retired Directors MUST NOT grant any fallback privilege!
    profile('op-dir-hr-overlap', {
      name: 'Op Director HR Overlap',
      role: 'Operation Director',
      department: 'HR',
      position: 'Team Leader',
      title: 'HR Coordinator - IT',
      responsible_departments: ['IT', 'PM'],
      email: 'hr-it@enactus.com',
    }),
    profile('cr-dir-hr-overlap', {
      name: 'Creative Director HR Overlap',
      role: 'Creative Director',
      department: 'HR',
      position: 'Team Leader',
      title: 'HR Coordinator - Marketing',
      responsible_departments: ['Marketing'],
      email: 'hr-marketing@enactus.com',
    }),
    profile('head-it', { name: 'IT Head', role: 'Head', department: 'IT', position: 'Member', title: null, email: 'head-it@enactus.com' }),
    profile('vice-it', { name: 'IT Vice', role: 'Vice Head', department: 'IT', position: 'Member', title: null, email: 'vice-it@enactus.com' }),
    profile('hr-head', { name: 'HR Head', role: 'Head', department: 'HR', position: 'Member', title: null, email: 'hr-head@enactus.com' }),
    profile('tl-canon', { name: 'TL Canon', role: 'Member', department: 'HR', position: 'Team Leader', title: null, responsible_departments: ['IT'], email: 'tl@enactus.com' }),
    profile('coord-it', { name: 'Coord IT', role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', email: 'co-it@enactus.com' }),
    profile('member-it', { name: 'IT Member', role: 'Member', department: 'IT', position: 'Member', title: null, email: 'm-it@enactus.com', warnings: [{ reason: 'Warn', date: '2026-11-20', issuer: 'HR Head' }] }),
    profile('member-pm', { name: 'PM Member', role: 'Member', department: 'PM', position: 'Member', title: null, email: 'm-pm@enactus.com' }),
    profile('member-hr-plain', { name: 'Plain HR Member', role: 'Member', department: 'HR', position: 'Member', title: null, email: 'm-hr@enactus.com' }),
    profile('visitor-test', { name: 'Visitor', role: 'Member', department: 'IT', position: 'Member', title: null, is_test: true, email: 'visitor@enactus.com' }),
    profile('super-admin', { name: 'Super Admin', role: 'super_admin', department: 'General', email: 'superadmin@enactus.com' }),
  ];

  const tasks = [
    { id: 'task-pm-rej', title: 'PM Rejected', description: 'PM rejected mission', department: 'PM', status: 'Rejected', assigned_to: 'member-pm', assigned_by: 'op-dir', is_test: false, task_hours: 1 },
    { id: 'task-dir-own', title: 'Dir Personal', description: 'Assigned directly to director', department: 'IT', status: 'Pending', assigned_to: 'op-dir', assigned_by: 'head-it', is_test: false, task_hours: 1 },
    { id: 'task-dir-overlap', title: 'Overlap Personal', description: 'Assigned directly to overlap director', department: 'HR', status: 'Pending', assigned_to: 'cr-dir-hr-overlap', assigned_by: 'cr-dir-hr-overlap', is_test: false, task_hours: 1 },
  ];

  const hour_logs = [
    { id: 'log-it', user_id: 'member-it', amount: 30, description: 'IT pending', status: 'Pending', is_test: false },
    { id: 'log-pm', user_id: 'member-pm', amount: 30, description: 'PM pending', status: 'Pending', is_test: false },
    { id: 'log-dir-own', user_id: 'op-dir', amount: 15, description: 'Historical director log', status: 'Pending', is_test: false },
  ];

  const db = mockSupabase({ profiles, tasks, hour_logs });
  db.auth.getUser.mockImplementation(async (...args: any[]) => {
    const id = args[0];
    return profiles.some((p) => p.id === id)
      ? { data: { user: { id } }, error: null }
      : { data: { user: null as any }, error: { message: 'Invalid token' } as any };
  });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/hours', hourRoutes);
  app.use('/api/admin', adminRoutes);

  const as = (id: string) => ({
    get: (url: string) => request(app).get(url).auth(id, { type: 'bearer' }),
    post: (url: string, body?: any) => request(app).post(url).auth(id, { type: 'bearer' }).send(body),
    put: (url: string, body?: any) => request(app).put(url).auth(id, { type: 'bearer' }).send(body),
    delete: (url: string, body?: any) => body === undefined ? request(app).delete(url).auth(id, { type: 'bearer' }) : request(app).delete(url).auth(id, { type: 'bearer' }).send(body),
  });

  return { db, as, profiles };
}

beforeEach(() => jest.clearAllMocks());

describe('FR-02 & FR-03: Retired Directors (normal + overlapping HR/TL/CO/assignee/creator attributes) denied 403 across all business routes', () => {
  test('helper classification detects retired Directors cleanly', () => {
    expect(isRetiredDirectorRole('Operation Director')).toBe(true);
    expect(isRetiredDirectorRole('Creative Director')).toBe(true);
    expect(isRetiredDirectorRole('Head')).toBe(false);
    expect(isRetiredDirectorActor({ role: 'Operation Director', department: 'HR' })).toBe(true);
    expect(isInOrganizationalScope(profile('d', { role: 'Operation Director', department: 'HR' }) as any, profile('m', { department: 'PM' }) as any)).toBe(false);
    expect(isInOrganizationalScope(profile('d', { role: 'Creative Director', department: 'HR' }) as any, profile('d', { department: 'HR' }) as any)).toBe(false);
  });

  test.each(['op-dir', 'cr-dir', 'op-dir-hr-overlap', 'cr-dir-hr-overlap'])(
    '%s is denied 403 across all operational reads and mutations with zero DB writes',
    async (actorId) => {
      const { db, as } = setupWorld();
      const before = structuredClone(db.tables);

      const checks: Array<[string, Promise<request.Response>]> = [
        ['GET /api/tasks', as(actorId).get('/api/tasks')],
        ['GET /api/tasks?view=responsible', as(actorId).get('/api/tasks?view=responsible')],
        ['POST /api/tasks', as(actorId).post('/api/tasks', { title: 'Blocked', description: 'Blocked director task', taskHours: 1 })],
        ['PUT /api/tasks/task-pm-rej Pending', as(actorId).put('/api/tasks/task-pm-rej', { status: 'Pending' })],
        ['PUT /api/tasks/task-pm-rej Completed', as(actorId).put('/api/tasks/task-pm-rej', { status: 'Completed' })],
        ['PUT /api/tasks/task-dir-own Submitted', as(actorId).put('/api/tasks/task-dir-own', { status: 'Submitted', submissionLink: ['https://example.com/a'] })],
        ['PUT /api/tasks/task-dir-overlap Submitted', as(actorId).put('/api/tasks/task-dir-overlap', { status: 'Submitted', submissionLink: ['https://example.com/a'] })],
        ['PUT /api/tasks/task-dir-overlap/edit', as(actorId).put('/api/tasks/task-dir-overlap/edit', { title: 'Edited' })],
        ['DELETE /api/tasks/task-dir-overlap', as(actorId).delete('/api/tasks/task-dir-overlap')],
        ['GET /api/hours', as(actorId).get('/api/hours')],
        ['POST /api/hours self', as(actorId).post('/api/hours', { amount: 30, description: 'Self log attempt' })],
        ['POST /api/hours target', as(actorId).post('/api/hours', { amount: 30, description: 'Target log attempt', targetUserId: 'member-it' })],
        ['PUT /api/hours/log-it', as(actorId).put('/api/hours/log-it', { status: 'Approved' })],
        ['PUT /api/hours/log-dir-own', as(actorId).put('/api/hours/log-dir-own', { status: 'Approved' })],
        ['DELETE /api/hours/log-it', as(actorId).delete('/api/hours/log-it')],
        ['POST /api/hours/recalculate/sync', as(actorId).post('/api/hours/recalculate/sync', { userId: 'member-it' })],
        ['GET /api/users', as(actorId).get('/api/users')],
        ['GET /api/users?view=squad', as(actorId).get('/api/users?view=squad')],
        ['POST /api/users', as(actorId).post('/api/users', { name: 'Recruit', email: 'rec@enactus.com', password: 'Password1!', role: 'Member', department: 'IT', position: 'Member' })],
        ['DELETE /api/users/member-it', as(actorId).delete('/api/users/member-it')],
        ['POST /api/users/member-it/warning', as(actorId).post('/api/users/member-it/warning', { reason: 'Blocked' })],
        ['DELETE /api/users/member-it/warning/0', as(actorId).delete('/api/users/member-it/warning/0')],
        ['GET /api/users/warnings-insights', as(actorId).get('/api/users/warnings-insights')],
        ['GET /api/users/member-it/history', as(actorId).get('/api/users/member-it/history')],
        ['GET /api/users/self/history', as(actorId).get(`/api/users/${actorId}/history`)],
        ['GET /api/admin/stats', as(actorId).get('/api/admin/stats')],
        ['POST /api/admin/trigger-backup', as(actorId).post('/api/admin/trigger-backup')],
      ];

      for (const [label, promise] of checks) {
        const res = await promise;
        expect({ label, status: res.status }).toEqual({ label, status: 403 });
      }
      expect(db.writes).toEqual([]);
      expect(db.tables).toEqual(before);
      expect(db.auth.admin.createUser).not.toHaveBeenCalled();
      expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
    }
  );

  test.each(['Operation Director', 'Creative Director'])('new recruitment of retired role %s is rejected 403', async (retiredRole) => {
    const { db, as } = setupWorld();
    const res = await as('hr-head').post('/api/users', {
      name: 'New Director', email: 'new-dir@enactus.com', password: 'Password1!', role: retiredRole, department: 'General', position: 'Member',
    });
    expect(res.status).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });

  test.each(['op-dir', 'cr-dir'])('retired %s retains universal /auth/me, /leaderboard, and own /avatar self-service', async (actorId) => {
    const { as } = setupWorld();
    expect((await as(actorId).get('/api/auth/me')).status).toBe(200);
    const lb = await as(actorId).get('/api/users/leaderboard');
    expect(lb.status).toBe(200);
    expect(lb.body.currentUserRank).toBeNull();
    expect((await as(actorId).put('/api/users/avatar', { avatar: 'data:image/png;base64,abc' })).status).toBe(200);
    expect((await as(actorId).delete('/api/users/avatar', { avatar: null })).status).toBe(200);
  });
});

describe('FR-05 (MQA-048): Unauthorized foreign targetUserId on POST /api/hours fails closed 403 with zero DB writes while preserving legitimate self-hours', () => {
  test.each([
    ['Non-HR Head targeting foreign PM member', 'head-it', 'member-pm'],
    ['Non-HR Head targeting own-dept IT member', 'head-it', 'member-it'],
    ['Non-HR Head targeting uppercase foreign UUID', 'head-it', 'MEMBER-PM'],
    ['Non-HR Vice Head targeting foreign PM member', 'vice-it', 'member-pm'],
    ['Ordinary Member targeting another Member', 'member-it', 'member-pm'],
    ['Plain HR Member targeting another Member', 'member-hr-plain', 'member-it'],
    ['Test Visitor targeting real Member (cross-partition)', 'visitor-test', 'member-it'],
  ])('%s -> 403 with zero writes', async (_label, actorId, targetUserId) => {
    const { db, as } = setupWorld();
    const before = structuredClone(db.tables);
    const res = await as(actorId).post('/api/hours', {
      amount: 15,
      description: 'Unauthorized target hours',
      targetUserId,
    });
    expect(res.status).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.tables).toEqual(before);
  });

  test('Legitimate self-hours and authorized granters remain fully preserved', async () => {
    const { as } = setupWorld();
    // Ordinary Member self-submit (omitting targetUserId) -> 201 Pending
    const mSelf = await as('member-it').post('/api/hours', { amount: 30, description: 'Member self session' });
    expect(mSelf.status).toBe(201);
    expect(mSelf.body.status).toBe('Pending');
    expect(mSelf.body.user_id).toBe('member-it');

    // Plain HR Member explicit self-target (DEF-QA11-03) -> 201 Pending
    const hrSelf = await as('member-hr-plain').post('/api/hours', { amount: 30, description: 'HR plain self', targetUserId: 'member-hr-plain' });
    expect(hrSelf.status).toBe(201);
    expect(hrSelf.body.status).toBe('Pending');
    expect(hrSelf.body.user_id).toBe('member-hr-plain');

    // Confirmed HR Coordinator targeting assigned IT member -> 201 Approved
    const coGrant = await as('coord-it').post('/api/hours', { amount: 30, description: 'Coord grant', targetUserId: 'member-it' });
    expect(coGrant.status).toBe(201);
    expect(coGrant.body.status).toBe('Approved');
    expect(coGrant.body.user_id).toBe('member-it');

    // Canonical TL targeting assigned IT member -> 201 Approved
    const tlGrant = await as('tl-canon').post('/api/hours', { amount: 30, description: 'TL grant', targetUserId: 'member-it' });
    expect(tlGrant.status).toBe(201);
    expect(tlGrant.body.status).toBe('Approved');
    expect(tlGrant.body.user_id).toBe('member-it');

    // HR Head targeting HR member -> 201 Approved
    const hrHeadGrant = await as('hr-head').post('/api/hours', { amount: 30, description: 'HR Head grant', targetUserId: 'member-hr-plain' });
    expect(hrHeadGrant.status).toBe(201);
    expect(hrHeadGrant.body.status).toBe('Approved');
    expect(hrHeadGrant.body.user_id).toBe('member-hr-plain');
  });
});
