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
  classifyHRIdentity,
  extractCoordinatorTitleDepartment,
  isEffectiveHRCoordinatorActor,
  isEffectiveHRTeamLeaderActor,
  isLegacyHRTeamLeaderPosition,
  isRestrictedLegacyHRActor,
  resolveCoordinatorDepartment,
} from '../lib/hrRecruitmentPolicy';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import { mockSupabase, profile } from './helpers/mockSupabase';

const seedWarn = (reason: string) => ({ reason, date: '2026-11-27T00:00:00.000Z', issuer: 'HR Head' });

function setupWorld() {
  const profiles = [
    // DEF-QA11-01: Empty & HR-only legacy role=HR Team Leaders with overlapping Coordinator markers
    profile('r7-tl-empty-co-title', {
      name: 'R7 Empty TL + CO Title',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: [],
      title: 'HR Coordinator - IT',
      email: 'r7-empty-co@enactus.com',
    }),
    profile('r7-tl-hronly-co-email', {
      name: 'R7 HR-Only TL + CO Email',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['HR'],
      title: null,
      email: 'hr-pm@enactus.com',
    }),
    profile('r7-tl-null-co-both', {
      name: 'R7 Null TL + Both CO Markers',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: null,
      title: 'HR Coordinator - Marketing',
      email: 'hr-it@enactus.com',
    }),
    // Valid R6 with CO overlap MUST remain TEAM_LEADER (control)
    profile('r6-valid-co-overlap', {
      name: 'R6 Valid TL + CO Overlap',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['Marketing'],
      title: 'HR Coordinator - IT',
      email: 'hr-it@enactus.com',
    }),
    // DEF-QA11-02: Non-HR-department confirmed legacy Coordinators R5a & R5b
    profile('r5a-nonhr-it', {
      name: 'R5a NonHR IT',
      role: 'HR',
      department: 'IT',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'legacy-r5a@enactus.com',
    }),
    profile('r5b-nonhr-mkt', {
      name: 'R5b NonHR MKT',
      role: 'HR',
      department: 'Marketing',
      position: 'Member',
      title: null,
      email: 'hr-marketing@enactus.com',
    }),
    // DEF-QA11-03: Ordinary HR Member (not Head/Vice, TL, or Coordinator) & empty canonical TL
    profile('hr-member-plain', {
      name: 'Plain HR Member',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      title: null,
      email: 'hr-plain@enactus.com',
      warnings: [seedWarn('HR plain warning')],
    }),
    profile('tl-canon-hronly', {
      name: 'Canonical TL HR-Only',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['HR'],
      title: null,
      email: 'tl-canon-hronly@enactus.com',
    }),
    // DEF-QA11-04 & DEF-QA11-05: Malformed Coordinator titles
    profile('coord-malformed-hr', {
      name: 'Malformed CO HR',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - HR',
      email: 'co-hr@enactus.com',
    }),
    profile('coord-malformed-fake', {
      name: 'Malformed CO FakeDept',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - FakeDept',
      email: 'co-fake@enactus.com',
    }),
    // DEF-QA11-06: Current R4 IT Coordinator
    profile('coord-r4-it', {
      name: 'R4 Coord IT',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'r4-it@enactus.com',
      warnings: [seedWarn('R4 self warn')],
    }),
    // DEF-QA11-07 & UI-QA11-01: PR-FR Head, HR Head, Legacy PR Member
    profile('head-prfr', { name: 'PR-FR Head', role: 'Head', department: 'PR-FR', position: 'Member', email: 'head-prfr@enactus.com' }),
    profile('hr-head', { name: 'HR Head', role: 'Head', department: 'HR', position: 'Member', email: 'hr-head@enactus.com' }),
    profile('pr-legacy-member', {
      name: 'Legacy PR Member',
      role: 'Member',
      department: 'PR',
      position: 'Member',
      email: 'pr-legacy@enactus.com',
      warnings: [seedWarn('Legacy PR warn')],
    }),
    profile('it-member', {
      name: 'IT Member',
      role: 'Member',
      department: 'IT',
      position: 'Member',
      email: 'it-member@enactus.com',
      warnings: [seedWarn('IT warn')],
    }),
    profile('mkt-member', {
      name: 'MKT Member',
      role: 'Member',
      department: 'Marketing',
      position: 'Member',
      email: 'mkt-member@enactus.com',
      warnings: [seedWarn('MKT warn')],
    }),
    profile('pm-member', {
      name: 'PM Member',
      role: 'Member',
      department: 'PM',
      position: 'Member',
      email: 'pm-member@enactus.com',
      warnings: [seedWarn('PM warn')],
    }),
  ];

  const byId = (id: string) => profiles.find((p) => p.id === id)!;
  const hour_logs = [
    { id: 'log-it', user_id: 'it-member', amount: 30, description: 'IT log', status: 'Pending', is_test: false, user: byId('it-member') },
    { id: 'log-pm', user_id: 'pm-member', amount: 30, description: 'PM log', status: 'Pending', is_test: false, user: byId('pm-member') },
  ];
  const tasks = [
    { id: 'task-it', title: 'IT Task', description: 'IT brief', department: 'IT', status: 'Pending', assigned_to: 'it-member', assigned_by: 'hr-head', task_hours: 1, is_test: false },
  ];

  const db = mockSupabase({ profiles, hour_logs, tasks });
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

  return { db, as, byId };
}

beforeEach(() => jest.clearAllMocks());

describe('DEF-QA11-01: Empty/HR-only legacy role=HR Team Leaders cannot bypass R7 via overlapping Coordinator title or email', () => {
  test.each(['r7-tl-empty-co-title', 'r7-tl-hronly-co-email', 'r7-tl-null-co-both'])(
    '%s classifies strictly as RESTRICTED_LEGACY_HR (never HR_COORDINATOR) and fails closed across all routes',
    async (actorId) => {
      const { as, db, byId } = setupWorld();
      const actor = byId(actorId);
      const before = structuredClone(db.tables);

      expect(isLegacyHRTeamLeaderPosition(actor)).toBe(true);
      expect(classifyHRIdentity(actor)).toBe('RESTRICTED_LEGACY_HR');
      expect(isRestrictedLegacyHRActor(actor)).toBe(true);
      expect(isEffectiveHRCoordinatorActor(actor)).toBe(false);
      expect(isEffectiveHRTeamLeaderActor(actor)).toBe(false);
      expect(resolveCoordinatorDepartment(actor)).toBeNull();
      expect(isInOrganizationalScope(actor as any, byId('it-member') as any)).toBe(false);
      expect(isInOrganizationalScope(actor as any, byId('pm-member') as any)).toBe(false);

      expect((await as(actorId).get('/api/users')).body.map((u: any) => u.id)).toEqual([actorId]);
      expect((await as(actorId).get('/api/hours')).body).toEqual([]);
      expect((await as(actorId).get('/api/users/it-member/history')).status).toBe(403);
      expect((await as(actorId).get('/api/users/pm-member/history')).status).toBe(403);
      expect((await as(actorId).get('/api/users/warnings-insights')).status).toBe(403);
      expect((await as(actorId).post('/api/hours', { amount: 30, description: 'Bypass', targetUserId: 'it-member' })).status).toBe(403);
      expect((await as(actorId).post('/api/users/it-member/warning', { reason: 'Bypass' })).status).toBe(403);
      expect((await as(actorId).post('/api/users', { name: 'Bypass', email: 'bypass@enactus.com', password: 'Password1!', role: 'Member', department: 'IT', position: 'Member' })).status).toBe(403);
      expect(db.writes).toEqual([]);
      expect(db.tables).toEqual(before);
    }
  );

  test('Valid R6 TL with overlapping Coordinator title/email preserves TEAM_LEADER classification', () => {
    const { byId } = setupWorld();
    const actor = byId('r6-valid-co-overlap');
    expect(classifyHRIdentity(actor)).toBe('TEAM_LEADER');
    expect(isEffectiveHRTeamLeaderActor(actor)).toBe(true);
    expect(isRestrictedLegacyHRActor(actor)).toBe(false);
  });
});

describe('DEF-QA11-02: authorizeHROnly admits confirmed legacy R5a/R5b Coordinators stored in non-HR departments', () => {
  test('R5a in IT and R5b in Marketing succeed on scoped Warnings, Recruitment, and DeleteUser while denying foreign depts', async () => {
    for (const [actorId, allowedTarget, allowedDept, foreignTarget, foreignDept] of [
      ['r5a-nonhr-it', 'it-member', 'IT', 'mkt-member', 'Marketing'],
      ['r5b-nonhr-mkt', 'mkt-member', 'Marketing', 'it-member', 'IT'],
    ] as const) {
      const { as } = setupWorld();
      expect((await as(actorId).post(`/api/users/${allowedTarget}/warning`, { reason: 'Scoped ok' })).status).toBe(200);
      expect((await as(actorId).delete(`/api/users/${allowedTarget}/warning/0`)).status).toBe(200);
      expect((await as(actorId).post('/api/users', {
        name: 'Scoped Recruit', email: `rec-${actorId}@enactus.com`, password: 'Password1!', role: 'Member', department: allowedDept, position: 'Member',
      })).status).toBe(201);
      expect((await as(actorId).delete(`/api/users/${allowedTarget}`)).status).toBe(200);

      // Foreign department still denied 403
      expect((await as(actorId).post(`/api/users/${foreignTarget}/warning`, { reason: 'Foreign' })).status).toBe(403);
      expect((await as(actorId).post('/api/users', {
        name: 'Foreign Recruit', email: `for-${actorId}@enactus.com`, password: 'Password1!', role: 'Member', department: foreignDept, position: 'Member',
      })).status).toBe(403);
      expect((await as(actorId).delete(`/api/users/${foreignTarget}`)).status).toBe(403);
    }
  });
});

describe('DEF-QA11-03: Ordinary HR Member cannot self-approve Hours by passing targetUserId=self', () => {
  test('POST /api/hours with targetUserId=self creates Pending log, not Approved', async () => {
    const { as } = setupWorld();
    const res = await as('hr-member-plain').post('/api/hours', {
      amount: 60,
      description: 'Plain HR member self-target',
      targetUserId: 'hr-member-plain',
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('Pending');
    expect(res.body.user_id).toBe('hr-member-plain');
  });

  test('Canonical TL with HR-only/empty responsible_departments is denied 403 on POST /api/hours with any targetUserId', async () => {
    const { as, db } = setupWorld();
    const res = await as('tl-canon-hronly').post('/api/hours', {
      amount: 60,
      description: 'Empty canonical TL target attempt',
      targetUserId: 'it-member',
    });
    expect(res.status).toBe(403);
    expect(db.writes).toEqual([]);
  });
});

describe('DEF-QA11-04 & DEF-QA11-05: Malformed Coordinator titles (HR suffix and invalid FakeDept suffix) fail closed cleanly', () => {
  test('extractCoordinatorTitleDepartment rejects HR, General, blank, and invalid names while accepting supported non-HR departments and aliases', () => {
    expect(extractCoordinatorTitleDepartment('HR Coordinator - IT')).toBe('IT');
    expect(extractCoordinatorTitleDepartment('HR Coordinator - PR')).toBe('PR-FR');
    expect(extractCoordinatorTitleDepartment('HR Coordinator - FR')).toBe('PR-FR');
    expect(extractCoordinatorTitleDepartment('HR Coordinator - Logistics')).toBe('Logistics');
    expect(extractCoordinatorTitleDepartment('HR Coordinator - HR')).toBeNull();
    expect(extractCoordinatorTitleDepartment('HR Coordinator - General')).toBeNull();
    expect(extractCoordinatorTitleDepartment('HR Coordinator - FakeDept')).toBeNull();
    expect(extractCoordinatorTitleDepartment('HR Coordinator')).toBeNull();
    expect(extractCoordinatorTitleDepartment('HR Coordinator -   ')).toBeNull();
  });

  test('Malformed Coordinator - HR and Coordinator - FakeDept fail closed to self-only/empty reads and 403 foreign writes', async () => {
    for (const actorId of ['coord-malformed-hr', 'coord-malformed-fake'] as const) {
      const { as, db } = setupWorld();
      expect((await as(actorId).get('/api/users')).body.map((u: any) => u.id)).toEqual([actorId]);
      expect((await as(actorId).get('/api/hours')).body).toEqual([]);
      expect((await as(actorId).get('/api/tasks')).body).toEqual([]);
      expect((await as(actorId).get('/api/users/warnings-insights')).body).toEqual([]);
      expect((await as(actorId).post('/api/hours', { amount: 15, description: 'Blocked', targetUserId: 'hr-member-plain' })).status).toBe(403);
      expect((await as(actorId).post('/api/hours', { amount: 15, description: 'Blocked', targetUserId: 'it-member' })).status).toBe(403);
      expect((await as(actorId).post('/api/users/hr-member-plain/warning', { reason: 'Blocked' })).status).toBe(403);
      expect((await as(actorId).post('/api/users/it-member/warning', { reason: 'Blocked' })).status).toBe(403);
      expect(db.writes).toEqual([]);
    }
  });
});

describe('DEF-QA11-06, DEF-QA11-07 & UI-QA11-01: Warnings Insights scoping, PR-FR legacy alias compatibility, and HR Head canonical department', () => {
  test('R4 IT Coordinator warnings-insights is scoped strictly to IT (never HR/Marketing/PM/PR) and ordinary HR Member is denied 403', async () => {
    const { as } = setupWorld();
    const coordRes = await as('coord-r4-it').get('/api/users/warnings-insights');
    expect(coordRes.status).toBe(200);
    expect(coordRes.body.map((u: any) => u.id)).toEqual(['it-member']);

    const plainRes = await as('hr-member-plain').get('/api/users/warnings-insights');
    expect(plainRes.status).toBe(403);
  });

  test('PR-FR Head warnings-insights includes legacy PR department warned members with canonical department', async () => {
    const { as } = setupWorld();
    const res = await as('head-prfr').get('/api/users/warnings-insights');
    expect(res.status).toBe(200);
    expect(res.body.map((u: any) => u.id)).toEqual(['pr-legacy-member']);
    expect(res.body[0].department).toBe('PR-FR');
  });

  test('HR Head foreign minimized roster canonicalizes legacy PR department to PR-FR', async () => {
    const { as } = setupWorld();
    const res = await as('hr-head').get('/api/users');
    expect(res.status).toBe(200);
    const prRow = res.body.find((u: any) => u.id === 'pr-legacy-member');
    expect(prRow).toBeDefined();
    expect(prRow.department).toBe('PR-FR');
    expect(prRow).not.toHaveProperty('email');
  });
});
