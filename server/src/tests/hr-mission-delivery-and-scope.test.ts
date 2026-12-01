jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => ({
  markAuthenticatedForRateLimit: jest.fn(),
  authenticatedRequestLimiter: (_req: any, _res: any, next: any) => next(),
}));

import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import taskRoutes from '../routes/taskRoutes';
import { mockSupabase, profile } from './helpers/mockSupabase';

/**
 * ENACTUS-PORTAL-FIX-2026-12-01-01
 * Regression suite covering:
 * - FR-02: HR personal mission assignment across canonical/legacy HR Team Leaders, HR Coordinators,
 *          ordinary HR Members, nullable positions, and non-HR-department isolation.
 * - FR-03: Personal mission retrieval (`GET /api/tasks`) strictly by authenticated assignee ID.
 * - FR-04 & FR-06: Department mission supervision (`GET /api/tasks?view=responsible`) strictly by
 *          authorized supervised departments, failing closed on empty supervisory lists.
 * - FR-07: Preserved ownership, review, edit/delete, and Coordinator view-only mutation boundaries.
 */
function setupWorld() {
  const profiles = [
    profile('hr-head', { name: 'HR Head', role: 'Head', department: 'HR', position: 'Member', email: 'hr-head@enactus.com' }),
    profile('hr-vice', { name: 'HR Vice Head', role: 'Vice Head', department: 'HR', position: 'Member', email: 'hr-vice@enactus.com' }),
    profile('tl-it-mkt', { name: 'TL IT MKT', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['IT', 'Marketing'], title: null, email: 'tl-itmkt@enactus.com' }),
    profile('tl-empty', { name: 'TL Empty', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: [], title: null, email: 'tl-empty@enactus.com' }),
    profile('tl-hr-only', { name: 'TL HR Only', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['HR'], title: null, email: 'tl-hronly@enactus.com' }),
    profile('tl-overlap-co', { name: 'TL Overlap CO', role: 'Member', department: 'HR', position: 'Team Leader', responsible_departments: ['Marketing'], title: 'HR Coordinator - IT', email: 'tl-overlap@enactus.com' }),
    profile('tl-r6-it', { name: 'Legacy R6 TL IT', role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'], title: null, email: 'tl-r6@enactus.com' }),
    profile('coord-r4-it', { name: 'Coord R4 IT', role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', responsible_departments: [], email: 'coord-r4-it@enactus.com' }),
    profile('coord-r4-null-pos', { name: 'Coord Null Pos', role: 'Member', department: 'HR', position: null, title: 'HR Coordinator - Marketing', responsible_departments: [], email: 'coord-nullpos@enactus.com' }),
    profile('coord-r5a-hr', { name: 'Coord R5a HR', role: 'HR', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', responsible_departments: [], email: 'coord-r5a@enactus.com' }),
    profile('coord-r5a-nonhr', { name: 'Coord R5a NonHR', role: 'HR', department: 'IT', position: 'Member', title: 'HR Coordinator - IT', responsible_departments: [], email: 'coord-r5a-nonhr@enactus.com' }),
    profile('coord-r5b-nonhr', { name: 'Coord R5b NonHR', role: 'HR', department: 'Marketing', position: 'Member', title: null, responsible_departments: [], email: 'hr-marketing@enactus.com' }),
    profile('coord-malformed', { name: 'Coord Malformed', role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator', responsible_departments: [], email: 'coord-bad@enactus.com' }),
    profile('hr-member', { name: 'HR Member', role: 'Member', department: 'HR', position: 'Member', title: null, responsible_departments: [], email: 'hr-member@enactus.com' }),
    profile('r7-unmarked-it', { name: 'R7 Unmarked IT', role: 'HR', department: 'IT', position: 'Member', title: null, responsible_departments: [], email: 'legacy.it@enactus.com' }),
    profile('it-head', { name: 'IT Head', role: 'Head', department: 'IT', position: 'Member', email: 'it-head@enactus.com' }),
    profile('it-member', { name: 'IT Member', role: 'Member', department: 'IT', position: 'Member', email: 'it-member@enactus.com' }),
    profile('mkt-head', { name: 'MKT Head', role: 'Head', department: 'Marketing', position: 'Member', email: 'mkt-head@enactus.com' }),
    profile('mkt-member', { name: 'MKT Member', role: 'Member', department: 'Marketing', position: 'Member', email: 'mkt-member@enactus.com' }),
    profile('pm-member', { name: 'PM Member', role: 'Member', department: 'PM', position: 'Member', email: 'pm-member@enactus.com' }),
    profile('test-hr-coord', { name: 'Test HR Coord', role: 'Member', department: 'HR', position: 'Member', title: 'HR Coordinator - IT', is_test: true, email: 'test-hr-coord@enactus.com' }),
  ];

  const tasks = [
    { id: 'task-it-member', title: 'IT Dept Mission', description: 'Assigned to IT Member only', department: 'IT', status: 'Pending', assigned_to: 'it-member', assigned_by: 'it-head', task_hours: 2, is_test: false, task_group_id: 'grp-it' },
    { id: 'task-mkt-member', title: 'MKT Dept Mission', description: 'Assigned to MKT Member only', department: 'Marketing', status: 'Pending', assigned_to: 'mkt-member', assigned_by: 'mkt-head', task_hours: 1.5, is_test: false, task_group_id: 'grp-mkt' },
    { id: 'task-pm-member', title: 'PM Dept Mission', description: 'Assigned to PM Member only', department: 'PM', status: 'Pending', assigned_to: 'pm-member', assigned_by: 'hr-head', task_hours: 1, is_test: false, task_group_id: 'grp-pm' },
  ];

  const db = mockSupabase({ profiles, tasks, hour_logs: [] });
  db.auth.getUser.mockImplementation(async (...args: any[]) => {
    const id = args[0];
    return profiles.some((p) => p.id === id)
      ? { data: { user: { id } }, error: null }
      : { data: { user: null as any }, error: { message: 'Invalid token' } as any };
  });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);

  const app = express();
  app.use(express.json());
  app.use('/api/tasks', taskRoutes);

  const as = (id: string) => ({
    get: (url: string) => request(app).get(url).auth(id, { type: 'bearer' }),
    post: (url: string, body: any) => request(app).post(url).auth(id, { type: 'bearer' }).send(body),
    put: (url: string, body: any) => request(app).put(url).auth(id, { type: 'bearer' }).send(body),
    delete: (url: string) => request(app).delete(url).auth(id, { type: 'bearer' }),
  });

  return { db, as };
}

beforeEach(() => jest.clearAllMocks());

describe('FR-02: HR Personal Mission Assignment Eligibility & Legacy Compatibility', () => {
  test.each(['hr-head', 'hr-vice'])('%s assigning targetPosition=Team Leader reaches all eligible HR TLs (canonical, empty, overlap, R6) and excludes Coordinators/non-HR', async (leaderId) => {
    const { as } = setupWorld();
    const res = await as(leaderId).post('/api/tasks', {
      title: 'HR TL Alignment',
      description: 'Monthly Team Leader governance review checklist.',
      taskHours: 2,
      targetPosition: 'Team Leader',
    });
    expect(res.status).toBe(201);
    const assignees = res.body.map((t: any) => t.assigned_to).sort();
    expect(assignees).toEqual(['tl-empty', 'tl-hr-only', 'tl-it-mkt', 'tl-overlap-co', 'tl-r6-it']);
    expect(res.body.every((t: any) => t.department === 'HR' && t.is_test === false)).toBe(true);
  });

  test.each(['hr-head', 'hr-vice'])('%s assigning targetPosition=Member reaches HR Coordinators (R4, null-pos, R5a, non-HR R5a/R5b, malformed) & ordinary HR Member without TLs or non-HR Members', async (leaderId) => {
    const { as } = setupWorld();
    const res = await as(leaderId).post('/api/tasks', {
      title: 'HR Member & Coord Brief',
      description: 'Complete HR member & coordinator sprint review.',
      taskHours: 1.5,
      targetPosition: 'Member',
    });
    expect(res.status).toBe(201);
    const assignees = res.body.map((t: any) => t.assigned_to).sort();
    expect(assignees).toEqual([
      'coord-malformed',
      'coord-r4-it',
      'coord-r4-null-pos',
      'coord-r5a-hr',
      'coord-r5a-nonhr',
      'coord-r5b-nonhr',
      'hr-member',
    ]);
    expect(assignees).not.toContain('r7-unmarked-it');
    expect(assignees).not.toContain('it-member');
    expect(assignees).not.toContain('test-hr-coord');
  });

  test.each(['hr-head', 'hr-vice'])('%s assigning targetPosition=Both reaches all eligible HR TLs, Coordinators, and ordinary HR Members exactly once', async (leaderId) => {
    const { as } = setupWorld();
    const res = await as(leaderId).post('/api/tasks', {
      title: 'HR All-Hands Mission',
      description: 'Review the updated HR chapter handbook together.',
      taskHours: 1,
      targetPosition: 'Both',
    });
    expect(res.status).toBe(201);
    const assignees = res.body.map((t: any) => t.assigned_to);
    expect(new Set(assignees).size).toBe(assignees.length);
    expect(assignees.sort()).toEqual([
      'coord-malformed',
      'coord-r4-it',
      'coord-r4-null-pos',
      'coord-r5a-hr',
      'coord-r5a-nonhr',
      'coord-r5b-nonhr',
      'hr-member',
      'tl-empty',
      'tl-hr-only',
      'tl-it-mkt',
      'tl-overlap-co',
      'tl-r6-it',
    ]);
  });

  test('Non-HR Department Heads (IT Head, MKT Head) assign to their department members ONLY and exclude legacy non-HR-department HR Coordinators', async () => {
    const { as } = setupWorld();
    const itRes = await as('it-head').post('/api/tasks', {
      title: 'IT Frontend Sprint',
      description: 'Deliver the IT sprint feature deliverables on time.',
      taskHours: 2,
    });
    expect(itRes.status).toBe(201);
    const itAssignees = itRes.body.map((t: any) => t.assigned_to);
    expect(itAssignees).toContain('it-member');
    expect(itAssignees).not.toContain('coord-r5a-nonhr');

    const mktRes = await as('mkt-head').post('/api/tasks', {
      title: 'Marketing Campaign',
      description: 'Publish social media launch assets for Enactus.',
      taskHours: 1,
    });
    expect(mktRes.status).toBe(201);
    const mktAssignees = mktRes.body.map((t: any) => t.assigned_to);
    expect(mktAssignees).toEqual(['mkt-member']);
    expect(mktAssignees).not.toContain('coord-r5b-nonhr');
  });
});

describe('FR-03, FR-04 & FR-06: Personal Mission Visibility vs Supervised Department Separation', () => {
  test('HR Coordinators (R4, R5a, non-HR R5a/R5b, malformed) see ONLY personal assignments on GET /api/tasks and ONLY supervised department on ?view=responsible', async () => {
    const { as } = setupWorld();

    // Before HR mission exists: Coordinators have ZERO personal missions (never IT/Marketing tasks!)
    for (const coordId of ['coord-r4-it', 'coord-r5a-hr', 'coord-r5a-nonhr', 'coord-r5b-nonhr', 'coord-malformed']) {
      const before = await as(coordId).get('/api/tasks');
      expect(before.status).toBe(200);
      expect(before.body).toEqual([]);
    }

    // HR Head creates HR mission for Members/Coordinators
    const created = await as('hr-head').post('/api/tasks', {
      title: 'HR Personal Assignment',
      description: 'Direct HR mission assigned to HR coordinators and members.',
      taskHours: 1,
      targetPosition: 'Member',
    });
    expect(created.status).toBe(201);

    // Every Coordinator receives their personal HR mission on default GET /api/tasks (never IT/Marketing/PM or other users' HR tasks)
    for (const [coordId, expectedDeptTasks] of [
      ['coord-r4-it', ['task-it-member']],
      ['coord-r5a-hr', ['task-it-member']],
      ['coord-r5a-nonhr', ['task-it-member']],
      ['coord-r5b-nonhr', ['task-mkt-member']],
      ['coord-malformed', []],
    ] as const) {
      const personal = await as(coordId).get('/api/tasks');
      expect(personal.status).toBe(200);
      expect(personal.body.map((t: any) => t.title)).toEqual(['HR Personal Assignment']);
      expect(personal.body.every((t: any) => (t.assignedTo?.id || t.assignedTo) === coordId)).toBe(true);

      const dept = await as(coordId).get('/api/tasks?view=responsible');
      expect(dept.status).toBe(200);
      expect(dept.body.map((t: any) => t.id)).toEqual(expectedDeptTasks);
    }
  });

  test('HR Team Leaders (multi-dept, empty, HR-only, R6, CO-overlap) receive personal missions on GET /api/tasks and strictly scoped non-HR missions on ?view=responsible', async () => {
    const { as } = setupWorld();
    const created = await as('hr-vice').post('/api/tasks', {
      title: 'HR TL Direct Mission',
      description: 'Direct HR mission for HR Team Leaders only.',
      taskHours: 2,
      targetPosition: 'Team Leader',
    });
    expect(created.status).toBe(201);

    for (const [tlId, expectedDeptIds] of [
      ['tl-it-mkt', ['task-it-member', 'task-mkt-member']],
      ['tl-empty', []],
      ['tl-hr-only', []],
      // Preserves documented Mission-read title precedence for canonical Member with Coordinator title
      ['tl-overlap-co', ['task-it-member']],
      ['tl-r6-it', ['task-it-member']],
    ] as const) {
      const personal = await as(tlId).get('/api/tasks');
      expect(personal.status).toBe(200);
      expect(personal.body.map((t: any) => t.title)).toEqual(['HR TL Direct Mission']);
      expect(personal.body.every((t: any) => (t.assignedTo?.id || t.assignedTo) === tlId)).toBe(true);

      // Empty / HR-only Team Leaders MUST return [] on ?view=responsible (never leak personal HR missions!)
      const dept = await as(tlId).get('/api/tasks?view=responsible');
      expect(dept.status).toBe(200);
      expect(dept.body.map((t: any) => t.id).sort()).toEqual([...expectedDeptIds].sort());
    }
  });

  test('Revision 03 mutation & security boundary: HR TLs and Coordinators submit/recall own HR missions only, and are denied ALL Department Mission and non-HR mutations with zero DB writes', async () => {
    const { as, db } = setupWorld();

    // Seed invalid historical non-HR missions assigned directly to TL and Coordinator to prove Section 5 isolation
    db.tables.tasks.push(
      { id: 'task-invalid-it-coord', title: 'Invalid IT Assigned to Coord', description: 'Legacy invalid non-HR assignment', department: 'IT', status: 'Pending', assigned_to: 'coord-r4-it', assigned_by: 'it-head', task_hours: 1, is_test: false, task_group_id: 'grp-invalid-it' },
      { id: 'task-invalid-mkt-tl', title: 'Invalid MKT Assigned to TL', description: 'Legacy invalid non-HR assignment', department: 'Marketing', status: 'Pending', assigned_to: 'tl-it-mkt', assigned_by: 'mkt-head', task_hours: 1, is_test: false, task_group_id: 'grp-invalid-mkt' },
      { id: 'task-it-created-by-tl', title: 'Historical IT Created By TL', description: 'Legacy task with assigned_by = TL', department: 'IT', status: 'Pending', assigned_to: 'it-member', assigned_by: 'tl-it-mkt', task_hours: 2, is_test: false, task_group_id: 'grp-tl-hist' }
    );

    const created = await as('hr-head').post('/api/tasks', {
      title: 'HR Combined Mission',
      description: 'Combined HR mission for Revision 03 boundary verification.',
      taskHours: 1,
      targetPosition: 'Both',
    });
    expect(created.status).toBe(201);

    const tlOwnTask = created.body.find((t: any) => t.assigned_to === 'tl-it-mkt');
    const tlR6OwnTask = created.body.find((t: any) => t.assigned_to === 'tl-r6-it');
    const coordR4OwnTask = created.body.find((t: any) => t.assigned_to === 'coord-r4-it');
    const coordR5aNonHrOwnTask = created.body.find((t: any) => t.assigned_to === 'coord-r5a-nonhr');
    const coordR5bNonHrOwnTask = created.body.find((t: any) => t.assigned_to === 'coord-r5b-nonhr');
    const hrMemberTask = created.body.find((t: any) => t.assigned_to === 'hr-member');

    // 1. Personal Missions GET excludes invalid historical non-HR assignments (only legitimate HR missions appear)
    expect((await as('coord-r4-it').get('/api/tasks')).body.map((t: any) => t.id)).toEqual([coordR4OwnTask.id]);
    expect((await as('tl-it-mkt').get('/api/tasks')).body.map((t: any) => t.id)).toEqual([tlOwnTask.id]);

    // 2. BOTH HR Team Leaders (canonical & R6) AND HR Coordinators (R4, R5a non-HR, R5b non-HR) can submit, recall, resubmit, and get approved by HR Head/Vice Head
    for (const [actorId, ownTask, reviewerId] of [
      ['tl-it-mkt', tlOwnTask, 'hr-head'],
      ['tl-r6-it', tlR6OwnTask, 'hr-vice'],
      ['coord-r4-it', coordR4OwnTask, 'hr-head'],
      ['coord-r5a-nonhr', coordR5aNonHrOwnTask, 'hr-vice'],
      ['coord-r5b-nonhr', coordR5bNonHrOwnTask, 'hr-head'],
    ] as const) {
      // Submit Pending -> Submitted
      const sub1 = await as(actorId).put(`/api/tasks/${ownTask.id}`, {
        status: 'Submitted',
        submissionLink: [`https://example.com/${actorId}/v1`],
      });
      expect(sub1.status).toBe(200);
      expect(sub1.body.status).toBe('Submitted');
      expect(sub1.body.submission_link).toEqual([`https://example.com/${actorId}/v1`]);

      // Recall Submitted -> Pending (clears links)
      const recall = await as(actorId).put(`/api/tasks/${ownTask.id}`, { status: 'Pending' });
      expect(recall.status).toBe(200);
      expect(recall.body.status).toBe('Pending');
      expect(recall.body.submission_link).toEqual([]);

      // Resubmit -> HR Leadership rejects -> Resubmit -> HR Leadership approves (Completed)
      expect((await as(actorId).put(`/api/tasks/${ownTask.id}`, { status: 'Submitted', submissionLink: [`https://example.com/${actorId}/v2`] })).status).toBe(200);
      expect((await as(reviewerId).put(`/api/tasks/${ownTask.id}`, { status: 'Rejected' })).status).toBe(200);
      expect((await as(actorId).put(`/api/tasks/${ownTask.id}`, { status: 'Submitted', submissionLink: [`https://example.com/${actorId}/v3`] })).status).toBe(200);
      const approved = await as(reviewerId).put(`/api/tasks/${ownTask.id}`, { status: 'Completed' });
      expect(approved.status).toBe(200);
      expect(approved.body.status).toBe('Completed');

      // Once Completed, recipient CANNOT revert via Submitted or Pending or administrative statuses
      const snapAfterApprove = structuredClone(db.tables);
      expect((await as(actorId).put(`/api/tasks/${ownTask.id}`, { status: 'Submitted', submissionLink: ['https://example.com/revert'] })).status).toBe(403);
      expect((await as(actorId).put(`/api/tasks/${ownTask.id}`, { status: 'Pending' })).status).toBe(403);
      expect((await as(actorId).put(`/api/tasks/${ownTask.id}`, { status: 'Rejected' })).status).toBe(403);
      expect((await as(actorId).put(`/api/tasks/${ownTask.id}`, {})).status).toBe(403);
      expect(db.tables).toEqual(snapAfterApprove);
    }

    // 3. Exhaustive denied mutation matrix for BOTH HR Team Leaders AND HR Coordinators — ZERO DB writes!
    const snapshotBeforeDenied = structuredClone(db.tables);
    const writesBeforeDenied = db.writes.length;

    for (const actorId of ['tl-it-mkt', 'tl-r6-it', 'coord-r4-it', 'coord-r5a-nonhr', 'coord-r5b-nonhr']) {
      // Cannot create missions
      expect((await as(actorId).post('/api/tasks', { title: 'Blocked Create', description: 'Unauthorized creation attempt', taskHours: 1 })).status).toBe(403);

      // Cannot edit, modify reward hours, delete, approve, reject, or reopen ANY Department Mission (including supervised IT/MKT and historically created-by-TL!)
      for (const deptTaskId of ['task-it-member', 'task-mkt-member', 'task-pm-member', 'task-it-created-by-tl']) {
        expect((await as(actorId).put(`/api/tasks/${deptTaskId}/edit`, { title: 'Blocked Edit', taskHours: 9 })).status).toBe(403);
        expect((await as(actorId).delete(`/api/tasks/${deptTaskId}`)).status).toBe(403);
        expect((await as(actorId).put(`/api/tasks/${deptTaskId}`, { status: 'Completed' })).status).toBe(403);
        expect((await as(actorId).put(`/api/tasks/${deptTaskId}`, { status: 'Rejected' })).status).toBe(403);
        expect((await as(actorId).put(`/api/tasks/${deptTaskId}`, { status: 'Pending' })).status).toBe(403);
        expect((await as(actorId).put(`/api/tasks/${deptTaskId}`, { status: 'Submitted', submissionLink: ['https://example.com/spoof'] })).status).toBe(403);
      }

      // Cannot mutate another user's personal HR mission
      expect((await as(actorId).put(`/api/tasks/${hrMemberTask.id}`, { status: 'Submitted', submissionLink: ['https://example.com/cross'] })).status).toBe(403);
      expect((await as(actorId).put(`/api/tasks/${hrMemberTask.id}`, { status: 'Completed' })).status).toBe(403);
      expect((await as(actorId).put(`/api/tasks/${hrMemberTask.id}/edit`, { title: 'Cross Edit' })).status).toBe(403);
      expect((await as(actorId).delete(`/api/tasks/${hrMemberTask.id}`)).status).toBe(403);
    }

    // Cannot submit or recall invalidly assigned historical NON-HR departmental missions even when assigned_to === self!
    expect((await as('coord-r4-it').put('/api/tasks/task-invalid-it-coord', { status: 'Submitted', submissionLink: ['https://example.com/invalid-it'] })).status).toBe(403);
    expect((await as('tl-it-mkt').put('/api/tasks/task-invalid-mkt-tl', { status: 'Submitted', submissionLink: ['https://example.com/invalid-mkt'] })).status).toBe(403);

    expect(db.writes.length).toBe(writesBeforeDenied);
    expect(db.tables).toEqual(snapshotBeforeDenied);
  });
});
