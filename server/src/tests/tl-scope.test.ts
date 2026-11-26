jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { getUsers } from '../controllers/userController';
import { getHours } from '../controllers/hourController';
import { mockSupabase, profile } from './helpers/mockSupabase';

const member = (id: string, department: string, extra: Record<string, any> = {}) =>
  profile(id, { name: id, role: 'Member', department, position: 'Member', is_highboard: false, ...extra });

function setupRoster() {
  const rows = [
    member('it-member', 'IT'),
    member('pr-member', 'PR'),
    member('fr-member', 'FR'),
    member('hr-member', 'HR'),
    member('marketing-member', 'Marketing'),
    member('tl-caller', 'HR', { position: 'Team Leader', responsible_departments: ['IT', 'PR', 'FR'] }),
    member('test-it-member', 'IT', { is_test: true }),
  ];

  const hourLogs = [
    { id: 'log-it', user_id: 'it-member', amount: 60, description: 'IT work', status: 'Approved', is_test: false, created_at: '2026-11-20T10:00:00Z', user: rows[0] },
    { id: 'log-pr', user_id: 'pr-member', amount: 90, description: 'PR work', status: 'Approved', is_test: false, created_at: '2026-11-20T10:00:00Z', user: rows[1] },
    { id: 'log-fr', user_id: 'fr-member', amount: 120, description: 'FR work', status: 'Approved', is_test: false, created_at: '2026-11-20T10:00:00Z', user: rows[2] },
    { id: 'log-hr', user_id: 'hr-member', amount: 45, description: 'HR work', status: 'Approved', is_test: false, created_at: '2026-11-20T10:00:00Z', user: rows[3] },
    { id: 'log-tl', user_id: 'tl-caller', amount: 180, description: 'TL own HR work', status: 'Approved', is_test: false, created_at: '2026-11-20T10:00:00Z', user: rows[5] },
  ];

  const db = mockSupabase({ profiles: rows, hour_logs: hourLogs });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}

async function invokeGetUsers(actor: any, query: any = {}) {
  const req: any = { user: actor, query };
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) { this.statusCode = code; return this; },
    json(body: any) { this.body = body; return this; },
  };
  await getUsers(req, res);
  return res;
}

async function invokeGetHours(actor: any, query: any = {}) {
  const req: any = { user: actor, query };
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) { this.statusCode = code; return this; },
    json(body: any) { this.body = body; return this; },
  };
  await getHours(req, res);
  return res;
}

describe('TASK-TL-SCOPE-01: HR Team Leader Roster & List Visibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('AC-01: getUsers called by Member HR + TL with [IT, PR, FR] returns only IT, PR, FR and excludes caller own HR profile', async () => {
    setupRoster();
    const actor = profile('tl-caller', {
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT', 'PR', 'FR'],
    });

    const res = await invokeGetUsers(actor);
    expect(res.statusCode).toBe(200);
    const returnedIds = res.body.map((u: any) => u.id).sort();
    expect(returnedIds).toEqual(['fr-member', 'it-member', 'pr-member']);
    expect(returnedIds).not.toContain('tl-caller');
    expect(returnedIds).not.toContain('hr-member');
    expect(returnedIds).not.toContain('test-it-member');
  });

  test('AC-02: getUsers and getUsers?view=squad include HR when HR is explicitly in responsible_departments', async () => {
    setupRoster();
    const actor = profile('tl-caller', {
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['HR', 'IT'],
    });

    const resDefault = await invokeGetUsers(actor);
    expect(resDefault.statusCode).toBe(200);
    const defaultIds = resDefault.body.map((u: any) => u.id).sort();
    expect(defaultIds).toEqual(['hr-member', 'it-member', 'tl-caller']);

    const resSquad = await invokeGetUsers(actor, { view: 'squad' });
    expect(resSquad.statusCode).toBe(200);
    const squadIds = resSquad.body.map((u: any) => u.id).sort();
    expect(squadIds).toEqual(['hr-member', 'it-member', 'tl-caller']);
  });

  test('AC-03: getUsers?view=squad called by Member HR + TL with [IT, PR, FR] excludes HR and caller', async () => {
    setupRoster();
    const actor = profile('tl-caller', {
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT', 'PR', 'FR'],
    });

    const res = await invokeGetUsers(actor, { view: 'squad' });
    expect(res.statusCode).toBe(200);
    const returnedIds = res.body.map((u: any) => u.id).sort();
    expect(returnedIds).toEqual(['fr-member', 'it-member', 'pr-member']);
    expect(returnedIds).not.toContain('tl-caller');
  });

  test('AC-04: getHours called by Member HR + TL with [IT, PR, FR] returns only logs for users in IT, PR, FR and excludes caller HR logs', async () => {
    setupRoster();
    const actor = profile('tl-caller', {
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT', 'PR', 'FR'],
    });

    const res = await invokeGetHours(actor);
    expect(res.statusCode).toBe(200);
    const logIds = res.body.map((l: any) => l.id).sort();
    expect(logIds).toEqual(['log-fr', 'log-it', 'log-pr']);
    expect(logIds).not.toContain('log-tl');
    expect(logIds).not.toContain('log-hr');
  });

  test('AC-05: Member HR with position = Team Leader and empty responsible_departments falls back to Self only without error', async () => {
    setupRoster();
    const actor = profile('tl-caller', {
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: [],
    });

    const resUsers = await invokeGetUsers(actor);
    expect(resUsers.statusCode).toBe(200);
    expect(resUsers.body.map((u: any) => u.id)).toEqual(['tl-caller']);

    const resHours = await invokeGetHours(actor);
    expect(resHours.statusCode).toBe(200);
    expect(resHours.body.map((l: any) => l.id)).toEqual(['log-tl']);
  });
});
