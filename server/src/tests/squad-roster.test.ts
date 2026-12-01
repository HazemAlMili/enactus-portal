jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { getUsers } from '../controllers/userController';
import { mockSupabase, profile } from './helpers/mockSupabase';

const member = (id: string, department: string, extra: Record<string, any> = {}) =>
  profile(id, { name: id, role: 'Member', department, position: 'Member', is_highboard: false, ...extra });

function setup() {
  const rows = [
    member('it-member', 'IT'), member('it-ui', 'IT', { team: 'UI/UX' }),
    member('hr-member', 'HR'), member('pr-member', 'PR'), member('marketing-member', 'Marketing'),
    member('hr-leader', 'HR', { position: 'Team Leader', responsible_departments: ['PR'] }),
    member('flagged-highboard', 'IT', { is_highboard: true }), member('test-member', 'IT', { is_test: true }),
    ...['Head', 'Vice Head', 'HR', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'super_admin']
      .map((role, i) => profile('leadership-' + i, { role, department: 'IT', is_highboard: i % 2 === 0 })),
  ];
  const db = mockSupabase({ profiles: rows });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}

async function list(actor: any, query: any = { view: 'squad' }) {
  const req: any = { user: actor, query };
  const res: any = { statusCode: 200, body: undefined, status(code: number) { this.statusCode = code; return this; }, json(body: any) { this.body = body; return this; } };
  await getUsers(req, res);
  return res;
}
const ids = (res: any): string[] => res.body.map((u: any) => u.id).sort();

describe('Owner-confirmed member-only Squad scope', () => {
  test.each(['General President', 'Vice President', 'super_admin'])('%s sees all real members, excluding leadership and flagged highboard', async role => {
    const db = setup();
    const result = await list(profile('caller', { role, department: null }));
    expect(result.statusCode).toBe(200);
    expect(ids(result)).toEqual(['hr-leader', 'hr-member', 'it-member', 'it-ui', 'marketing-member', 'pr-member']);
    expect(db.writes).toEqual([]);
  });

  test.each(['Head', 'Vice Head'])('%s remains own-department scoped despite forged query and responsibility', async role => {
    setup();
    const result = await list(profile('caller', { role, department: 'IT', responsible_departments: ['PR'] }),
      { view: 'squad', department: 'PR', role: 'General President', is_test: 'true' });
    expect(ids(result)).toEqual(['it-member', 'it-ui']);
  });

  test.each(['Head', 'Vice Head'])('HR %s keeps identical organization-wide member observation and foreign field minimization', async role => {
    setup();
    const result = await list(profile('caller', { role, department: 'HR' }));
    expect(ids(result)).toEqual(['hr-leader', 'hr-member', 'it-member', 'it-ui', 'marketing-member', 'pr-member']);
    const foreign = result.body.find((u: any) => u.id === 'it-member');
    expect(foreign).toMatchObject({ role: 'Member', department: 'IT' });
    for (const field of ['email', 'warnings', 'hoursApproved', 'responsibleDepartments', 'isHighboard']) expect(foreign).not.toHaveProperty(field);
    expect(result.body.find((u: any) => u.id === 'hr-member')).toHaveProperty('hoursApproved');
  });

  test.each(['Operation Director', 'Creative Director'])('retired %s is denied 403 on ?view=squad and default /api/users', async role => {
    const db = setup();
    const squadRes = await list(profile('caller', { role, department: null }), { view: 'squad' });
    expect(squadRes.statusCode).toBe(403);
    const defaultRes = await list(profile('caller', { role, department: null }), {});
    expect(defaultRes.statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });

  test.each([
    ['HR', { position: 'Member', email: 'hr-it@enactus.com' }, ['it-member', 'it-ui']],
    ['Member', { department: 'HR', position: 'Team Leader', responsible_departments: ['PR'] }, ['pr-member']],
    ['Member', { department: 'HR', title: 'HR Coordinator - IT', position: 'Member' }, ['it-member', 'it-ui']],
    ['Member', { department: 'IT', position: 'Member' }, []],
  ])('preserves existing %s responsibility scope (%j)', async (role, overrides, expected) => {
    setup();
    const actor = profile(role === 'Member' && (overrides as any).position === 'Team Leader' ? 'hr-leader' : 'caller', { role, ...overrides as object });
    expect(ids(await list(actor))).toEqual(expected);
  });

  test('HR Coordinator (canonical & legacy) sees supervised department members ONLY in ?view=squad (never themselves) while keeping self in default /api/users', async () => {
    const db = setup();
    const coord = member('coord-it', 'HR', { title: 'HR Coordinator - IT' });
    const legacyCoord = profile('legacy-coord-it', { name: 'legacy-coord-it', role: 'HR', department: 'IT', position: 'Member', title: 'HR Coordinator - IT', is_highboard: false });
    db.tables.profiles.push(coord, legacyCoord);

    // Crew Teams (?view=squad): supervised IT members only (never self)
    expect(ids(await list(coord, { view: 'squad' }))).toEqual(['it-member', 'it-ui']);
    expect(ids(await list(legacyCoord, { view: 'squad' }))).toEqual(['it-member', 'it-ui']);

    // Default /api/users (Hours/Departments): preserves self + supervised dept
    expect(ids(await list(coord, {}))).toContain('coord-it');
    expect(ids(await list(coord, {}))).toContain('it-member');
    expect(ids(await list(legacyCoord, {}))).toContain('legacy-coord-it');
    expect(ids(await list(legacyCoord, {}))).toContain('it-member');
  });

  test('test partition remains independent and cannot request real members', async () => {
    setup();
    const result = await list(profile('caller', { role: 'Vice President', is_test: true }), { view: 'squad', is_test: 'false' });
    expect(ids(result)).toEqual(['test-member']);
  });

  test('shared default list retains legitimate leadership recipients for other pages', async () => {
    setup();
    const actor = profile('caller', { role: 'Head', department: 'IT' });
    const result = await list(actor, {});
    expect(ids(result)).toContain('leadership-0');
    expect(ids(result)).toContain('leadership-1');
    expect(ids(result)).not.toContain('leadership-7');
    expect(ids(result)).not.toContain('test-member');
  });

  test('leadership-only data produces a successful empty roster', async () => {
    const db = mockSupabase({ profiles: [profile('head', { role: 'Head', department: 'IT', is_highboard: true })] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    expect((await list(profile('caller', { role: 'Vice President' }))).body).toEqual([]);
    expect(db.writes).toEqual([]);
  });

  test('a failed database query is not reported as an empty successful roster', async () => {
    const db = setup(); db.failNext('profiles');
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try { expect((await list(profile('caller', { role: 'Vice President' }))).statusCode).toBe(500); }
    finally { spy.mockRestore(); }
  });
});
