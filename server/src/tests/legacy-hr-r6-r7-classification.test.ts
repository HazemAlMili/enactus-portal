jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => ({
  markAuthenticatedForRateLimit: jest.fn(),
  authenticatedRequestLimiter: (_req: any, _res: any, next: any) => next(),
}));

import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import authRoutes from '../routes/authRoutes';
import hourRoutes from '../routes/hourRoutes';
import userRoutes from '../routes/userRoutes';
import taskRoutes from '../routes/taskRoutes';
import {
  submitHours,
  updateHourStatus,
  deleteHourLog,
  recalculateUserHours,
} from '../controllers/hourController';
import {
  createUser,
  deleteUser,
  addWarning,
  deleteWarning,
  getWarningsInsights,
} from '../controllers/userController';
import {
  createTask,
  updateTask,
  editTask,
  deleteTask,
} from '../controllers/taskController';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import * as hrPolicy from '../lib/hrRecruitmentPolicy';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const seedWarning = (reason: string) => ({
  reason,
  date: '2026-11-20T00:00:00.000Z',
  issuer: 'HR Head',
});

function setupWorld() {
  const profiles = [
    // Canonical Member HR Team Leader (parity reference)
    profile('tl-canonical-it-mkt', {
      id: '22222222-2222-4222-8222-222222222201',
      name: 'Canonical TL IT MKT',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT', 'Marketing'],
      title: null,
      email: 'tl-canonical@enactus.com',
      warnings: [seedWarning('Canonical TL self warning')],
    }),
    // R6: Legacy HR Team Leader — single non-HR department
    profile('r6-tl-it', {
      id: '22222222-2222-4222-8222-222222222202',
      name: 'R6 TL IT',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT'],
      title: null,
      email: 'r6-tl-it@enactus.com',
      warnings: [seedWarning('R6 self warning')],
    }),
    // R6: Legacy HR Team Leader — multiple assigned departments (parity target)
    profile('r6-tl-it-mkt', {
      id: '22222222-2222-4222-8222-222222222203',
      name: 'R6 TL IT MKT',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT', 'Marketing'],
      title: null,
      email: 'r6-tl-multi@enactus.com',
      warnings: [seedWarning('R6 multi self warning')],
    }),
    // R6: Mixed valid + invalid + HR + duplicates + aliases
    profile('r6-tl-mixed', {
      id: '22222222-2222-4222-8222-222222222204',
      name: 'R6 TL Mixed',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['HR', ' hr ', '', '  ', 'UnknownDept', 'PR', 'FR', 'PR-FR', 'IT', 'IT'],
      title: null,
      email: 'r6-tl-mixed@enactus.com',
    }),
    // R6: Overlapping Coordinator title (valid TL responsibilities ['Marketing'] must take precedence over title 'HR Coordinator - IT')
    profile('r6-tl-coord-overlap', {
      id: '22222222-2222-4222-8222-222222222205',
      name: 'R6 TL Coord Overlap',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['Marketing'],
      title: 'HR Coordinator - IT',
      email: 'hr-it@enactus.com',
    }),
    // R7 fallback from invalid R6: HR-only responsibility
    profile('r7-tl-hr-only', {
      id: '22222222-2222-4222-8222-222222222206',
      name: 'R7 TL HR Only',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['HR'],
      title: null,
      email: 'r7-tl-hr@enactus.com',
    }),
    // R7 fallback from empty R6
    profile('r7-tl-empty', {
      id: '22222222-2222-4222-8222-222222222207',
      name: 'R7 TL Empty',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: [],
      title: null,
      email: 'r7-tl-empty@enactus.com',
    }),
    // R7 fallback from null R6
    profile('r7-tl-null', {
      id: '22222222-2222-4222-8222-222222222208',
      name: 'R7 TL Null',
      role: 'HR',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: null,
      title: null,
      email: 'r7-tl-null@enactus.com',
    }),
    // R7: Classic ambiguous generic hr@enactus.com
    profile('r7-hr-generic', {
      id: '22222222-2222-4222-8222-222222222209',
      name: 'R7 Generic HR',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      responsible_departments: [],
      title: null,
      email: 'hr@enactus.com',
      warnings: [seedWarning('R7 own warning')],
    }),
    // R7: Unmarked role='HR' in non-HR department (IT) with title=null
    profile('r7-hr-it-unmarked', {
      id: '22222222-2222-4222-8222-222222222210',
      name: 'R7 HR IT Unmarked',
      role: 'HR',
      department: 'IT',
      position: 'Member',
      responsible_departments: [],
      title: null,
      email: 'legacy.it@enactus.com',
      warnings: [seedWarning('R7 IT own warning')],
    }),
    // R7: Unmarked non-dept hr-admin@ email (must NOT match R5b)
    profile('r7-hr-admin-email', {
      id: '22222222-2222-4222-8222-222222222211',
      name: 'R7 HR Admin Email',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      responsible_departments: [],
      title: null,
      email: 'hr-admin@enactus.com',
    }),
    // Confirmed Coordinators (R4, R5a, R5b) — must stay unchanged
    profile('coord-r4-it', {
      name: 'Coord R4 IT',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'coord-r4@enactus.com',
      warnings: [seedWarning('R4 warning')],
    }),
    profile('coord-r5a-it', {
      name: 'Coord R5a IT',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - IT',
      email: 'sarah.coord@enactus.com',
      warnings: [seedWarning('R5a warning')],
    }),
    profile('coord-r5b-it', {
      name: 'Coord R5b IT',
      role: 'HR',
      department: 'HR',
      position: 'Member',
      title: null,
      email: 'hr-it@enactus.com',
      warnings: [seedWarning('R5b warning')],
    }),
    // HR Leadership (Head & Vice Head, including overlapping Team Leader position)
    profile('hr-head', {
      name: 'HR Head',
      role: 'Head',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT'],
      email: 'hr-head@enactus.com',
    }),
    profile('hr-vice', {
      name: 'HR Vice',
      role: 'Vice Head',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT'],
      email: 'hr-vice@enactus.com',
    }),
    // Observers / Executives (even with HR + Team Leader overlap)
    profile('gp', {
      name: 'GP',
      role: 'General President',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT'],
      email: 'gp@enactus.com',
    }),
    profile('vp', {
      name: 'VP',
      role: 'Vice President',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT'],
      email: 'vp@enactus.com',
    }),
    profile('super-admin', {
      name: 'Super Admin',
      role: 'super_admin',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT'],
      email: 'sa@enactus.com',
    }),
    // Ordinary Members & Targets across departments
    profile('it-member', {
      name: 'IT Member',
      role: 'Member',
      department: 'IT',
      position: 'Member',
      is_highboard: false,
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
      is_highboard: false,
      email: 'mkt-member@enactus.com',
      warnings: [seedWarning('MKT member warning')],
      hours_approved: 60,
      points: 10,
    }),
    profile('pm-member', {
      name: 'PM Member',
      role: 'Member',
      department: 'PM',
      position: 'Member',
      is_highboard: false,
      email: 'pm-member@enactus.com',
      warnings: [seedWarning('PM member warning')],
      hours_approved: 60,
      points: 10,
    }),
    profile('pr-member', {
      name: 'Legacy PR Member',
      role: 'Member',
      department: 'PR',
      position: 'Member',
      is_highboard: false,
      email: 'pr-member@enactus.com',
      warnings: [seedWarning('PR member warning')],
      hours_approved: 60,
      points: 10,
    }),
    profile('hr-member', {
      name: 'HR Member',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      is_highboard: false,
      email: 'hr-member@enactus.com',
      warnings: [seedWarning('HR member warning')],
      hours_approved: 60,
      points: 10,
    }),
    profile('it-head', {
      name: 'IT Head',
      role: 'Head',
      department: 'IT',
      position: 'Member',
      is_highboard: true,
      email: 'it-head@enactus.com',
      warnings: [seedWarning('IT Head legacy warning')],
    }),
    profile('test-it-member', {
      name: 'Test IT Member',
      role: 'Member',
      department: 'IT',
      position: 'Member',
      is_test: true,
      is_highboard: false,
      email: 'test-it@enactus.com',
    }),
  ];

  const keyToId: Record<string, string> = {
    'tl-canonical-it-mkt': '22222222-2222-4222-8222-222222222201',
    'r6-tl-it': '22222222-2222-4222-8222-222222222202',
    'r6-tl-it-mkt': '22222222-2222-4222-8222-222222222203',
    'r6-tl-mixed': '22222222-2222-4222-8222-222222222204',
    'r6-tl-coord-overlap': '22222222-2222-4222-8222-222222222205',
    'r7-tl-hr-only': '22222222-2222-4222-8222-222222222206',
    'r7-tl-empty': '22222222-2222-4222-8222-222222222207',
    'r7-tl-null': '22222222-2222-4222-8222-222222222208',
    'r7-hr-generic': '22222222-2222-4222-8222-222222222209',
    'r7-hr-it-unmarked': '22222222-2222-4222-8222-222222222210',
    'r7-hr-admin-email': '22222222-2222-4222-8222-222222222211',
  };
  const byId = (key: string) => profiles.find((p) => p.id === (keyToId[key] || key))!;

  const hour_logs = [
    { id: 'log-it-pending', user_id: 'it-member', amount: 30, description: 'IT pending', status: 'Pending', is_test: false, created_at: '2026-11-26T10:00:00Z', user: byId('it-member') },
    { id: 'log-it-approved', user_id: 'it-member', amount: 60, description: 'IT approved', status: 'Approved', is_test: false, created_at: '2026-11-26T10:01:00Z', user: byId('it-member') },
    { id: 'log-mkt-pending', user_id: 'mkt-member', amount: 45, description: 'MKT pending', status: 'Pending', is_test: false, created_at: '2026-11-26T10:02:00Z', user: byId('mkt-member') },
    { id: 'log-pm-pending', user_id: 'pm-member', amount: 40, description: 'PM pending', status: 'Pending', is_test: false, created_at: '2026-11-26T10:03:00Z', user: byId('pm-member') },
    { id: 'log-pr-pending', user_id: 'pr-member', amount: 35, description: 'PR pending', status: 'Pending', is_test: false, created_at: '2026-11-26T10:04:00Z', user: byId('pr-member') },
    { id: 'log-hr-member', user_id: 'hr-member', amount: 40, description: 'HR member log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:05:00Z', user: byId('hr-member') },
    { id: 'log-coord-r4', user_id: 'coord-r4-it', amount: 30, description: 'R4 log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:06:00Z', user: byId('coord-r4-it') },
    { id: 'log-coord-r5a', user_id: 'coord-r5a-it', amount: 30, description: 'R5a log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:07:00Z', user: byId('coord-r5a-it') },
    { id: 'log-coord-r5b', user_id: 'coord-r5b-it', amount: 30, description: 'R5b log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:08:00Z', user: byId('coord-r5b-it') },
    { id: 'log-canonical-own', user_id: byId('tl-canonical-it-mkt').id, amount: 30, description: 'Canonical TL own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:09:00Z', user: byId('tl-canonical-it-mkt') },
    { id: 'log-r6-own', user_id: byId('r6-tl-it-mkt').id, amount: 30, description: 'R6 TL own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:10:00Z', user: byId('r6-tl-it-mkt') },
    { id: 'log-r6-it-own', user_id: byId('r6-tl-it').id, amount: 30, description: 'R6 IT own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:11:00Z', user: byId('r6-tl-it') },
    { id: 'log-r7-generic-own', user_id: byId('r7-hr-generic').id, amount: 25, description: 'R7 generic own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:12:00Z', user: byId('r7-hr-generic') },
    { id: 'log-r7-it-own', user_id: byId('r7-hr-it-unmarked').id, amount: 25, description: 'R7 IT own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:13:00Z', user: byId('r7-hr-it-unmarked') },
    { id: 'log-r7-tl-empty-own', user_id: byId('r7-tl-empty').id, amount: 25, description: 'R7 empty TL own log', status: 'Pending', is_test: false, created_at: '2026-11-26T10:14:00Z', user: byId('r7-tl-empty') },
    { id: 'log-it-head', user_id: 'it-head', amount: 90, description: 'IT Head log', status: 'Approved', is_test: false, created_at: '2026-11-26T10:15:00Z', user: byId('it-head') },
    { id: 'log-test-it', user_id: 'test-it-member', amount: 60, description: 'Test IT log', status: 'Approved', is_test: true, created_at: '2026-11-26T10:16:00Z', user: byId('test-it-member') },
  ];

  const tasks = [
    { id: 'task-it', title: 'IT Mission', description: 'IT desc', department: 'IT', status: 'Completed', assigned_to: 'it-member', assigned_by: byId('r6-tl-it-mkt').id, task_hours: 1.0, is_test: false },
    { id: 'task-mkt', title: 'MKT Mission', description: 'MKT desc', department: 'Marketing', status: 'Pending', assigned_to: 'mkt-member', assigned_by: 'hr-head', task_hours: 1.0, is_test: false },
    { id: 'task-pm', title: 'PM Mission', description: 'PM desc', department: 'PM', status: 'Completed', assigned_to: 'pm-member', assigned_by: byId('r7-hr-generic').id, task_hours: 1.0, is_test: false },
    { id: 'task-hr', title: 'HR Mission', description: 'HR desc', department: 'HR', status: 'Pending', assigned_to: 'hr-member', assigned_by: byId('r6-tl-it-mkt').id, task_hours: 1.0, is_test: false },
    { id: 'task-r6-personal', title: 'R6 Own Task', description: 'Personal task for R6', department: 'HR', status: 'Pending', assigned_to: byId('r6-tl-it-mkt').id, assigned_by: 'hr-head', task_hours: 1.0, is_test: false },
    { id: 'task-canonical-personal', title: 'Canonical Own Task', description: 'Personal task for Canonical TL', department: 'HR', status: 'Pending', assigned_to: byId('tl-canonical-it-mkt').id, assigned_by: 'hr-head', task_hours: 1.0, is_test: false },
    { id: 'task-r7-personal', title: 'R7 Own Task', description: 'Personal task for R7', department: 'HR', status: 'Pending', assigned_to: byId('r7-hr-generic').id, assigned_by: 'hr-head', task_hours: 1.0, is_test: false },
    { id: 'task-r7-created-it', title: 'R7 Historical IT Task', description: 'Created by R7 previously', department: 'IT', status: 'Completed', assigned_to: 'it-member', assigned_by: byId('r7-hr-it-unmarked').id, task_hours: 1.0, is_test: false },
  ];

  const db = mockSupabase({ profiles, hour_logs, tasks });
  // Case-insensitive UUID lookup parity with PostgreSQL
  const origFrom = db.from.bind(db);
  db.from = (table: string) => {
    const q: any = origFrom(table);
    const origEq = q.eq.bind(q);
    q.eq = (key: string, value: any) => {
      if (table === 'profiles' && key === 'id' && typeof value === 'string') {
        q.predicates.push((row: any) => typeof row.id === 'string' && row.id.toLowerCase() === value.toLowerCase());
        return q;
      }
      return origEq(key, value);
    };
    return q;
  };
  const origRpc = db.rpc;
  db.rpc = jest.fn(async (name: string, params: any) => {
    if (name === 'recalculate_hours_atomic') {
      return { data: { message: 'User profile synchronized successfully', totalHours: 60, tasksCompleted: 0, totalPoints: 10 }, error: null };
    }
    return origRpc(name, params);
  });
  db.auth.getUser.mockImplementation(async (...args: any[]) => {
    const token = args[0];
    const resolved = byId(token);
    return resolved
      ? { data: { user: { id: resolved.id } }, error: null }
      : { data: { user: null as any }, error: { message: 'Invalid token' } as any };
  });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);

  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api/hours', hourRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/tasks', taskRoutes);

  const as = (key: string) => ({
    get: (url: string) => request(app).get(url).auth(key, { type: 'bearer' }),
    post: (url: string, body: any) => request(app).post(url).auth(key, { type: 'bearer' }).send(body),
    put: (url: string, body: any) => request(app).put(url).auth(key, { type: 'bearer' }).send(body),
    delete: (url: string) => request(app).delete(url).auth(key, { type: 'bearer' }),
  });

  return { db, app, as, byId };
}

beforeEach(() => jest.clearAllMocks());

// ═══════════════════════════════════════════════════════════════════════════
// WORK UNIT A — R6: LEGACY HR TEAM LEADER CLASSIFICATION & PARITY
// ═══════════════════════════════════════════════════════════════════════════
describe('Work Unit A (R6): Legacy HR Team Leader Classification, Normalization & Precedence', () => {
  test('classifies valid R6 profiles with runtime normalization, alias resolution, deduplication, and Coordinator title override', () => {
    const classify = (hrPolicy as any).classifyHRIdentity;
    const isLegacyTL = (hrPolicy as any).isLegacyHRTeamLeaderActor;
    const isEffectiveTL = (hrPolicy as any).isEffectiveHRTeamLeaderActor;
    const isRestricted = (hrPolicy as any).isRestrictedLegacyHRActor;

    expect(typeof classify).toBe('function');
    expect(typeof isLegacyTL).toBe('function');
    expect(typeof isEffectiveTL).toBe('function');
    expect(typeof isRestricted).toBe('function');

    // Valid R6 variants
    const validR6Cases = [
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['IT', 'Marketing'] },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['HR', '  ', 'Fake', 'PR', 'FR', 'IT', 'IT'] },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['Marketing'], title: 'HR Coordinator - IT', email: 'hr-it@enactus.com' },
    ];
    for (const actor of validR6Cases) {
      expect(isLegacyTL(actor)).toBe(true);
      expect(isEffectiveTL(actor)).toBe(true);
      expect(hrPolicy.isEffectiveHRCoordinatorActor(actor)).toBe(false);
      expect(isRestricted(actor)).toBe(false);
      expect(classify(actor)).toBe('TEAM_LEADER');
    }

    // Invalid/empty/HR-only R6 without Coordinator markers must fail closed under R7
    const failClosedToR7Cases = [
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['HR'] },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: [' hr ', 'General'] },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: [] },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: null },
      { role: 'HR', department: 'HR', position: 'Team Leader' },
      { role: 'HR', department: 'HR', position: 'Team Leader', responsible_departments: ['Unknown', ''] },
      // Non-HR department role='HR' with position=Team Leader is NOT R6 -> falls into R7
      { role: 'HR', department: 'IT', position: 'Team Leader', responsible_departments: ['IT'] },
    ];
    for (const actor of failClosedToR7Cases) {
      expect(isLegacyTL(actor)).toBe(false);
      expect(isEffectiveTL(actor)).toBe(false);
      expect(isRestricted(actor)).toBe(true);
      expect(classify(actor)).toBe('RESTRICTED_LEGACY_HR');
    }

    // Precedence exclusions: Observer / Executive and HR Head / Vice Head NEVER become Team Leader or R7
    expect(classify({ role: 'General President', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] })).toBe('OBSERVER');
    expect(classify({ role: 'Vice President', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] })).toBe('OBSERVER');
    expect(classify({ role: 'super_admin', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] })).toBe('OBSERVER');
    expect(classify({ role: 'Head', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] })).toBe('HR_LEADERSHIP');
    expect(classify({ role: 'Vice Head', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] })).toBe('HR_LEADERSHIP');
    expect(isEffectiveTL({ role: 'Head', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] })).toBe(false);
    expect(isEffectiveTL({ role: 'Vice Head', department: 'HR', position: 'Team Leader', responsible_departments: ['IT'] })).toBe(false);
  });

  test('R6 Hours: strict parity with canonical Member TL — assigned non-HR Members only, self-hours denied (implicit/explicit/case), no HR/Coordinators/recalc', async () => {
    const { as, db, byId } = setupWorld();

    // GET /api/hours exact parity between R6 [IT, Marketing] and canonical TL [IT, Marketing]
    const canonHours = await as('tl-canonical-it-mkt').get('/api/hours');
    const r6Hours = await as('r6-tl-it-mkt').get('/api/hours');
    expect(canonHours.status).toBe(200);
    expect(r6Hours.status).toBe(200);
    expect(r6Hours.body.map((l: any) => l.id).sort()).toEqual(canonHours.body.map((l: any) => l.id).sort());
    expect(r6Hours.body.map((l: any) => l.id).sort()).toEqual(['log-it-approved', 'log-it-pending', 'log-mkt-pending']);

    // Department filter respected within assigned depts and denied/empty for unauthorized depts (PM, HR)
    expect((await as('r6-tl-it-mkt').get('/api/hours?department=IT')).body.map((l: any) => l.id).sort()).toEqual(['log-it-approved', 'log-it-pending']);
    expect((await as('r6-tl-it-mkt').get('/api/hours?department=PM')).body).toEqual([]);
    expect((await as('r6-tl-it-mkt').get('/api/hours?department=HR')).body).toEqual([]);

    // Mixed R6 ['HR', ..., 'PR', 'FR', 'IT'] sees IT + PR only (not HR, not MKT, not PM)
    const mixedHours = await as('r6-tl-mixed').get('/api/hours');
    expect(mixedHours.body.map((l: any) => l.id).sort()).toEqual(['log-it-approved', 'log-it-pending', 'log-pr-pending']);

    // Overlapping Coordinator title ('HR Coordinator - IT' + responsible ['Marketing']): sees Marketing ONLY (not IT!)
    const overlapHours = await as('r6-tl-coord-overlap').get('/api/hours');
    expect(overlapHours.body.map((l: any) => l.id)).toEqual(['log-mkt-pending']);

    // Negative Hours mutations for R6: self (implicit/explicit/uppercase), HR Member, R4/R5a/R5b Coordinators, out-of-scope PM, recalculate
    const r6 = byId('r6-tl-it-mkt');
    const before = structuredClone(db.tables);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 implicit self' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 explicit self', targetUserId: r6.id })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 upper self', targetUserId: r6.id.toUpperCase() })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/hours/log-r6-own', { status: 'Approved' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').delete('/api/hours/log-r6-own')).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours/recalculate/sync', { userId: r6.id })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours/recalculate/sync', { userId: 'it-member' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 grant HR', targetUserId: 'hr-member' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 grant R4', targetUserId: 'coord-r4-it' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 grant R5a', targetUserId: 'coord-r5a-it' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 grant R5b', targetUserId: 'coord-r5b-it' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 grant PM', targetUserId: 'pm-member' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/hours/log-hr-member', { status: 'Approved' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/hours/log-coord-r4', { status: 'Approved' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/hours/log-pm-pending', { status: 'Approved' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').delete('/api/hours/log-coord-r5a')).status).toBe(403);
    expect((await as('r6-tl-it-mkt').delete('/api/hours/log-pm-pending')).status).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.tables).toEqual(before);

    // Positive Hours mutations for R6: assigned IT & Marketing Members succeed
    expect((await as('r6-tl-it-mkt').post('/api/hours', { amount: 30, description: 'R6 grant IT ok', targetUserId: 'it-member' })).status).toBe(201);
    expect((await as('r6-tl-it-mkt').put('/api/hours/log-it-pending', { status: 'Approved' })).status).toBe(200);
    expect((await as('r6-tl-it-mkt').delete('/api/hours/log-mkt-pending')).status).toBe(200);
  });

  test('R6 Users, Warnings, History, Account Deletion & Recruitment: exact canonical Team Leader parity', async () => {
    // 1. GET /api/users & ?view=squad exact parity
    {
      const { as } = setupWorld();
      const canonUsers = await as('tl-canonical-it-mkt').get('/api/users');
      const r6Users = await as('r6-tl-it-mkt').get('/api/users');
      expect(r6Users.status).toBe(200);
      expect(r6Users.body.map((u: any) => u.id).sort()).toEqual(canonUsers.body.map((u: any) => u.id).sort());
      expect(r6Users.body.map((u: any) => u.id)).toContain('it-member');
      expect(r6Users.body.map((u: any) => u.id)).toContain('mkt-member');
      expect(r6Users.body.map((u: any) => u.id)).not.toContain('pm-member');
      expect(r6Users.body.map((u: any) => u.id)).not.toContain('hr-member');
      expect(r6Users.body.map((u: any) => u.id)).not.toContain('coord-r4-it');
      expect(r6Users.body.map((u: any) => u.id)).not.toContain('r7-hr-it-unmarked');

      const canonSquad = await as('tl-canonical-it-mkt').get('/api/users?view=squad');
      const r6Squad = await as('r6-tl-it-mkt').get('/api/users?view=squad');
      expect(r6Squad.body.map((u: any) => u.id).sort()).toEqual(canonSquad.body.map((u: any) => u.id).sort());

      // Warnings insights: R6 restricted to assigned non-HR departments (no PM, no HR, no Coordinators)
      const r6Insights = await as('r6-tl-it-mkt').get('/api/users/warnings-insights');
      expect(r6Insights.status).toBe(200);
      expect(r6Insights.body.map((u: any) => u.id).sort()).toEqual(['it-member', 'mkt-member']);
    }

    // 2. Denied operations on self, HR, Coordinators, non-Members, and out-of-scope PM -> zero DB mutations
    {
      const { as, db, byId } = setupWorld();
      const r6 = byId('r6-tl-it-mkt');
      const before = structuredClone(db.tables);

      // History denied on self, HR, Coordinators, PM
      for (const targetId of [r6.id, 'hr-member', 'coord-r4-it', 'coord-r5a-it', 'coord-r5b-it', 'pm-member', 'test-it-member']) {
        expect((await as('r6-tl-it-mkt').get(`/api/users/${targetId}/history`)).status).toBe(403);
      }
      // Warnings denied on HR, Coordinators, PM, IT Head, self
      for (const targetId of ['hr-member', 'coord-r4-it', 'pm-member']) {
        expect((await as('r6-tl-it-mkt').post(`/api/users/${targetId}/warning`, { reason: 'Blocked' })).status).toBe(403);
        expect((await as('r6-tl-it-mkt').delete(`/api/users/${targetId}/warning/0`)).status).toBe(403);
      }
      expect((await as('r6-tl-it-mkt').delete(`/api/users/${r6.id}/warning/0`)).status).toBe(403);
      expect((await as('r6-tl-it-mkt').delete('/api/users/it-head/warning/0')).status).toBe(403);

      // DeleteUser denied on self, HR, Coordinators, PM
      for (const targetId of [r6.id, 'hr-member', 'coord-r4-it', 'coord-r5a-it', 'pm-member']) {
        expect((await as('r6-tl-it-mkt').delete(`/api/users/${targetId}`)).status).toBe(403);
      }
      // Recruitment denied on PM, HR, and non-Member/Coordinator/TL specialties
      const deniedRecruits = [
        { department: 'PM', role: 'Member', position: 'Member' },
        { department: 'HR', role: 'Member', position: 'Member' },
        { department: 'IT', role: 'Head', position: 'Member' },
        { department: 'IT', role: 'HR', position: 'Member' },
        { department: 'IT', role: 'Member', position: 'Team Leader', responsibleDepartments: ['IT'] },
        { department: 'IT', role: 'Member', position: 'Member', title: 'HR Coordinator - IT' },
      ];
      for (const extra of deniedRecruits) {
        expect((await as('r6-tl-it-mkt').post('/api/users', {
          name: 'Denied Recruit',
          email: 'denied-r6@enactus.com',
          password: 'fixture-password',
          ...extra,
        })).status).toBe(403);
      }
      expect(db.writes).toEqual([]);
      expect(db.auth.admin.createUser).not.toHaveBeenCalled();
      expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
      expect(db.tables).toEqual(before);
    }

    // 3. Allowed operations on assigned IT & Marketing Members
    {
      const { as } = setupWorld();
      expect((await as('r6-tl-it-mkt').get('/api/users/it-member/history')).status).toBe(200);
      expect((await as('r6-tl-it-mkt').post('/api/users/it-member/warning', { reason: 'IT conduct' })).status).toBe(200);
      expect((await as('r6-tl-it-mkt').delete('/api/users/it-member/warning/0')).status).toBe(200);
      expect((await as('r6-tl-it-mkt').post('/api/users', {
        name: 'Allowed IT Recruit',
        email: 'allowed-r6-it@enactus.com',
        password: 'fixture-password',
        role: 'Member',
        department: 'IT',
        position: 'Member',
      })).status).toBe(201);
      expect((await as('r6-tl-it-mkt').delete('/api/users/mkt-member')).status).toBe(200);
    }
  });

  test('R6 Missions: canonical TL visibility & mutation parity (no generic HR create/reopen/HR-mission edit/delete)', async () => {
    const { as, db } = setupWorld();

    // GET /api/tasks default = personal assigned tasks only; view=responsible = assigned non-HR depts only
    const r6Default = await as('r6-tl-it-mkt').get('/api/tasks');
    expect(r6Default.status).toBe(200);
    expect(r6Default.body.map((t: any) => t.id)).toEqual(['task-r6-personal']);

    const r6Resp = await as('r6-tl-it-mkt').get('/api/tasks?view=responsible');
    expect(r6Resp.status).toBe(200);
    expect(r6Resp.body.map((t: any) => t.id).sort()).toEqual(['task-it', 'task-mkt', 'task-r7-created-it']);

    const canonResp = await as('tl-canonical-it-mkt').get('/api/tasks?view=responsible');
    expect(r6Resp.body.map((t: any) => t.id).sort()).toEqual(canonResp.body.map((t: any) => t.id).sort());

    // Overlapping Coordinator title ('HR Coordinator - IT' + responsible ['Marketing']) sees Marketing only
    const overlapResp = await as('r6-tl-coord-overlap').get('/api/tasks?view=responsible');
    expect(overlapResp.body.map((t: any) => t.id)).toEqual(['task-mkt']);

    // Denied Mission mutations for R6: createTask, approve/reject/reopen, AND all Department Mission edit/delete
    // (Revision 03: HR Team Leaders are strictly observation-only on supervised Department Missions).
    const before = structuredClone(db.tables);
    expect((await as('r6-tl-it-mkt').post('/api/tasks', { title: 'Blocked R6', description: 'Should not create HR task', taskHours: 1 })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-it', { status: 'Completed' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-it', { status: 'Rejected' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-it', { status: 'Pending' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-hr/edit', { title: 'Tamper HR' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').delete('/api/tasks/task-hr')).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-pm/edit', { title: 'Tamper PM' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').delete('/api/tasks/task-pm')).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-mkt/edit', { title: 'Blocked MKT Edit' })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').delete('/api/tasks/task-mkt')).status).toBe(403);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-it/edit', { title: 'Blocked IT Edit', taskHours: 9 })).status).toBe(403);
    expect((await as('r6-tl-it-mkt').delete('/api/tasks/task-it')).status).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.tables).toEqual(before);

    // Allowed Mission operations for R6: submit and recall own legitimately assigned personal HR mission
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-r6-personal', { status: 'Submitted', submissionLink: ['https://example.com/r6'] })).status).toBe(200);
    expect((await as('r6-tl-it-mkt').put('/api/tasks/task-r6-personal', { status: 'Pending' })).status).toBe(200);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// WORK UNIT B — R7: AMBIGUOUS LEGACY HR RESTRICTION (RESTRICTED_LEGACY_HR)
// ═══════════════════════════════════════════════════════════════════════════
describe('Work Unit B (R7): Ambiguous Legacy HR Restriction (RESTRICTED_LEGACY_HR)', () => {
  const r7ActorKeys = [
    ['hr@enactus.com generic HR', 'r7-hr-generic', 'log-r7-generic-own'],
    ['unmarked role=HR in IT dept', 'r7-hr-it-unmarked', 'log-r7-it-own'],
    ['non-dept hr-admin@ email', 'r7-hr-admin-email', null],
    ['empty TL fallback', 'r7-tl-empty', 'log-r7-tl-empty-own'],
    ['HR-only TL fallback', 'r7-tl-hr-only', null],
    ['null TL fallback', 'r7-tl-null', null],
  ] as const;

  test.each(r7ActorKeys)('%s: classified strictly as RESTRICTED_LEGACY_HR with self-only organizationalScope', (_label, actorKey) => {
    const { byId } = setupWorld();
    const actor = byId(actorKey);
    const classify = (hrPolicy as any).classifyHRIdentity;
    const isRestricted = (hrPolicy as any).isRestrictedLegacyHRActor;

    expect(classify(actor)).toBe('RESTRICTED_LEGACY_HR');
    expect(isRestricted(actor)).toBe(true);
    expect(hrPolicy.isEffectiveHRCoordinatorActor(actor)).toBe(false);
    expect((hrPolicy as any).isEffectiveHRTeamLeaderActor(actor)).toBe(false);

    // organizationalScope: self ONLY
    expect(isInOrganizationalScope(actor as any, actor as any)).toBe(true);
    expect(isInOrganizationalScope(actor as any, byId('it-member') as any)).toBe(false);
    expect(isInOrganizationalScope(actor as any, byId('mkt-member') as any)).toBe(false);
    expect(isInOrganizationalScope(actor as any, byId('hr-member') as any)).toBe(false);
    expect(isInOrganizationalScope(actor as any, byId('coord-r4-it') as any)).toBe(false);
  });

  test.each(r7ActorKeys)('%s: self-only read boundaries across /auth/me, /users, /hours, /history, /tasks (zero foreign exposure)', async (_label, actorKey, ownLogId) => {
    const { as, byId } = setupWorld();
    const actor = byId(actorKey);

    // Own profile allowed
    const me = await as(actorKey).get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(actor.id);

    // GET /api/users: self-only (never org-wide); ?view=squad returns []
    const users = await as(actorKey).get('/api/users');
    expect(users.status).toBe(200);
    expect(users.body.map((u: any) => u.id)).toEqual([actor.id]);

    const squad = await as(actorKey).get('/api/users?view=squad');
    expect(squad.status).toBe(200);
    expect(squad.body).toEqual([]);

    // GET /api/hours: self-only regardless of ?department= query
    for (const url of ['/api/hours', '/api/hours?department=IT', '/api/hours?department=HR', '/api/hours?department=All']) {
      const hours = await as(actorKey).get(url);
      expect(hours.status).toBe(200);
      expect(hours.body.map((l: any) => l.id)).toEqual(ownLogId ? [ownLogId] : []);
    }

    // GET /api/users/:id/history: self allowed (200), other users denied (403)
    const ownHistory = await as(actorKey).get(`/api/users/${actor.id}/history`);
    expect(ownHistory.status).toBe(200);
    expect(ownHistory.body.profile.id).toBe(actor.id);
    for (const foreignId of ['it-member', 'mkt-member', 'hr-member', 'coord-r4-it']) {
      expect((await as(actorKey).get(`/api/users/${foreignId}/history`)).status).toBe(403);
    }

    // GET /api/users/warnings-insights: denied (403)
    expect((await as(actorKey).get('/api/users/warnings-insights')).status).toBe(403);

    // GET /api/tasks (both default and view=responsible): personally assigned ONLY (never created-by-self foreign tasks!)
    for (const url of ['/api/tasks', '/api/tasks?view=responsible']) {
      const tasksRes = await as(actorKey).get(url);
      expect(tasksRes.status).toBe(200);
      expect(tasksRes.body.every((t: any) => (t.assignedTo?.id || t.assignedTo) === actor.id)).toBe(true);
      expect(tasksRes.body.map((t: any) => t.id)).not.toContain('task-pm');
      expect(tasksRes.body.map((t: any) => t.id)).not.toContain('task-r7-created-it');
    }
  });

  test.each(r7ActorKeys)('%s: ALL administrative mutations denied 403 across HTTP routes AND direct controllers with ZERO DB mutations', async (_label, actorKey, ownLogId) => {
    const { as, db, byId } = setupWorld();
    const actor = byId(actorKey);
    const before = structuredClone(db.tables);

    // 1. Hours mutations denied (self AND foreign)
    expect((await as(actorKey).post('/api/hours', { amount: 30, description: 'R7 self create' })).status).toBe(403);
    expect((await as(actorKey).post('/api/hours', { amount: 30, description: 'R7 explicit self', targetUserId: actor.id })).status).toBe(403);
    expect((await as(actorKey).post('/api/hours', { amount: 30, description: 'R7 grant IT', targetUserId: 'it-member' })).status).toBe(403);
    expect((await as(actorKey).put('/api/hours/log-it-pending', { status: 'Approved' })).status).toBe(403);
    expect((await as(actorKey).delete('/api/hours/log-it-pending')).status).toBe(403);
    if (ownLogId) {
      expect((await as(actorKey).put(`/api/hours/${ownLogId}`, { status: 'Approved' })).status).toBe(403);
      expect((await as(actorKey).delete(`/api/hours/${ownLogId}`)).status).toBe(403);
    }
    expect((await as(actorKey).post('/api/hours/recalculate/sync', { userId: 'it-member' })).status).toBe(403);
    expect((await as(actorKey).post('/api/hours/recalculate/sync', { userId: actor.id })).status).toBe(403);

    // 2. Warning mutations denied
    expect((await as(actorKey).post('/api/users/it-member/warning', { reason: 'R7 warn' })).status).toBe(403);
    expect((await as(actorKey).post('/api/users/hr-member/warning', { reason: 'R7 warn HR' })).status).toBe(403);
    expect((await as(actorKey).delete('/api/users/it-member/warning/0')).status).toBe(403);
    expect((await as(actorKey).delete(`/api/users/${actor.id}/warning/0`)).status).toBe(403);

    // 3. Recruitment & account deletion denied
    expect((await as(actorKey).post('/api/users', {
      name: 'R7 Recruit',
      email: `r7-rec-${actorKey}@enactus.com`,
      password: 'fixture-password',
      role: 'Member',
      department: 'IT',
      position: 'Member',
    })).status).toBe(403);
    expect((await as(actorKey).delete('/api/users/it-member')).status).toBe(403);
    expect((await as(actorKey).delete(`/api/users/${actor.id}`)).status).toBe(403);

    // 4. Mission administrative mutations denied (including historically created tasks!)
    expect((await as(actorKey).post('/api/tasks', { title: 'R7 Mission', description: 'Should fail', taskHours: 1 })).status).toBe(403);
    expect((await as(actorKey).put('/api/tasks/task-pm', { status: 'Completed' })).status).toBe(403);
    expect((await as(actorKey).put('/api/tasks/task-pm', { status: 'Rejected' })).status).toBe(403);
    expect((await as(actorKey).put('/api/tasks/task-pm', { status: 'Pending' })).status).toBe(403);
    expect((await as(actorKey).put('/api/tasks/task-pm/edit', { title: 'R7 Edit' })).status).toBe(403);
    expect((await as(actorKey).delete('/api/tasks/task-pm')).status).toBe(403);
    expect((await as(actorKey).put('/api/tasks/task-r7-created-it/edit', { title: 'R7 Edit IT' })).status).toBe(403);
    expect((await as(actorKey).delete('/api/tasks/task-r7-created-it')).status).toBe(403);

    // 5. Direct controller bypass checks (defense-in-depth independent of route middleware)
    expect((await invoke(submitHours, actor, { amount: 30, description: 'Direct bypass' })).statusCode).toBe(403);
    expect((await invoke(updateHourStatus, actor, { status: 'Approved' }, { id: 'log-it-pending' })).statusCode).toBe(403);
    expect((await invoke(deleteHourLog, actor, {}, { id: 'log-it-pending' })).statusCode).toBe(403);
    expect((await invoke(recalculateUserHours, actor, { userId: 'it-member' })).statusCode).toBe(403);
    expect((await invoke(addWarning, actor, { reason: 'Direct bypass' }, { id: 'it-member' })).statusCode).toBe(403);
    expect((await invoke(deleteWarning, actor, {}, { id: 'it-member', index: '0' })).statusCode).toBe(403);
    expect((await invoke(createUser, actor, { name: 'Direct', email: 'd@enactus.com', password: 'fixture-password', role: 'Member', department: 'IT', position: 'Member' })).statusCode).toBe(403);
    expect((await invoke(deleteUser, actor, {}, { id: 'it-member' })).statusCode).toBe(403);
    expect((await invoke(getWarningsInsights, actor)).statusCode).toBe(403);
    expect((await invoke(createTask, actor, { title: 'Direct', description: 'Direct bypass mission', taskHours: 1 })).statusCode).toBe(403);
    expect((await invoke(editTask, actor, { title: 'Direct' }, { id: 'task-pm' })).statusCode).toBe(403);
    expect((await invoke(deleteTask, actor, {}, { id: 'task-pm' })).statusCode).toBe(403);
    expect((await invoke(updateTask, actor, { status: 'Pending' }, { id: 'task-pm' })).statusCode).toBe(403);

    // Zero database mutations across ALL denied attempts
    expect(db.writes).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
    expect(db.auth.admin.deleteUser).not.toHaveBeenCalled();
    expect(db.tables).toEqual(before);
  });

  test('Preservation controls: R4/R5a/R5b Coordinators, HR Head/Vice Head parity, and Observers remain completely intact', async () => {
    // Confirmed Coordinators retain assigned IT operations
    for (const coordKey of ['coord-r4-it', 'coord-r5a-it', 'coord-r5b-it']) {
      const { as } = setupWorld();
      expect((await as(coordKey).post('/api/hours', { amount: 30, description: 'Coord IT ok', targetUserId: 'it-member' })).status).toBe(201);
      expect((await as(coordKey).post('/api/users/it-member/warning', { reason: 'Coord warn ok' })).status).toBe(200);
      expect((await as(coordKey).post('/api/hours/recalculate/sync', { userId: 'it-member' })).status).toBe(403);
    }

    // HR Head & HR Vice Head (even with overlapping position=Team Leader) retain identical full HR-dept oversight
    for (const targetId of ['hr-member', 'coord-r4-it', 'coord-r5a-it', 'r6-tl-it', 'r7-hr-generic']) {
      const runLeader = async (leaderKey: 'hr-head' | 'hr-vice') => {
        const { as, byId } = setupWorld();
        const tid = byId(targetId).id;
        return {
          grant: (await as(leaderKey).post('/api/hours', { amount: 20, description: 'HR oversight', targetUserId: tid })).status,
          recalc: (await as(leaderKey).post('/api/hours/recalculate/sync', { userId: tid })).status,
          hist: (await as(leaderKey).get(`/api/users/${tid}/history`)).status,
          insights: (await as(leaderKey).get('/api/users/warnings-insights')).status,
        };
      };
      const h = await runLeader('hr-head');
      const v = await runLeader('hr-vice');
      expect(h).toEqual(v);
      expect(h).toEqual({ grant: 201, recalc: 200, hist: 200, insights: 200 });
    }

    // Observers (even with HR + Team Leader overlap) remain read-only in Hours
    for (const obsKey of ['gp', 'vp', 'super-admin']) {
      const { as, db } = setupWorld();
      expect((await as(obsKey).get('/api/hours')).status).toBe(200);
      expect((await as(obsKey).post('/api/hours', { amount: 30, description: 'Obs block', targetUserId: 'it-member' })).status).toBe(403);
      expect(db.writes).toEqual([]);
    }
  });
});
