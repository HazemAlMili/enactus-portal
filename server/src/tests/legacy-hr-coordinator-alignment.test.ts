jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => ({
  markAuthenticatedForRateLimit: jest.fn(),
  authenticatedRequestLimiter: (_req: any, _res: any, next: any) => next(),
}));

import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import hourRoutes from '../routes/hourRoutes';
import userRoutes from '../routes/userRoutes';
import taskRoutes from '../routes/taskRoutes';
import {
  submitHours,
  updateHourStatus,
  deleteHourLog,
} from '../controllers/hourController';
import { addWarning, deleteWarning, deleteUser, getMemberHistory } from '../controllers/userController';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import {
  isCurrentHRCoordinatorActor,
  isEffectiveHRCoordinatorActor,
  isHRCoordinatorProfile,
  isLegacyHRCoordinatorActor,
  resolveCoordinatorDepartment,
} from '../lib/hrRecruitmentPolicy';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const seedWarning = (reason: string) => ({
  reason,
  date: '2026-11-20T00:00:00.000Z',
  issuer: 'HR Head',
});

function setupWorld() {
  const profiles = [
    // Current Coordinator (R4)
    profile('coord-current-it', {
      name: 'Current Coord IT',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'coord-current-it@enactus.com',
      warnings: [seedWarning('R4 warning')],
    }),
    // Legacy Coordinator R5a: role=HR + HR Coordinator title (non-prefixed email)
    profile('coord-legacy-title-it', {
      name: 'Legacy Coord Title IT',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'sarah.hr@enactus.com',
      warnings: [seedWarning('R5a warning')],
    }),
    // Legacy Coordinator R5a malformed: role=HR + bare "HR Coordinator" title (must fail closed)
    profile('coord-legacy-title-malformed', {
      name: 'Legacy Coord Malformed',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator',
      email: 'broken.coord@enactus.com',
    }),
    // Legacy Coordinator R5b: role=HR + hr-<dept>@ email prefix
    profile('coord-legacy-email-it', {
      name: 'Legacy Coord Email IT',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      title: null,
      email: 'hr-it@enactus.com',
      warnings: [seedWarning('R5b warning')],
    }),
    // Legacy Coordinator R5a stored in non-HR department (IT): role=HR + dept=IT + HR Coordinator title (FR-04 bypass test)
    profile('coord-legacy-dept-it', {
      name: 'Legacy Coord In IT Dept',
      role: 'HR',
      department: 'IT',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'hr-it-legacy@enactus.com',
      warnings: [seedWarning('R5a-nonHR warning')],
    }),
    // Conflicting R5a + R5b (title IT vs email hr-pm@ -> title IT takes precedence)
    profile('coord-legacy-conflict', {
      name: 'Legacy Coord Conflict',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'hr-pm@enactus.com',
    }),
    // Ambiguous Unscoped Generic HR (R7) — isolated residual policy control
    profile('hr-unscoped-generic', {
      name: 'Unscoped Generic HR',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      title: null,
      email: 'hr@enactus.com',
    }),
    // HR Team Leader (IT)
    profile('tl-it', {
      name: 'TL IT',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT'],
      email: 'tl-it@enactus.com',
    }),
    // HR Leadership (Head & Vice Head)
    profile('hr-head', { name: 'HR Head', role: 'Head', department: 'HR', position: 'Member', email: 'hr-head@enactus.com' }),
    profile('hr-vice', { name: 'HR Vice', role: 'Vice Head', department: 'HR', position: 'Member', email: 'hr-vice@enactus.com' }),
    // Ordinary Members across departments
    profile('it-member', {
      name: 'IT Member',
      role: 'Member',
      department: 'IT',
      position: 'Member',
      email: 'it-member@enactus.com',
      warnings: [seedWarning('IT member warning')],
      hours_approved: 60,
      points: 10,
    }),
    profile('mkt-member', {
      name: 'Marketing Member',
      role: 'Member',
      department: 'Marketing',
      position: 'Member',
      email: 'mkt-member@enactus.com',
      warnings: [seedWarning('MKT member warning')],
      hours_approved: 60,
      points: 10,
    }),
    profile('hr-member', {
      name: 'HR Member',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      email: 'hr-member@enactus.com',
      warnings: [seedWarning('HR member warning')],
      hours_approved: 60,
      points: 10,
    }),
    // Executives & Observer
    profile('gp', { name: 'GP', role: 'General President', department: 'PM', position: 'Member', email: 'gp@enactus.com' }),
    profile('vp', { name: 'VP', role: 'Vice President', department: 'PM', position: 'Member', email: 'vp@enactus.com' }),
    profile('super-admin', { name: 'Super Admin', role: 'super_admin', department: 'General', position: 'Member', email: 'sa@enactus.com' }),
    // Test partition member
    profile('test-it-member', { name: 'Test IT', role: 'Member', department: 'IT', position: 'Member', is_test: true, email: 'test-it@enactus.com' }),
  ];

  const byId = (id: string) => profiles.find((p) => p.id === id)!;

  const hour_logs = [
    { id: 'log-it-pending', user_id: 'it-member', amount: 30, description: 'IT pending', status: 'Pending', is_test: false, created_at: '2026-11-26T10:00:00Z', user: byId('it-member') },
    { id: 'log-it-approved', user_id: 'it-member', amount: 60, description: 'IT approved', status: 'Approved', is_test: false, created_at: '2026-11-26T10:01:00Z', user: byId('it-member') },
    { id: 'log-mkt-pending', user_id: 'mkt-member', amount: 45, description: 'MKT pending', status: 'Pending', is_test: false, created_at: '2026-11-26T10:02:00Z', user: byId('mkt-member') },
    { id: 'log-hr-member', user_id: 'hr-member', amount: 40, description: 'HR member log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:03:00Z', user: byId('hr-member') },
    { id: 'log-coord-r4', user_id: 'coord-current-it', amount: 30, description: 'R4 own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:04:00Z', user: byId('coord-current-it') },
    { id: 'log-coord-r5a', user_id: 'coord-legacy-title-it', amount: 30, description: 'R5a own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:05:00Z', user: byId('coord-legacy-title-it') },
    { id: 'log-coord-r5b', user_id: 'coord-legacy-email-it', amount: 30, description: 'R5b own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:06:00Z', user: byId('coord-legacy-email-it') },
    { id: 'log-coord-r5c', user_id: 'coord-legacy-dept-it', amount: 30, description: 'R5c own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:07:00Z', user: byId('coord-legacy-dept-it') },
    { id: 'log-coord-malformed', user_id: 'coord-legacy-title-malformed', amount: 30, description: 'Malformed own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:08:00Z', user: byId('coord-legacy-title-malformed') },
    { id: 'log-test-it', user_id: 'test-it-member', amount: 60, description: 'Test IT log', status: 'Approved', is_test: true, created_at: '2026-11-26T10:09:00Z', user: byId('test-it-member') },
  ];

  const tasks = [
    { id: 'task-it', title: 'IT Mission', description: 'IT mission desc', department: 'IT', status: 'Completed', assigned_to: 'it-member', assigned_by: 'coord-legacy-title-it', task_hours: 1.3, is_test: false },
    { id: 'task-mkt', title: 'MKT Mission', description: 'MKT mission desc', department: 'Marketing', status: 'Pending', assigned_to: 'mkt-member', assigned_by: 'hr-head', task_hours: 1.0, is_test: false },
    { id: 'task-hr', title: 'HR Mission', description: 'HR mission desc', department: 'HR', status: 'Pending', assigned_to: 'hr-member', assigned_by: 'hr-head', task_hours: 1.0, is_test: false },
  ];

  const db = mockSupabase({ profiles, hour_logs, tasks });
  const origRpc = db.rpc;
  db.rpc = jest.fn(async (name: string, params: any) => {
    if (name === 'recalculate_hours_atomic') {
      return { data: { message: 'User profile synchronized successfully', totalHours: 60, tasksCompleted: 0, totalPoints: 10 }, error: null };
    }
    return origRpc(name, params);
  });
  db.auth.getUser.mockImplementation(async (...args: any[]) => {
    const id = args[0];
    return profiles.some((p) => p.id === id)
      ? { data: { user: { id } }, error: null }
      : { data: { user: null as any }, error: { message: 'Invalid token' } as any };
  });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);

  const app = express();
  app.use(express.json());
  app.use('/api/hours', hourRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/tasks', taskRoutes);

  const as = (id: string) => ({
    get: (url: string) => request(app).get(url).auth(id, { type: 'bearer' }),
    post: (url: string, body: any) => request(app).post(url).auth(id, { type: 'bearer' }).send(body),
    put: (url: string, body: any) => request(app).put(url).auth(id, { type: 'bearer' }).send(body),
    delete: (url: string) => request(app).delete(url).auth(id, { type: 'bearer' }),
  });

  return { db, app, as, byId };
}

beforeEach(() => jest.clearAllMocks());

describe('FR-02: Canonical and Legacy Coordinator Classification & Precedence', () => {
  test('classifies R4 current and R5a/R5b legacy Coordinators with deterministic department resolution', () => {
    const r4 = { role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', email: 'c@enactus.com' };
    const r5a = { role: 'HR', department: 'HR', position: 'Member', title: 'HR Coordinator - PR', email: 'sarah@enactus.com' };
    const r5aMalformed = { role: 'HR', department: 'HR', position: 'Member', title: 'HR Coordinator', email: 'bad@enactus.com' };
    const r5b = { role: 'HR', department: 'HR', position: 'Member', title: null, email: 'hr-multimedia@enactus.com' };
    const r5bNonHrDept = { role: 'HR', department: 'IT', position: 'Member', title: null, email: 'hr-it@enactus.com' };
    const conflict = { role: 'HR', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', email: 'hr-pm@enactus.com' };

    expect(isCurrentHRCoordinatorActor(r4)).toBe(true);
    expect(isLegacyHRCoordinatorActor(r4)).toBe(false);
    expect(resolveCoordinatorDepartment(r4)).toBe('IT');

    expect(isLegacyHRCoordinatorActor(r5a)).toBe(true);
    expect(resolveCoordinatorDepartment(r5a)).toBe('PR-FR');

    expect(isLegacyHRCoordinatorActor(r5aMalformed)).toBe(true);
    expect(resolveCoordinatorDepartment(r5aMalformed)).toBeNull();

    expect(isLegacyHRCoordinatorActor(r5b)).toBe(true);
    expect(resolveCoordinatorDepartment(r5b)).toBe('Multi-Media');

    expect(isLegacyHRCoordinatorActor(r5bNonHrDept)).toBe(true);
    expect(resolveCoordinatorDepartment(r5bNonHrDept)).toBe('IT');

    expect(isLegacyHRCoordinatorActor(conflict)).toBe(true);
    expect(resolveCoordinatorDepartment(conflict)).toBe('IT');
  });

  test('never classifies HR leadership, executives, Directors, observer super_admin, active TL, or unscoped/unmarked role=HR as Coordinators', () => {
    const nonCoordinators = [
      { role: 'Head', department: 'HR', title: 'HR Coordinator - IT', email: 'hr-it@enactus.com' },
      { role: 'Vice Head', department: 'HR', title: 'HR Coordinator - IT', email: 'hr-it@enactus.com' },
      { role: 'General President', department: 'HR', title: 'HR Coordinator - IT', email: 'hr-it@enactus.com' },
      { role: 'Vice President', department: 'HR', title: 'HR Coordinator - IT', email: 'hr-it@enactus.com' },
      { role: 'super_admin', department: 'HR', title: 'HR Coordinator - IT', email: 'hr-it@enactus.com' },
      { role: 'Operation Director', department: 'PM', title: 'HR Coordinator - IT' },
      { role: 'Creative Director', department: 'Marketing', title: 'HR Coordinator - IT' },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['Marketing'], title: 'HR Coordinator - IT' },
      { role: 'HR', department: 'HR', position: 'Member', title: null, email: 'hr@enactus.com' },
      { role: 'HR', department: 'IT', position: 'Member', title: null, email: 'unmarked@enactus.com' },
      { role: 'Member', department: 'IT', position: 'Member', title: 'HR Coordinator - IT' },
    ];
    for (const actor of nonCoordinators) {
      expect(isEffectiveHRCoordinatorActor(actor)).toBe(false);
      expect(resolveCoordinatorDepartment(actor)).toBeNull();
    }
    expect(isHRCoordinatorProfile({ role: 'HR', department: 'IT', title: 'HR Coordinator - IT' })).toBe(true);
    expect(isHRCoordinatorProfile({ role: 'HR', department: 'IT', email: 'hr-it@enactus.com' })).toBe(true);
    expect(isHRCoordinatorProfile({ role: 'HR', department: 'HR', email: 'hr@enactus.com' })).toBe(true);
    expect(isHRCoordinatorProfile({ role: 'Member', department: 'IT' })).toBe(false);
  });
});

const legacyItCoordinators = [
  ['R4 current', 'coord-current-it', 'log-coord-r4'],
  ['R5a legacy title', 'coord-legacy-title-it', 'log-coord-r5a'],
  ['R5b legacy hr-it@ email', 'coord-legacy-email-it', 'log-coord-r5b'],
  ['R5c legacy non-HR dept', 'coord-legacy-dept-it', 'log-coord-r5c'],
  ['R5a+R5b conflict (title IT wins)', 'coord-legacy-conflict', null],
] as const;

describe('FR-03: Legacy HR Coordinator Hours Alignment (GAP-HRS-04 confirmed Coordinators)', () => {
  test.each(legacyItCoordinators)('%s: GET /api/hours sees ONLY IT + self (never Marketing, HR, or forged ?department=Marketing)', async (_label, actorId, ownLogId) => {
    const { as } = setupWorld();
    for (const url of ['/api/hours', '/api/hours?department=Marketing', '/api/hours?department=HR', '/api/hours?department=All']) {
      const res = await as(actorId).get(url);
      expect(res.status).toBe(200);
      const ids = res.body.map((l: any) => l.id).sort();
      expect(ids).toContain('log-it-pending');
      expect(ids).toContain('log-it-approved');
      if (ownLogId) expect(ids).toContain(ownLogId);
      expect(ids).not.toContain('log-mkt-pending');
      expect(ids).not.toContain('log-hr-member');
      expect(ids).not.toContain('log-test-it');
    }
  });

  test('R5a malformed bare "HR Coordinator" title fails closed to self-only on GET /api/hours and denies foreign grants', async () => {
    const { as, db } = setupWorld();
    const res = await as('coord-legacy-title-malformed').get('/api/hours');
    expect(res.status).toBe(200);
    expect(res.body.map((l: any) => l.id)).toEqual(['log-coord-malformed']);

    expect((await as('coord-legacy-title-malformed').post('/api/hours', { amount: 30, description: 'Foreign grant', targetUserId: 'it-member' })).status).toBe(403);
    expect(db.writes).toEqual([]);
  });

  test.each(legacyItCoordinators)('%s: POST/PUT/DELETE hours allowed for IT Member, denied 403 for Marketing & HR; recalculate DENIED 403', async (_label, actorId) => {
    // Positive control: IT Member grant, approve, delete succeed
    {
      const { as } = setupWorld();
      expect((await as(actorId).post('/api/hours', { amount: 30, description: 'IT grant ok', targetUserId: 'it-member' })).status).toBe(201);
      expect((await as(actorId).put('/api/hours/log-it-pending', { status: 'Approved' })).status).toBe(200);
      expect((await as(actorId).delete('/api/hours/log-it-approved')).status).toBe(200);
    }

    // Negative security checks: foreign Marketing, HR Member, and recalculate ALL denied 403
    {
      const { as, db } = setupWorld();
      const before = structuredClone(db.tables);
      expect((await as(actorId).post('/api/hours', { amount: 30, description: 'Foreign MKT', targetUserId: 'mkt-member' })).status).toBe(403);
      expect((await as(actorId).post('/api/hours', { amount: 30, description: 'Foreign HR', targetUserId: 'hr-member' })).status).toBe(403);
      expect((await as(actorId).put('/api/hours/log-mkt-pending', { status: 'Approved' })).status).toBe(403);
      expect((await as(actorId).put('/api/hours/log-hr-member', { status: 'Approved' })).status).toBe(403);
      expect((await as(actorId).delete('/api/hours/log-mkt-pending')).status).toBe(403);
      expect((await as(actorId).delete('/api/hours/log-hr-member')).status).toBe(403);
      expect((await as(actorId).post('/api/hours/recalculate/sync', { userId: 'it-member' })).status).toBe(403);
      expect(db.writes).toEqual([]);
      expect(db.rpc).not.toHaveBeenCalled();
      expect(db.tables).toEqual(before);
    }
  });
});

describe('FR-04: Team Leader Isolation Cannot Be Bypassed via Legacy role=HR Coordinators (incl non-HR dept R5c)', () => {
  const coordinatorTargets = [
    ['R4 current', 'coord-current-it', 'log-coord-r4'],
    ['R5a legacy title', 'coord-legacy-title-it', 'log-coord-r5a'],
    ['R5b legacy email', 'coord-legacy-email-it', 'log-coord-r5b'],
    ['R5c legacy dept=IT', 'coord-legacy-dept-it', 'log-coord-r5c'],
  ] as const;

  test.each(coordinatorTargets)('TL [IT] is isolated from %s across organizationalScope, Hours, Warnings, History, and DeleteUser', async (_label, targetId, targetLogId) => {
    const { db, byId } = setupWorld();
    const tl = byId('tl-it');
    const target = byId(targetId);
    const before = structuredClone(db.tables);

    expect(isInOrganizationalScope(tl as any, target as any)).toBe(false);
    expect((await invoke(submitHours, tl, { amount: 30, description: 'TL bypass', targetUserId: targetId })).statusCode).toBe(403);
    expect((await invoke(updateHourStatus, tl, { status: 'Approved' }, { id: targetLogId })).statusCode).toBe(403);
    expect((await invoke(deleteHourLog, tl, {}, { id: targetLogId })).statusCode).toBe(403);
    expect([400, 403]).toContain((await invoke(addWarning, tl, { reason: 'TL warn bypass' }, { id: targetId })).statusCode);
    expect((await invoke(deleteWarning, tl, {}, { id: targetId, index: '0' })).statusCode).toBe(403);
    expect((await invoke(getMemberHistory, tl, {}, { id: targetId })).statusCode).toBe(403);
    expect((await invoke(deleteUser, tl, {}, { id: targetId })).statusCode).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.tables).toEqual(before);
  });

  test('TL [IT] GET /api/users excludes R5c legacy role=HR coordinator in IT while retaining IT Member', async () => {
    const { as } = setupWorld();
    const res = await as('tl-it').get('/api/users');
    expect(res.status).toBe(200);
    const ids = res.body.map((u: any) => u.id);
    expect(ids).toContain('it-member');
    expect(ids).not.toContain('coord-legacy-dept-it');
    expect(ids).not.toContain('coord-current-it');
    expect(ids).not.toContain('coord-legacy-title-it');
    expect(ids).not.toContain('coord-legacy-email-it');
  });
});

describe('FR-05: HR Head and HR Vice Head Identical Oversight of Current & Legacy HR Coordinators', () => {
  test.each([
    ['R4 current', 'coord-current-it', 'log-coord-r4'],
    ['R5a legacy title', 'coord-legacy-title-it', 'log-coord-r5a'],
    ['R5b legacy email', 'coord-legacy-email-it', 'log-coord-r5b'],
  ])('HR Head and HR Vice Head have identical outcomes managing %s', async (_label, targetId, targetLogId) => {
    const runFor = async (leaderId: string) => {
      const { as } = setupWorld();
      const hours = await as(leaderId).get('/api/hours');
      const grant = await as(leaderId).post('/api/hours', { amount: 25, description: 'Oversight grant', targetUserId: targetId });
      const approve = await as(leaderId).put(`/api/hours/${targetLogId}`, { status: 'Approved' });
      const delLog = await as(leaderId).delete(`/api/hours/${targetLogId}`);
      const recalc = await as(leaderId).post('/api/hours/recalculate/sync', { userId: targetId });
      const hist = await as(leaderId).get(`/api/users/${targetId}/history`);
      const delWarn = await as(leaderId).delete(`/api/users/${targetId}/warning/0`);
      const delUser = await as(leaderId).delete(`/api/users/${targetId}`);
      return {
        seesLog: hours.body.some((l: any) => l.id === targetLogId),
        grant: grant.status,
        approve: approve.status,
        delLog: delLog.status,
        recalc: recalc.status,
        hist: hist.status,
        delWarn: delWarn.status,
        delUser: delUser.status,
      };
    };

    const headOut = await runFor('hr-head');
    const viceOut = await runFor('hr-vice');
    expect(headOut).toEqual(viceOut);
    expect(headOut).toEqual({
      seesLog: true,
      grant: 201,
      approve: 200,
      delLog: 200,
      recalc: 200,
      hist: 200,
      delWarn: 200,
      delUser: 200,
    });
  });
});

describe('FR-06: Confirmed Legacy Coordinator Parity Across Users, Warnings, History, Recruitment & Missions', () => {
  test.each([
    ['R4 current', 'coord-current-it'],
    ['R5a legacy title', 'coord-legacy-title-it'],
    ['R5b legacy hr-it@ email', 'coord-legacy-email-it'],
  ])('%s: Warnings, History, DeleteUser, and Recruitment strictly scoped to IT (denied on Marketing & HR)', async (_label, actorId) => {
    // Positive controls on IT Member
    {
      const { as } = setupWorld();
      expect((await as(actorId).post('/api/users/it-member/warning', { reason: 'IT conduct' })).status).toBe(200);
      expect((await as(actorId).delete('/api/users/it-member/warning/0')).status).toBe(200);
      expect((await as(actorId).get('/api/users/it-member/history')).status).toBe(200);
      expect((await as(actorId).post('/api/users', {
        name: 'New IT Recruit',
        email: `recruit-${actorId}@enactus.com`,
        password: 'fixture-password',
        role: 'Member',
        department: 'IT',
        position: 'Member',
      })).status).toBe(201);
    }

    // Negative controls on Marketing & HR
    {
      const { as, db } = setupWorld();
      const before = structuredClone(db.tables);
      expect((await as(actorId).post('/api/users/mkt-member/warning', { reason: 'Foreign warn' })).status).toBe(403);
      expect((await as(actorId).post('/api/users/hr-member/warning', { reason: 'HR warn' })).status).toBe(403);
      expect((await as(actorId).delete('/api/users/mkt-member/warning/0')).status).toBe(403);
      expect((await as(actorId).delete('/api/users/hr-member/warning/0')).status).toBe(403);
      expect((await as(actorId).get('/api/users/mkt-member/history')).status).toBe(403);
      expect((await as(actorId).get('/api/users/hr-member/history')).status).toBe(403);
      expect((await as(actorId).delete('/api/users/mkt-member')).status).toBe(403);
      expect((await as(actorId).delete('/api/users/hr-member')).status).toBe(403);
      expect((await as(actorId).post('/api/users', {
        name: 'Foreign MKT Recruit',
        email: `foreign-${actorId}@enactus.com`,
        password: 'fixture-password',
        role: 'Member',
        department: 'Marketing',
        position: 'Member',
      })).status).toBe(403);
      expect(db.writes).toEqual([]);
      expect(db.tables).toEqual(before);
    }
  });

  test.each(legacyItCoordinators)('%s: Supervised Department Missions are strictly view-only (403 on create/update/reopen/edit/delete); personal HR missions can be submitted and recalled', async (_label, actorId) => {
    const { as, db } = setupWorld();
    const before = structuredClone(db.tables);

    // Default /api/tasks returns legitimate HR personal assignments only (never IT department missions assigned to other members)
    const personalList = await as(actorId).get('/api/tasks');
    expect(personalList.status).toBe(200);
    expect(personalList.body).toEqual([]);

    // Supervised department view (?view=responsible) returns strictly IT department missions
    const responsibleList = await as(actorId).get('/api/tasks?view=responsible');
    expect(responsibleList.status).toBe(200);
    expect(responsibleList.body.map((t: any) => t.id)).toEqual(['task-it']);

    expect((await as(actorId).post('/api/tasks', { title: 'Blocked', description: 'Blocked coordinator mission', taskHours: 1 })).status).toBe(403);
    expect((await as(actorId).put('/api/tasks/task-it', { status: 'Pending' })).status).toBe(403);
    expect((await as(actorId).put('/api/tasks/task-it', { status: 'Completed' })).status).toBe(403);
    expect((await as(actorId).put('/api/tasks/task-it/edit', { title: 'Edited' })).status).toBe(403);
    expect((await as(actorId).delete('/api/tasks/task-it')).status).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.tables).toEqual(before);

    // Legitimate HR personal mission assigned to this Coordinator can be viewed, submitted, and recalled
    db.tables.tasks.push({
      id: `task-hr-${actorId}`,
      title: 'HR Coord Personal Mission',
      description: 'Direct HR assignment for legacy coordinator.',
      department: 'HR',
      status: 'Pending',
      assigned_to: actorId,
      assigned_by: 'hr-head',
      task_hours: 1,
      is_test: false,
    });
    const ownList = await as(actorId).get('/api/tasks');
    expect(ownList.status).toBe(200);
    expect(ownList.body.map((t: any) => t.id)).toEqual([`task-hr-${actorId}`]);
    expect((await as(actorId).put(`/api/tasks/task-hr-${actorId}`, { status: 'Submitted', submissionLink: ['https://example.com/co-work'] })).status).toBe(200);
    expect((await as(actorId).put(`/api/tasks/task-hr-${actorId}`, { status: 'Pending' })).status).toBe(200);
  });

  test('R5a and R5c GET /api/users are scoped strictly to IT + self (never org-wide); malformed R5a fails closed to self', async () => {
    const { as } = setupWorld();
    for (const actorId of ['coord-legacy-title-it', 'coord-legacy-dept-it', 'coord-legacy-conflict']) {
      const res = await as(actorId).get('/api/users');
      expect(res.status).toBe(200);
      const ids = res.body.map((u: any) => u.id);
      expect(ids).toContain('it-member');
      expect(ids).toContain(actorId);
      expect(ids).not.toContain('mkt-member');
      expect(ids).not.toContain('hr-member');
    }

    const malformed = await as('coord-legacy-title-malformed').get('/api/users');
    expect(malformed.status).toBe(200);
    expect(malformed.body.map((u: any) => u.id)).toEqual(['coord-legacy-title-malformed']);
  });

  test('Ambiguous unscoped generic role=HR (R7: hr@enactus.com, dept=HR, no title) is restricted under FIX-10 least-privilege policy', async () => {
    const { as, db } = setupWorld();
    const hours = await as('hr-unscoped-generic').get('/api/hours');
    expect(hours.status).toBe(200);
    expect(hours.body).toEqual([]);
    expect((await as('hr-unscoped-generic').post('/api/hours/recalculate/sync', { userId: 'it-member' })).status).toBe(403);
    expect((await as('hr-unscoped-generic').post('/api/users/mkt-member/warning', { reason: 'Restricted R7' })).status).toBe(403);
    expect(db.writes).toEqual([]);
  });
});
