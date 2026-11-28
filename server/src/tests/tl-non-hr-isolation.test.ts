jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => ({
  markAuthenticatedForRateLimit: jest.fn(),
  authenticatedRequestLimiter: (_req: any, _res: any, next: any) => next(),
}));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import userRoutes from '../routes/userRoutes';
import {
  effectiveTeamLeaderDepartments,
  hrAppointmentError,
  validateTeamLeaderResponsibilities,
} from '../lib/hrRecruitmentPolicy';
import { createUserSchema, validate } from '../lib/validation';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import {
  addWarning,
  createUser,
  deleteUser,
  deleteWarning,
  getMemberHistory,
  getUsers,
  getWarningsInsights,
} from '../controllers/userController';
import {
  deleteHourLog,
  getHours,
  recalculateUserHours,
  submitHours,
  updateHourStatus,
} from '../controllers/hourController';
import { deleteTask, editTask, getTasks, createTask } from '../controllers/taskController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const seedWarning = (reason = 'Existing warning') => ({
  reason,
  date: '2026-11-20T00:00:00.000Z',
  issuer: 'HR Head',
});

const baseRecruitPayload = {
  name: 'Synthetic TL Candidate',
  email: 'tl-candidate@enactus.com',
  password: 'fixture-only-password',
  role: 'Member',
  department: 'HR',
  position: 'Team Leader',
};

function setupWorld() {
  const profiles = [
    profile('hr-head', { name: 'HR Head', role: 'Head', department: 'HR', position: 'Member', responsible_departments: [] }),
    profile('hr-vice', { name: 'HR Vice Head', role: 'Vice Head', department: 'HR', position: 'Member', responsible_departments: [] }),
    profile('super-admin', { name: 'Root', role: 'super_admin', department: 'General', position: 'Member' }),
    profile('tl-it-pm', { name: 'TL IT PM', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['IT', 'PM'] }),
    profile('tl-legacy-hr', { name: 'TL Legacy HR', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['HR'] }),
    profile('tl-legacy-hr-lower', { name: 'TL Legacy hr', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: [' hr '] }),
    profile('tl-legacy-mixed', { name: 'TL Legacy Mixed', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['HR', 'IT'] }),
    profile('hr-coord-it', { name: 'HR Coord IT', role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', warnings: [seedWarning('Coord IT warning')] }),
    profile('hr-coord-pm', { name: 'HR Coord PM', role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - PM', warnings: [seedWarning('Coord PM warning')] }),
    profile('hr-member', { name: 'HR Member', role: 'Member', department: 'HR', position: 'Member', warnings: [seedWarning('HR member warning')] }),
    profile('it-member', { name: 'IT Member', role: 'Member', department: 'IT', position: 'Member', warnings: [seedWarning('IT member warning')] }),
    profile('pm-member', { name: 'PM Member', role: 'Member', department: 'PM', position: 'Member', warnings: [seedWarning('PM member warning')] }),
    profile('mkt-member', { name: 'Marketing Member', role: 'Member', department: 'Marketing', position: 'Member', warnings: [seedWarning('MKT warning')] }),
    profile('test-hr-coord', { name: 'Test HR Coord', role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', is_test: true, warnings: [seedWarning('Test coord')] }),
  ];

  const byId = (id: string) => profiles.find((p) => p.id === id)!;

  const hour_logs = [
    { id: 'log-it', user_id: 'it-member', amount: 60, description: 'IT session', status: 'Pending', is_test: false, created_at: '2026-11-26T10:00:00Z', user: byId('it-member') },
    { id: 'log-pm', user_id: 'pm-member', amount: 45, description: 'PM session', status: 'Pending', is_test: false, created_at: '2026-11-26T10:01:00Z', user: byId('pm-member') },
    { id: 'log-coord-it', user_id: 'hr-coord-it', amount: 55, description: 'Coord IT session', status: 'Pending', is_test: false, created_at: '2026-11-26T10:02:00Z', user: byId('hr-coord-it') },
    { id: 'log-coord-pm', user_id: 'hr-coord-pm', amount: 35, description: 'Coord PM session', status: 'Pending', is_test: false, created_at: '2026-11-26T10:03:00Z', user: byId('hr-coord-pm') },
    { id: 'log-hr', user_id: 'hr-member', amount: 40, description: 'HR member session', status: 'Pending', is_test: false, created_at: '2026-11-26T10:04:00Z', user: byId('hr-member') },
    { id: 'log-tl', user_id: 'tl-legacy-hr', amount: 30, description: 'TL own session', status: 'Approved', is_test: false, created_at: '2026-11-26T10:05:00Z', user: byId('tl-legacy-hr') },
  ];

  const tasks = [
    { id: 'task-hr', title: 'HR Mission', description: 'HR mission desc', status: 'Pending', department: 'HR', assigned_to: 'hr-coord-it', assigned_by: 'hr-head', is_test: false, task_hours: 1, task_group_id: null },
    { id: 'task-it', title: 'IT Mission', description: 'IT mission desc', status: 'Pending', department: 'IT', assigned_to: 'it-member', assigned_by: 'hr-head', is_test: false, task_hours: 1, task_group_id: null },
  ];

  const db = mockSupabase({ profiles, hour_logs, tasks });
  const origRpc = db.rpc;
  db.rpc = jest.fn((name: string, params: any) => {
    if (name === 'recalculate_hours_atomic') {
      return Promise.resolve({ data: { userId: params.p_user_id, hoursApproved: 55, points: 9 }, error: null });
    }
    return origRpc(name, params);
  });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return { db, byId: (id: string) => db.tables.profiles.find((p) => p.id === id)! };
}

beforeEach(() => jest.clearAllMocks());

describe('ENACTUS-PORTAL-FIX-2026-11-27-07: Non-HR Team Leader Responsibilities, Coordinator Isolation & Head/Vice Parity', () => {
  describe('FR-02 & FR-03: Strict assignment validation for Team Leader responsibility lists', () => {
    test.each([
      [['IT', 'PM']],
      [['Marketing', 'Organization']],
      [['IT', 'PM', 'PR-FR']],
      [['Multi-Media', 'Presentation']],
    ])('accepts valid non-HR responsibility list %j', (list) => {
      expect(validateTeamLeaderResponsibilities(list)).toBeNull();
      expect(hrAppointmentError({ position: 'Team Leader', responsibleDepartments: list })).toBeNull();
      expect(validate(createUserSchema, { ...baseRecruitPayload, responsibleDepartments: list }).success).toBe(true);
    });

    test.each([
      ['HR-only', ['HR']],
      ['mixed IT + HR', ['IT', 'HR']],
      ['mixed PM + HR', ['PM', 'HR']],
      ['lowercase hr', ['hr']],
      ['whitespace-padded HR', [' HR ']],
      ['mixed lowercase hr', ['IT', ' hr ']],
      ['empty array', []],
      ['null', null],
      ['undefined', undefined],
      ['duplicate IT', ['IT', 'IT']],
      ['alias duplicate PR + FR', ['PR', 'FR']],
      ['alias duplicate PR + PR-FR', ['PR', 'PR-FR']],
      ['unsupported Logistics', ['Logistics']],
      ['unsupported Finance', ['Finance']],
      ['whitespace-padded IT', [' IT ']],
      ['lowercase it', ['it']],
    ])('rejects invalid responsibility list (%s: %j)', (_label, list) => {
      expect(validateTeamLeaderResponsibilities(list)).not.toBeNull();
      expect(hrAppointmentError({ position: 'Team Leader', responsibleDepartments: list })).not.toBeNull();
    });

    test('createUserSchema rejects HR and hr variants at Zod validation boundary', () => {
      for (const bad of [['HR'], ['IT', 'HR'], ['hr'], [' HR ']]) {
        expect(validate(createUserSchema, { ...baseRecruitPayload, responsibleDepartments: bad }).success).toBe(false);
      }
    });

    test.each(['Head', 'Vice Head'])('POST /api/users by HR %s accepts valid non-HR TL and rejects HR / duplicate / invalid lists without persistence', async (role) => {
      const { db } = setupWorld();
      const actorId = role === 'Head' ? 'hr-head' : 'hr-vice';
      (db.auth.getUser as jest.Mock).mockResolvedValue({ data: { user: { id: actorId } }, error: null });
      const app = express();
      app.use(express.json());
      app.use('/api/users', userRoutes);

      // Invalid payloads rejected with 400 and zero DB/Auth side effects
      for (const bad of [['HR'], ['IT', 'HR'], ['PM', 'HR'], ['hr'], [' HR '], [], ['IT', 'IT'], ['PR', 'FR'], ['PR', 'PR-FR'], ['Logistics']]) {
        const res = await request(app)
          .post('/api/users')
          .auth('token', { type: 'bearer' })
          .send({ ...baseRecruitPayload, responsibleDepartments: bad });
        expect(res.status).toBe(400);
      }
      expect(db.writes).toEqual([]);
      expect(db.auth.admin.createUser).not.toHaveBeenCalled();

      // Valid non-HR assignment persists cleanly with department=HR and non-HR responsible_departments
      const ok = await request(app)
        .post('/api/users')
        .auth('token', { type: 'bearer' })
        .send({ ...baseRecruitPayload, email: `tl-${role.toLowerCase().replace(' ', '')}@enactus.com`, responsibleDepartments: ['IT', 'PM'] });
      expect(ok.status).toBe(201);
      const saved = db.tables.profiles.find((p) => p.id === ok.body.id);
      expect(saved).toMatchObject({ role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['IT', 'PM'] });
    });

    test('createUser rejects HR responsibility lists even when called directly with non-observer payload', async () => {
      const { db, byId } = setupWorld();
      // HR Head direct controller call with mixed IT + HR -> 400, zero writes
      const res = await invoke(createUser, byId('hr-head'), { ...baseRecruitPayload, responsibleDepartments: ['IT', 'HR'] });
      expect(res.statusCode).toBe(400);
      expect(db.writes).toEqual([]);
      expect(db.auth.admin.createUser).not.toHaveBeenCalled();
    });
  });

  describe('FR-04: Runtime protection against legacy invalid HR responsibility entries', () => {
    test('effectiveTeamLeaderDepartments strips HR variants and preserves valid non-HR departments', () => {
      expect(effectiveTeamLeaderDepartments(['HR'])).toEqual([]);
      expect(effectiveTeamLeaderDepartments([' hr ', 'HR', 'General'])).toEqual([]);
      expect(effectiveTeamLeaderDepartments(['HR', 'IT'])).toEqual(['IT']);
      expect(effectiveTeamLeaderDepartments([' hr ', 'IT', 'PR', 'FR'])).toEqual(['IT', 'PR-FR']);
    });

    test('organizationalScope strips legacy HR and blocks HR Member & HR Coordinator targets for Team Leaders', () => {
      const { byId } = setupWorld();
      for (const tlId of ['tl-it-pm', 'tl-legacy-hr', 'tl-legacy-hr-lower', 'tl-legacy-mixed']) {
        expect(isInOrganizationalScope(byId(tlId) as any, byId('hr-member') as any)).toBe(false);
        expect(isInOrganizationalScope(byId(tlId) as any, byId('hr-coord-it') as any)).toBe(false);
        expect(isInOrganizationalScope(byId(tlId) as any, byId('hr-coord-pm') as any)).toBe(false);
      }
      // Valid non-HR scope preserved for mixed legacy ['HR', 'IT']
      expect(isInOrganizationalScope(byId('tl-legacy-mixed') as any, byId('it-member') as any)).toBe(true);
      expect(isInOrganizationalScope(byId('tl-legacy-hr') as any, byId('it-member') as any)).toBe(false);
    });

    test('getUsers strips legacy HR from TL scope (mixed -> IT only; HR-only -> self only)', async () => {
      const { byId } = setupWorld();
      const mixedRes = await invoke(getUsers, byId('tl-legacy-mixed'));
      expect(mixedRes.statusCode).toBe(200);
      expect(mixedRes.body.map((u: any) => u.id)).toEqual(['it-member']);

      const hrOnlyRes = await invoke(getUsers, byId('tl-legacy-hr'));
      expect(hrOnlyRes.statusCode).toBe(200);
      expect(hrOnlyRes.body.map((u: any) => u.id)).toEqual(['tl-legacy-hr']);
    });

    test('getTasks, editTask, and deleteTask strip legacy HR from Team Leader Mission authority', async () => {
      const { db, byId } = setupWorld();
      const req: any = { user: byId('tl-legacy-mixed'), query: { view: 'responsible' } };
      const res: any = { statusCode: 200, body: null, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
      await getTasks(req, res);
      expect(res.statusCode).toBe(200);
      expect(res.body.map((t: any) => t.id)).toEqual(['task-it']);

      expect((await invoke(editTask, byId('tl-legacy-mixed'), { title: 'Tamper HR' }, { id: 'task-hr' })).statusCode).toBe(403);
      expect((await invoke(deleteTask, byId('tl-legacy-mixed'), {}, { id: 'task-hr' })).statusCode).toBe(403);
      expect((await invoke(editTask, byId('tl-legacy-hr'), { title: 'Tamper HR' }, { id: 'task-hr' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    });
  });

  describe('FR-05, FR-06 & FR-07: Team Leader operational exclusion of HR Members & HR Coordinators', () => {
    test('Warnings: TL [IT, PM], legacy [HR], and legacy [HR, IT] are ALL denied (403) on HR Coordinator - IT, HR Coordinator - PM, and HR Member with zero writes', async () => {
      const { db, byId } = setupWorld();
      for (const tlId of ['tl-it-pm', 'tl-legacy-hr', 'tl-legacy-mixed']) {
        for (const targetId of ['hr-coord-it', 'hr-coord-pm', 'hr-member']) {
          const before = structuredClone(byId(targetId).warnings);
          expect((await invoke(addWarning, byId(tlId), { reason: 'Blocked' }, { id: targetId })).statusCode).toBe(403);
          expect((await invoke(deleteWarning, byId(tlId), {}, { id: targetId, index: '0' })).statusCode).toBe(403);
          expect(byId(targetId).warnings).toEqual(before);
        }
      }
      expect(db.writes).toEqual([]);
    });

    test('Hours visibility (getHours): TL [IT, PM], legacy [HR, IT], and legacy [HR] NEVER see HR Coordinator or HR Member hours', async () => {
      const { byId } = setupWorld();
      const queryHours = async (actorId: string, query: Record<string, any> = {}) => {
        const req: any = { user: byId(actorId), query };
        const res: any = { statusCode: 200, body: null, status(c: number) { this.statusCode = c; return this; }, json(b: any) { this.body = b; return this; } };
        await getHours(req, res);
        return res;
      };

      const itPmAll = await queryHours('tl-it-pm');
      expect(itPmAll.body.map((l: any) => l.id).sort()).toEqual(['log-it', 'log-pm']);
      expect((await queryHours('tl-it-pm', { department: 'HR' })).body).toEqual([]);

      const mixedAll = await queryHours('tl-legacy-mixed');
      expect(mixedAll.body.map((l: any) => l.id)).toEqual(['log-it']);
      expect((await queryHours('tl-legacy-mixed', { department: 'HR' })).body).toEqual([]);

      // Legacy HR-only TL gets zero logs (no Coordinator hours, no HR hours, no personal hours)
      const legacyHrOnly = await queryHours('tl-legacy-hr');
      expect(legacyHrOnly.body).toEqual([]);
    });

    test('Hours mutations (submitHours, updateHourStatus, deleteHourLog): TL cannot grant, approve/reject, or delete Coordinator or HR Member hours', async () => {
      const { db, byId } = setupWorld();
      for (const tlId of ['tl-it-pm', 'tl-legacy-hr', 'tl-legacy-mixed']) {
        expect((await invoke(submitHours, byId(tlId), { amount: 60, description: 'Grant coord', targetUserId: 'hr-coord-it' })).statusCode).toBe(403);
        expect((await invoke(submitHours, byId(tlId), { amount: 60, description: 'Grant HR', targetUserId: 'hr-member' })).statusCode).toBe(403);
        expect((await invoke(updateHourStatus, byId(tlId), { status: 'Approved' }, { id: 'log-coord-it' })).statusCode).toBe(403);
        expect((await invoke(updateHourStatus, byId(tlId), { status: 'Approved' }, { id: 'log-hr' })).statusCode).toBe(403);
        expect((await invoke(deleteHourLog, byId(tlId), {}, { id: 'log-coord-it' })).statusCode).toBe(403);
        expect((await invoke(deleteHourLog, byId(tlId), {}, { id: 'log-hr' })).statusCode).toBe(403);
      }
      expect(db.writes).toEqual([]);
    });

    test('Other Coordinator operations (deleteUser, getMemberHistory): TL cannot delete or inspect HR Coordinator or HR Member', async () => {
      const { db, byId } = setupWorld();
      for (const tlId of ['tl-it-pm', 'tl-legacy-hr', 'tl-legacy-mixed']) {
        for (const targetId of ['hr-coord-it', 'hr-coord-pm', 'hr-member']) {
          expect((await invoke(deleteUser, byId(tlId), {}, { id: targetId })).statusCode).toBe(403);
          expect((await invoke(getMemberHistory, byId(tlId), {}, { id: targetId })).statusCode).toBe(403);
        }
      }
      expect(db.writes).toEqual([]);
    });
  });

  describe('FR-08: Paired HR Head vs HR Vice Head permission parity', () => {
    const runParityCheck = async (fn: (actorId: 'hr-head' | 'hr-vice') => Promise<number>) => {
      const headStatus = await fn('hr-head');
      const viceStatus = await fn('hr-vice');
      expect(viceStatus).toBe(headStatus);
      return headStatus;
    };

    test('HR Head and HR Vice Head produce IDENTICAL outcomes on Coordinator & HR Member warnings (allowed) and foreign IT warnings (denied)', async () => {
      expect(await runParityCheck(async (id) => (await invoke(addWarning, setupWorld().byId(id), { reason: 'Parity warn' }, { id: 'hr-coord-it' })).statusCode)).toBe(200);
      expect(await runParityCheck(async (id) => (await invoke(deleteWarning, setupWorld().byId(id), {}, { id: 'hr-coord-it', index: '0' })).statusCode)).toBe(200);
      expect(await runParityCheck(async (id) => (await invoke(addWarning, setupWorld().byId(id), { reason: 'Parity HR' }, { id: 'hr-member' })).statusCode)).toBe(200);
      expect(await runParityCheck(async (id) => (await invoke(addWarning, setupWorld().byId(id), { reason: 'Foreign IT' }, { id: 'it-member' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(deleteWarning, setupWorld().byId(id), {}, { id: 'it-member', index: '0' })).statusCode)).toBe(403);
    });

    test('HR Head and HR Vice Head produce IDENTICAL outcomes on Coordinator & HR Hours (getHours, submitHours, updateHourStatus, deleteHourLog, recalculateUserHours)', async () => {
      const headWorld = setupWorld();
      const viceWorld = setupWorld();
      const headHours = await invoke(getHours, headWorld.byId('hr-head'));
      const viceHours = await invoke(getHours, viceWorld.byId('hr-vice'));
      expect(headHours.statusCode).toBe(200);
      expect(viceHours.statusCode).toBe(200);
      expect(viceHours.body.map((l: any) => l.id).sort()).toEqual(headHours.body.map((l: any) => l.id).sort());
      expect(headHours.body.map((l: any) => l.id)).toContain('log-coord-it');

      // Authorized HR Coordinator hours operations -> identical 201/200
      expect(await runParityCheck(async (id) => (await invoke(submitHours, setupWorld().byId(id), { amount: 60, description: 'Grant coord', targetUserId: 'hr-coord-it' })).statusCode)).toBe(201);
      expect(await runParityCheck(async (id) => (await invoke(updateHourStatus, setupWorld().byId(id), { status: 'Approved' }, { id: 'log-coord-it' })).statusCode)).toBe(200);
      expect(await runParityCheck(async (id) => (await invoke(deleteHourLog, setupWorld().byId(id), {}, { id: 'log-coord-it' })).statusCode)).toBe(200);
      expect(await runParityCheck(async (id) => (await invoke(recalculateUserHours, setupWorld().byId(id), { userId: 'hr-coord-it' })).statusCode)).toBe(200);

      // Foreign IT hours operations -> identical 403
      expect(await runParityCheck(async (id) => (await invoke(submitHours, setupWorld().byId(id), { amount: 60, description: 'Grant IT', targetUserId: 'it-member' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(updateHourStatus, setupWorld().byId(id), { status: 'Approved' }, { id: 'log-it' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(deleteHourLog, setupWorld().byId(id), {}, { id: 'log-it' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(recalculateUserHours, setupWorld().byId(id), { userId: 'it-member' })).statusCode)).toBe(403);
    });

    test('HR Head and HR Vice Head produce IDENTICAL outcomes on Coordinator member history, account removal, warnings-insights, and partition isolation', async () => {
      expect(await runParityCheck(async (id) => (await invoke(getMemberHistory, setupWorld().byId(id), {}, { id: 'hr-coord-it' })).statusCode)).toBe(200);
      expect(await runParityCheck(async (id) => (await invoke(getMemberHistory, setupWorld().byId(id), {}, { id: 'it-member' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(getMemberHistory, setupWorld().byId(id), {}, { id: 'test-hr-coord' })).statusCode)).toBe(403);

      expect(await runParityCheck(async (id) => (await invoke(deleteUser, setupWorld().byId(id), {}, { id: 'hr-coord-it' })).statusCode)).toBe(200);
      expect(await runParityCheck(async (id) => (await invoke(deleteUser, setupWorld().byId(id), {}, { id: 'it-member' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(deleteUser, setupWorld().byId(id), {}, { id: 'test-hr-coord' })).statusCode)).toBe(403);

      expect(await runParityCheck(async (id) => (await invoke(getWarningsInsights, setupWorld().byId(id))).statusCode)).toBe(200);
    });

    test('FR-10: HR Head and HR Vice Head have IDENTICAL read-only cross-department observation (getUsers, getUsers?view=squad, getTasks) with identical foreign privacy minimization and HR-only Mission mutations', async () => {
      const headUsers = await invoke(getUsers, setupWorld().byId('hr-head'));
      const viceUsers = await invoke(getUsers, setupWorld().byId('hr-vice'));
      expect(headUsers.statusCode).toBe(200);
      expect(viceUsers.statusCode).toBe(200);
      expect(viceUsers.body).toEqual(headUsers.body);
      const foreignUser = viceUsers.body.find((u: any) => u.id === 'it-member');
      expect(foreignUser).toMatchObject({ id: 'it-member', department: 'IT' });
      for (const field of ['email', 'warnings', 'hoursApproved', 'responsibleDepartments', 'isHighboard']) {
        expect(foreignUser).not.toHaveProperty(field);
      }

      const headWorld = setupWorld();
      const viceWorld = setupWorld();
      headWorld.db.tables.tasks[1].assigned_to = { id: 'it-member', name: 'IT Member', email: 'it@enactus.com' };
      viceWorld.db.tables.tasks[1].assigned_to = { id: 'it-member', name: 'IT Member', email: 'it@enactus.com' };
      const headTasks = await invoke(getTasks, headWorld.byId('hr-head'));
      const viceTasks = await invoke(getTasks, viceWorld.byId('hr-vice'));
      expect(viceTasks.body).toEqual(headTasks.body);
      const foreignTask = viceTasks.body.find((t: any) => t.id === 'task-it');
      expect(foreignTask.assignedTo).toEqual({ id: 'it-member', name: 'IT Member' });
      expect(foreignTask.assignedTo).not.toHaveProperty('email');

      // Both reject forged foreign department on createTask and reject foreign editTask/deleteTask
      expect(await runParityCheck(async (id) => (await invoke(createTask, setupWorld().byId(id), { title: 'Forged', description: 'Forged foreign dept mission', department: 'IT' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(editTask, setupWorld().byId(id), { title: 'Edit IT' }, { id: 'task-it' })).statusCode)).toBe(403);
      expect(await runParityCheck(async (id) => (await invoke(deleteTask, setupWorld().byId(id), {}, { id: 'task-it' })).statusCode)).toBe(403);
    });
  });
});
