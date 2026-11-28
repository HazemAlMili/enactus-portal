jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { getHours } from '../controllers/hourController';
import { mockSupabase, profile } from './helpers/mockSupabase';

const member = (id: string, department: string, extra: Record<string, any> = {}) =>
  profile(id, { name: id, role: 'Member', department, position: 'Member', is_highboard: false, ...extra });

function setupHoursFixture() {
  const rows = [
    member('it-member', 'IT'),
    member('pr-member', 'PR'),
    member('fr-member', 'FR'),
    member('prfr-member', 'PR-FR'),
    member('pm-member', 'PM'),
    member('mkt-member', 'Marketing'),
    member('mm-member', 'Multi-Media'),
    member('hr-member', 'HR'),
    member('hr-coord', 'HR', { title: 'HR Coordinator - IT' }),
    member('tl-caller', 'HR', { position: 'Team Leader', responsible_departments: ['IT', 'PR', 'FR'] }),
    member('test-it-member', 'IT', { is_test: true }),
  ];

  const hourLogs = [
    { id: 'log-it', user_id: 'it-member', amount: 60, description: 'IT work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:00:00Z', user: rows[0] },
    { id: 'log-pr', user_id: 'pr-member', amount: 90, description: 'PR work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:01:00Z', user: rows[1] },
    { id: 'log-fr', user_id: 'fr-member', amount: 120, description: 'FR work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:02:00Z', user: rows[2] },
    { id: 'log-prfr', user_id: 'prfr-member', amount: 75, description: 'PR-FR work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:03:00Z', user: rows[3] },
    { id: 'log-pm', user_id: 'pm-member', amount: 45, description: 'PM work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:04:00Z', user: rows[4] },
    { id: 'log-mkt', user_id: 'mkt-member', amount: 50, description: 'MKT work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:05:00Z', user: rows[5] },
    { id: 'log-mm', user_id: 'mm-member', amount: 30, description: 'MM work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:06:00Z', user: rows[6] },
    { id: 'log-hr', user_id: 'hr-member', amount: 40, description: 'HR work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:07:00Z', user: rows[7] },
    { id: 'log-coord', user_id: 'hr-coord', amount: 55, description: 'Coord work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:08:00Z', user: rows[8] },
    { id: 'log-tl', user_id: 'tl-caller', amount: 180, description: 'TL own work', status: 'Approved', is_test: false, created_at: '2026-11-26T10:09:00Z', user: rows[9] },
    { id: 'log-test-it', user_id: 'test-it-member', amount: 60, description: 'Test IT', status: 'Approved', is_test: true, created_at: '2026-11-26T10:10:00Z', user: rows[10] },
  ];

  const db = mockSupabase({ profiles: rows, hour_logs: hourLogs });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
}

async function queryHours(actor: any, query: any = {}) {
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

const logIds = (res: any) => res.body.map((l: any) => l.id).sort();

describe('DEF-BASE-01: Hours department filtering for Team Leaders and Directors', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('HR Team Leader multi-department scope [IT, PR, FR]', () => {
    const tl = profile('tl-caller', {
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT', 'PR', 'FR'],
    });

    test.each([
      ['missing query', {}],
      ['empty string', { department: '' }],
      ['whitespace only', { department: '   ' }],
      ['All', { department: 'All' }],
      ['lowercase all', { department: 'all' }],
    ])('FR-02: %s preserves all assigned departments and excludes HR/Coordinator/self/test', async (_label, query) => {
      setupHoursFixture();
      const res = await queryHours(tl, query);
      expect(res.statusCode).toBe(200);
      expect(logIds(res)).toEqual(['log-fr', 'log-it', 'log-pr', 'log-prfr']);
    });

    test.each([
      ['IT', ['log-it']],
      ['  it  ', ['log-it']],
      ['PR-FR', ['log-fr', 'log-pr', 'log-prfr']],
      ['PR', ['log-fr', 'log-pr', 'log-prfr']],
      ['fr', ['log-fr', 'log-pr', 'log-prfr']],
    ])('FR-01/FR-03: ?department=%s narrows strictly to that assigned department', async (department, expected) => {
      setupHoursFixture();
      const res = await queryHours(tl, { department });
      expect(res.statusCode).toBe(200);
      expect(logIds(res)).toEqual(expected);
    });

    test.each(['Marketing', 'HR', 'PM', 'Logistics', 'Multi-Media', 'NonExistent'])('FR-04: unauthorized ?department=%s returns empty [] (zero unauthorized records)', async (department) => {
      setupHoursFixture();
      const res = await queryHours(tl, { department });
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual([]);
    });

    test('handles array/malformed department query safely without crashing or widening scope', async () => {
      setupHoursFixture();
      const resArr = await queryHours(tl, { department: ['IT', 'Marketing'] });
      expect(resArr.statusCode).toBe(200);
      expect(logIds(resArr)).toEqual(['log-it']);

      const resObj = await queryHours(tl, { department: { bad: 'HR' } });
      expect(resObj.statusCode).toBe(200);
      expect(logIds(resObj)).toEqual(['log-fr', 'log-it', 'log-pr', 'log-prfr']);
    });
  });

  describe('HR Team Leader single-department and empty/null boundary cases', () => {
    test('single department [IT] narrows on IT and returns [] on unassigned PR-FR or HR', async () => {
      setupHoursFixture();
      const tlSingle = profile('tl-single', {
        role: 'Member',
        department: 'HR',
        position: 'Team Leader',
        responsible_departments: ['IT'],
      });
      expect(logIds(await queryHours(tlSingle, {}))).toEqual(['log-it']);
      expect(logIds(await queryHours(tlSingle, { department: 'IT' }))).toEqual(['log-it']);
      expect((await queryHours(tlSingle, { department: 'PR-FR' })).body).toEqual([]);
      expect((await queryHours(tlSingle, { department: 'HR' })).body).toEqual([]);
    });

    test('GAP-HRS-02: empty [] or null responsible_departments returns [] in getHours (zero personal hours or requested dept leakage)', async () => {
      setupHoursFixture();
      for (const resp of [[], null]) {
        const tlEmpty = profile('tl-caller', {
          role: 'Member',
          department: 'HR',
          position: 'Team Leader',
          responsible_departments: resp,
        });
        const res = await queryHours(tlEmpty, { department: 'IT' });
        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual([]);
      }
    });

    test('GAP-HRS-03: getHours for Team Leader filters strictly to role=Member in backend query (excludes leadership logs in assigned dept)', async () => {
      const db = setupHoursFixture();
      const itHead = profile('it-head', { name: 'IT Head', role: 'Head', department: 'IT', position: 'Member' });
      db.tables.profiles.push(itHead);
      db.tables.hour_logs.push({
        id: 'log-it-head', user_id: 'it-head', amount: 90, description: 'IT Head leadership log',
        status: 'Approved', is_test: false, created_at: '2026-11-26T10:11:00Z', user: itHead,
      });
      const tlSingle = profile('tl-single', {
        role: 'Member',
        department: 'HR',
        position: 'Team Leader',
        responsible_departments: ['IT'],
      });
      const res = await queryHours(tlSingle, { department: 'IT' });
      expect(res.statusCode).toBe(200);
      expect(logIds(res)).toEqual(['log-it']);
    });
  });

  describe('FR-06 (Superseded by ENACTUS-PORTAL-FIX-2026-11-28-06): Retired Directors denied 403 on all Hours reads', () => {
    test('Retired Operation Director is denied 403 across unfiltered and ?department= Hours queries', async () => {
      setupHoursFixture();
      const opDir = profile('op-dir', { role: 'Operation Director', department: 'PM' });
      for (const query of [{}, { department: 'All' }, { department: 'PR-FR' }, { department: 'pr' }, { department: 'PM' }, { department: 'IT' }]) {
        expect((await queryHours(opDir, query)).statusCode).toBe(403);
      }
    });

    test('Retired Creative Director is denied 403 across unfiltered and ?department= Hours queries', async () => {
      setupHoursFixture();
      const crDir = profile('cr-dir', { role: 'Creative Director', department: 'Marketing' });
      for (const query of [{}, { department: 'Marketing' }, { department: ' multi-media ' }, { department: 'Presentation' }, { department: 'IT' }]) {
        expect((await queryHours(crDir, query)).statusCode).toBe(403);
      }
    });
  });

  describe('FR-07: Unaffected roles retain exact existing behavior', () => {
    test('HR Head retains HR-wide oversight including Coordinators despite foreign ?department=IT', async () => {
      setupHoursFixture();
      const hrHead = profile('hr-head', { role: 'Head', department: 'HR' });
      expect(logIds(await queryHours(hrHead, { department: 'IT' }))).toEqual(['log-coord', 'log-hr', 'log-tl']);
    });

    test('Head IT remains scoped to IT only despite ?department=HR', async () => {
      setupHoursFixture();
      const itHead = profile('it-head', { role: 'Head', department: 'IT' });
      expect(logIds(await queryHours(itHead, { department: 'HR' }))).toEqual(['log-it']);
    });

    test('General President retains global department filter', async () => {
      setupHoursFixture();
      const gp = profile('gp', { role: 'General President', department: 'PM' });
      expect(logIds(await queryHours(gp, { department: 'IT' }))).toEqual(['log-it']);
      expect(logIds(await queryHours(gp, { department: 'All' }))).toHaveLength(10);
    });
  });
});
