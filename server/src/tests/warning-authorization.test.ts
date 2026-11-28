jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import userRoutes from '../routes/userRoutes';
import { addWarning, deleteWarning } from '../controllers/userController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

const seedWarning = (reason = 'Existing warning') => ({
  reason,
  date: '2026-11-20T00:00:00.000Z',
  issuer: 'HR Head',
});

const makeFixtures = () => [
  profile('tl-it', {
    name: 'TL IT',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: ['IT'],
    warnings: [seedWarning('TL self warning')],
  }),
  profile('tl-multi', {
    name: 'TL Multi',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: ['IT', 'Marketing'],
    warnings: [],
  }),
  profile('tl-prfr', {
    name: 'TL PR-FR',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: ['PR-FR'],
    warnings: [],
  }),
  profile('tl-pr-legacy', {
    name: 'TL Legacy PR',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: [' PR '],
    warnings: [],
  }),
  profile('tl-hr', {
    name: 'TL HR',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: ['HR'],
    warnings: [seedWarning('TL HR self warning')],
  }),
  profile('tl-hr-it', {
    name: 'TL HR IT',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: ['HR', 'IT'],
    warnings: [seedWarning('TL HR IT self warning')],
  }),
  profile('tl-empty', {
    name: 'TL Empty',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: [],
    warnings: [],
  }),
  profile('tl-null', {
    name: 'TL Null',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: null,
    warnings: [],
  }),
  profile('tl-whitespace', {
    name: 'TL Blank Entries',
    role: 'Member',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: ['  ', '', 123],
    warnings: [],
  }),
  profile('tl-coord-dual', {
    name: 'Dual CO TL',
    role: 'Member',
    department: 'HR',
    title: 'HR Coordinator - IT',
    position: 'Team Leader',
    responsible_departments: ['Marketing'],
    warnings: [],
  }),
  profile('tl-coord-dual-empty', {
    name: 'Dual CO TL Empty',
    role: 'Member',
    department: 'HR',
    title: 'HR Coordinator - IT',
    position: 'Team Leader',
    responsible_departments: [],
    warnings: [],
  }),
  profile('hr-head', {
    name: 'HR Head',
    role: 'Head',
    department: 'HR',
    position: 'Member',
    responsible_departments: [],
    warnings: [],
  }),
  profile('hr-vice', {
    name: 'HR Vice',
    role: 'Vice Head',
    department: 'HR',
    position: 'Member',
    responsible_departments: [],
    warnings: [seedWarning('HR Vice legacy warning')],
  }),
  profile('hr-coord-it', {
    name: 'HR Coord IT',
    role: 'Member',
    department: 'HR',
    title: 'HR Coordinator - IT',
    position: 'Member',
    responsible_departments: [],
    warnings: [seedWarning('HR Coord warning')],
  }),
  profile('hr-role', {
    name: 'HR Role Account',
    role: 'HR',
    department: 'HR',
    position: 'Member',
    responsible_departments: [],
    warnings: [],
  }),
  profile('hr-role-tl-empty', {
    name: 'HR Role TL Empty',
    role: 'HR',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: [],
    warnings: [seedWarning('HR Role TL Empty self')],
  }),
  profile('hr-role-tl-it', {
    name: 'HR Role TL IT',
    role: 'HR',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: ['IT'],
    warnings: [seedWarning('HR Role TL IT self')],
  }),
  profile('hr-head-tl-pos', {
    name: 'HR Head With TL Position',
    role: 'Head',
    department: 'HR',
    position: 'Team Leader',
    responsible_departments: [],
    warnings: [],
  }),
  profile('super-admin', {
    name: 'Observer Root',
    role: 'super_admin',
    department: 'General',
    position: 'Member',
    warnings: [],
  }),
  profile('it-member', {
    name: 'IT Member',
    role: 'Member',
    department: 'IT',
    warnings: [seedWarning('IT warning')],
  }),
  profile('mkt-member', {
    name: 'Marketing Member',
    role: 'Member',
    department: 'Marketing',
    warnings: [seedWarning('Marketing warning')],
  }),
  profile('pm-member', {
    name: 'PM Member',
    role: 'Member',
    department: 'PM',
    warnings: [seedWarning('PM warning')],
  }),
  profile('pr-member', {
    name: 'Legacy PR Member',
    role: 'Member',
    department: 'PR',
    warnings: [seedWarning('PR warning')],
  }),
  profile('fr-member', {
    name: 'Legacy FR Member',
    role: 'Member',
    department: 'FR',
    warnings: [seedWarning('FR warning')],
  }),
  profile('prfr-member', {
    name: 'PR-FR Member',
    role: 'Member',
    department: 'PR-FR',
    warnings: [seedWarning('PR-FR warning')],
  }),
  profile('hr-member', {
    name: 'HR Member',
    role: 'Member',
    department: 'HR',
    warnings: [seedWarning('HR member warning')],
  }),
  profile('it-head', {
    name: 'IT Head',
    role: 'Head',
    department: 'IT',
    warnings: [seedWarning('IT Head legacy warning')],
  }),
  profile('test-it-member', {
    name: 'Test IT Member',
    role: 'Member',
    department: 'IT',
    is_test: true,
    warnings: [seedWarning('Test warning')],
  }),
];

const setup = () => {
  const db = mockSupabase({ profiles: makeFixtures() });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const byId = (id: string) => db.tables.profiles.find((row) => row.id === id)!;
  return { db, byId };
};

beforeEach(() => jest.clearAllMocks());

describe('SEC-06 / DEF-BASE-02 Team Leader warning authorization (D1-D5)', () => {
  describe('FR-02 & FR-06: Team Leader assigned department scope', () => {
    test.each([
      ['tl-it', 'it-member', 'single dept IT -> IT Member'],
      ['tl-multi', 'it-member', 'multi dept [IT, Marketing] -> IT Member'],
      ['tl-multi', 'mkt-member', 'multi dept [IT, Marketing] -> Marketing Member'],
      ['tl-prfr', 'pr-member', 'canonical PR-FR -> legacy PR Member'],
      ['tl-prfr', 'fr-member', 'canonical PR-FR -> legacy FR Member'],
      ['tl-prfr', 'prfr-member', 'canonical PR-FR -> PR-FR Member'],
      ['tl-pr-legacy', 'prfr-member', 'trimmed legacy PR -> PR-FR Member'],
      ['tl-pr-legacy', 'fr-member', 'trimmed legacy PR -> FR Member'],
      ['tl-hr-it', 'it-member', 'legacy mixed [HR, IT] retains non-HR IT Member scope'],
    ])('ALLOWS addWarning and deleteWarning for %s -> %s (%s)', async (actorId, targetId) => {
      const { db, byId } = setup();
      const actor = byId(actorId);
      const beforeCount = byId(targetId).warnings.length;

      const addRes = await invoke(addWarning, actor, { reason: 'Authorized warning' }, { id: targetId });
      expect(addRes.statusCode).toBe(200);
      expect(byId(targetId).warnings).toHaveLength(beforeCount + 1);

      const delRes = await invoke(deleteWarning, actor, {}, { id: targetId, index: '0' });
      expect(delRes.statusCode).toBe(200);
      expect(byId(targetId).warnings).toHaveLength(beforeCount);
      expect(db.writes.filter((w) => w.action === 'update')).toHaveLength(2);
    });

    test.each([
      ['tl-it', 'mkt-member', 'IT TL -> Marketing Member'],
      ['tl-it', 'hr-member', 'IT TL -> HR Member'],
      ['tl-it', 'hr-coord-it', 'IT TL -> HR Coordinator (HR dept)'],
      ['tl-multi', 'pm-member', 'Multi [IT, Marketing] TL -> PM Member'],
      ['tl-hr', 'it-member', 'Legacy HR-only TL -> IT Member'],
      ['tl-hr', 'hr-member', 'Legacy HR-only TL -> HR Member (HR stripped)'],
      ['tl-hr', 'hr-coord-it', 'Legacy HR-only TL -> HR Coordinator (HR stripped)'],
      ['tl-hr-it', 'hr-member', 'Legacy mixed [HR, IT] TL -> HR Member (HR stripped)'],
      ['tl-hr-it', 'hr-coord-it', 'Legacy mixed [HR, IT] TL -> HR Coordinator (HR stripped)'],
      ['tl-prfr', 'it-member', 'PR-FR TL -> IT Member'],
    ])('DENIES (403) addWarning and deleteWarning with zero DB writes for %s -> %s (%s)', async (actorId, targetId) => {
      const { db, byId } = setup();
      const actor = byId(actorId);
      const originalWarnings = structuredClone(byId(targetId).warnings);

      const addRes = await invoke(addWarning, actor, { reason: 'Out-of-scope add' }, { id: targetId });
      expect(addRes.statusCode).toBe(403);

      const delRes = await invoke(deleteWarning, actor, {}, { id: targetId, index: '0' });
      expect(delRes.statusCode).toBe(403);

      expect(byId(targetId).warnings).toEqual(originalWarnings);
      expect(db.writes).toEqual([]);
    });
  });

  describe('FR-03 (D3): Empty, null, missing, or invalid responsible_departments denied with 403', () => {
    test.each(['tl-empty', 'tl-null', 'tl-whitespace'])('DENIES both addWarning and deleteWarning for %s with zero writes', async (actorId) => {
      const { db, byId } = setup();
      const actor = byId(actorId);
      const original = structuredClone(byId('it-member').warnings);

      const addRes = await invoke(addWarning, actor, { reason: 'Empty TL' }, { id: 'it-member' });
      expect(addRes.statusCode).toBe(403);

      const addHeadRes = await invoke(addWarning, actor, { reason: 'Empty TL on Head' }, { id: 'it-head' });
      expect(addHeadRes.statusCode).toBe(403);

      const delRes = await invoke(deleteWarning, actor, {}, { id: 'it-member', index: '0' });
      expect(delRes.statusCode).toBe(403);

      expect(byId('it-member').warnings).toEqual(original);
      expect(db.writes).toEqual([]);
    });

    test('DENIES Team Leader with undefined responsible_departments property', async () => {
      const { db } = setup();
      const missingRespActor = profile('tl-missing', {
        role: 'Member',
        department: 'HR',
        position: 'Team Leader',
      });
      delete missingRespActor.responsible_departments;

      expect((await invoke(addWarning, missingRespActor, { reason: 'Missing' }, { id: 'it-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, missingRespActor, {}, { id: 'it-member', index: '0' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    });
  });

  describe('FR-04 (D4): Self-targeting protection', () => {
    test.each(['tl-it', 'tl-hr', 'tl-hr-it'])('DENIES (403) self addWarning and self deleteWarning for %s even when HR is assigned', async (actorId) => {
      const { db, byId } = setup();
      const actor = byId(actorId);
      const original = structuredClone(actor.warnings);

      const addRes = await invoke(addWarning, actor, { reason: 'Self warn' }, { id: actorId });
      expect(addRes.statusCode).toBe(403);

      const delRes = await invoke(deleteWarning, actor, {}, { id: actorId, index: '0' });
      expect(delRes.statusCode).toBe(403);

      expect(byId(actorId).warnings).toEqual(original);
      expect(db.writes).toEqual([]);
    });
  });

  describe('FR-05 (D2): Team Leader-only Member eligibility vs preserved non-TL deleteWarning', () => {
    test('DENIES Team Leader addWarning (400) and deleteWarning (403) on non-Member Head in assigned department', async () => {
      const { db, byId } = setup();
      const actor = byId('tl-it');
      const original = structuredClone(byId('it-head').warnings);

      const addRes = await invoke(addWarning, actor, { reason: 'Warn Head' }, { id: 'it-head' });
      expect(addRes.statusCode).toBe(400);

      const delRes = await invoke(deleteWarning, actor, {}, { id: 'it-head', index: '0' });
      expect(delRes.statusCode).toBe(403);

      expect(byId('it-head').warnings).toEqual(original);
      expect(db.writes).toEqual([]);
    });

    test('PRESERVES non-TL deleteWarning eligibility on non-Member targets (no global Member-only deletion rule)', async () => {
      const { byId } = setup();

      // HR Head deleting warning on HR Vice Head (HR dept, non-Member) still succeeds under D1/D2.
      const hrHeadDel = await invoke(deleteWarning, byId('hr-head'), {}, { id: 'hr-vice', index: '0' });
      expect(hrHeadDel.statusCode).toBe(200);
      expect(byId('hr-vice').warnings).toEqual([]);

      // HR Coordinator deleting warning on IT Head retains non-TL non-Member delete eligibility under D2.
      const hrCoordDel = await invoke(deleteWarning, byId('hr-coord-it'), {}, { id: 'it-head', index: '0' });
      expect(hrCoordDel.statusCode).toBe(200);
      expect(byId('it-head').warnings).toEqual([]);
    });
  });

  describe('D5: Dual-attribute Coordinator + Team Leader precedence', () => {
    test('Team Leader responsible_departments takes precedence over Coordinator title suffix', async () => {
      const { db, byId } = setup();
      const dual = byId('tl-coord-dual'); // title: HR Coordinator - IT, position: Team Leader, responsible_departments: ['Marketing']

      // IT is in Coordinator title but NOT in responsible_departments -> DENIED
      expect((await invoke(addWarning, dual, { reason: 'Via title' }, { id: 'it-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, dual, {}, { id: 'it-member', index: '0' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);

      // Marketing IS in responsible_departments -> ALLOWED
      expect((await invoke(addWarning, dual, { reason: 'Via TL scope' }, { id: 'mkt-member' })).statusCode).toBe(200);
      expect((await invoke(deleteWarning, dual, {}, { id: 'mkt-member', index: '0' })).statusCode).toBe(200);
    });

    test('Dual-attribute profile with empty responsible_departments is DENIED (no fallback to Coordinator title)', async () => {
      const { db, byId } = setup();
      const dualEmpty = byId('tl-coord-dual-empty'); // title: HR Coordinator - IT, position: Team Leader, responsible_departments: []

      expect((await invoke(addWarning, dualEmpty, { reason: 'Fallback attempt' }, { id: 'it-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, dualEmpty, {}, { id: 'it-member', index: '0' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    });

    test('role=HR + department=HR + position=Team Leader with empty responsible_departments returns 403 on POST and DELETE with zero writes', async () => {
      const { db, byId } = setup();
      const actor = byId('hr-role-tl-empty');
      const original = structuredClone(byId('it-member').warnings);

      expect((await invoke(addWarning, actor, { reason: 'HR role TL empty' }, { id: 'it-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, actor, {}, { id: 'it-member', index: '0' })).statusCode).toBe(403);
      expect(byId('it-member').warnings).toEqual(original);
      expect(db.writes).toEqual([]);
    });

    test('role=HR + department=HR + position=Team Leader with responsible_departments=[IT] allows IT Member and denies Marketing, self, and non-Member Head', async () => {
      const { db, byId } = setup();
      const actor = byId('hr-role-tl-it');
      const mktBefore = structuredClone(byId('mkt-member').warnings);
      const selfBefore = structuredClone(actor.warnings);
      const headBefore = structuredClone(byId('it-head').warnings);

      // Out-of-scope Marketing Member -> 403
      expect((await invoke(addWarning, actor, { reason: 'Foreign MKT' }, { id: 'mkt-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, actor, {}, { id: 'mkt-member', index: '0' })).statusCode).toBe(403);
      expect(byId('mkt-member').warnings).toEqual(mktBefore);

      // Self-targeting -> 403
      expect((await invoke(addWarning, actor, { reason: 'Self' }, { id: 'hr-role-tl-it' })).statusCode).toBe(400); // role='HR' is non-Member for addWarning
      expect((await invoke(deleteWarning, actor, {}, { id: 'hr-role-tl-it', index: '0' })).statusCode).toBe(403);
      expect(byId('hr-role-tl-it').warnings).toEqual(selfBefore);

      // Non-Member IT Head -> POST 400, DELETE 403
      expect((await invoke(addWarning, actor, { reason: 'Head' }, { id: 'it-head' })).statusCode).toBe(400);
      expect((await invoke(deleteWarning, actor, {}, { id: 'it-head', index: '0' })).statusCode).toBe(403);
      expect(byId('it-head').warnings).toEqual(headBefore);
      expect(db.writes).toEqual([]);

      // Assigned IT Member -> ALLOWED (200)
      expect((await invoke(addWarning, actor, { reason: 'IT ok' }, { id: 'it-member' })).statusCode).toBe(200);
      expect((await invoke(deleteWarning, actor, {}, { id: 'it-member', index: '0' })).statusCode).toBe(200);
    });

    test('Ambiguous unscoped role=HR profile (R7) is denied warning mutations across departments under FIX-10', async () => {
      const { db, byId } = setup();
      const genericHr = byId('hr-role'); // role: HR, department: HR, position: Member, no Coordinator markers

      expect((await invoke(addWarning, genericHr, { reason: 'R7 IT blocked' }, { id: 'it-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, genericHr, {}, { id: 'it-member', index: '0' })).statusCode).toBe(403);
      expect((await invoke(addWarning, genericHr, { reason: 'R7 MKT blocked' }, { id: 'mkt-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, genericHr, {}, { id: 'mkt-member', index: '0' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    });

    test('HR Head classification precedes Team Leader position (D1 preserved even if position=Team Leader)', async () => {
      const { db, byId } = setup();
      const hrHeadWithTlPos = byId('hr-head-tl-pos');

      expect((await invoke(addWarning, hrHeadWithTlPos, { reason: 'Foreign IT' }, { id: 'it-member' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
      expect((await invoke(addWarning, hrHeadWithTlPos, { reason: 'HR member ok' }, { id: 'hr-member' })).statusCode).toBe(200);
      expect((await invoke(deleteWarning, hrHeadWithTlPos, {}, { id: 'hr-member', index: '0' })).statusCode).toBe(200);
    });
  });

  describe('D1 & Unaffected roles regression', () => {
    test('HR Head and HR Vice Head retain HR-department-only warning authority', async () => {
      const { db, byId } = setup();

      for (const actorId of ['hr-head', 'hr-vice']) {
        const actor = byId(actorId);
        // Foreign department -> DENIED (403)
        expect((await invoke(addWarning, actor, { reason: 'Foreign' }, { id: 'it-member' })).statusCode).toBe(403);
        expect((await invoke(deleteWarning, actor, {}, { id: 'it-member', index: '0' })).statusCode).toBe(403);
        expect(db.writes).toEqual([]);
      }

      // HR department targets (HR Member and HR Coordinator) -> ALLOWED (200)
      expect((await invoke(addWarning, byId('hr-head'), { reason: 'HR member ok' }, { id: 'hr-member' })).statusCode).toBe(200);
      expect((await invoke(deleteWarning, byId('hr-head'), {}, { id: 'hr-member', index: '0' })).statusCode).toBe(200);
      expect((await invoke(addWarning, byId('hr-head'), { reason: 'HR coord ok' }, { id: 'hr-coord-it' })).statusCode).toBe(200);
      expect((await invoke(deleteWarning, byId('hr-head'), {}, { id: 'hr-coord-it', index: '0' })).statusCode).toBe(200);
    });

    test('Ordinary HR Coordinator retains department-specific behavior unchanged', async () => {
      const { db, byId } = setup();
      const coord = byId('hr-coord-it');

      expect((await invoke(addWarning, coord, { reason: 'Foreign dept' }, { id: 'mkt-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, coord, {}, { id: 'mkt-member', index: '0' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);

      expect((await invoke(addWarning, coord, { reason: 'Assigned dept' }, { id: 'it-member' })).statusCode).toBe(200);
      expect((await invoke(deleteWarning, coord, {}, { id: 'it-member', index: '0' })).statusCode).toBe(200);
    });

    test('Partition isolation remains enforced for Team Leaders', async () => {
      const { db, byId } = setup();
      const tlIt = byId('tl-it');

      expect((await invoke(addWarning, tlIt, { reason: 'Cross partition' }, { id: 'test-it-member' })).statusCode).toBe(403);
      expect((await invoke(deleteWarning, tlIt, {}, { id: 'test-it-member', index: '0' })).statusCode).toBe(403);
      expect(db.writes).toEqual([]);
    });

    test('CAS concurrency remains intact for authorized Team Leader writes', async () => {
      const { db, byId } = setup();
      const tlIt = byId('tl-it');

      const adds = await Promise.all(['One', 'Two'].map((reason) => invoke(addWarning, tlIt, { reason }, { id: 'it-member' })));
      expect(adds.map((r) => r.statusCode)).toEqual([200, 200]);
      expect(byId('it-member').warnings).toHaveLength(3);

      const dels = await Promise.all([1, 2].map(() => invoke(deleteWarning, tlIt, {}, { id: 'it-member', index: '0' })));
      expect(dels.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(byId('it-member').warnings).toHaveLength(2);
      expect(db.writes.filter((w) => w.action === 'update').length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('Authenticated Express route integration (protect -> authorizeHROnly -> controller)', () => {
    const buildApp = (actorId: string) => {
      const { db, byId } = setup();
      (db.auth as any).getUser = async () => ({ data: { user: { id: actorId } }, error: null });
      const app = express();
      app.use(express.json());
      app.use('/api/users', userRoutes);
      return { app, db, byId };
    };

    test('Route rejects TL cross-department, self, empty-scope, and non-Member requests while permitting assigned department', async () => {
      const tlItCtx = buildApp('tl-it');
      expect((await request(tlItCtx.app).post('/api/users/mkt-member/warning').set('Authorization', 'Bearer token').send({ reason: 'Denied' })).status).toBe(403);
      expect((await request(tlItCtx.app).delete('/api/users/mkt-member/warning/0').set('Authorization', 'Bearer token')).status).toBe(403);
      expect((await request(tlItCtx.app).post('/api/users/tl-it/warning').set('Authorization', 'Bearer token').send({ reason: 'Self' })).status).toBe(403);
      expect((await request(tlItCtx.app).delete('/api/users/it-head/warning/0').set('Authorization', 'Bearer token')).status).toBe(403);
      expect(tlItCtx.db.writes).toEqual([]);

      expect((await request(tlItCtx.app).post('/api/users/it-member/warning').set('Authorization', 'Bearer token').send({ reason: 'Allowed' })).status).toBe(200);
      expect((await request(tlItCtx.app).delete('/api/users/it-member/warning/0').set('Authorization', 'Bearer token')).status).toBe(200);

      const tlEmptyCtx = buildApp('tl-empty');
      expect((await request(tlEmptyCtx.app).post('/api/users/it-member/warning').set('Authorization', 'Bearer token').send({ reason: 'Empty' })).status).toBe(403);
      expect((await request(tlEmptyCtx.app).delete('/api/users/it-member/warning/0').set('Authorization', 'Bearer token')).status).toBe(403);
      expect(tlEmptyCtx.db.writes).toEqual([]);
    });

    test('Route preserves super_admin observer denial and non-HR Head HR_ONLY denial', async () => {
      const rootCtx = buildApp('super-admin');
      expect((await request(rootCtx.app).post('/api/users/it-member/warning').set('Authorization', 'Bearer token').send({ reason: 'Observer' })).status).toBe(403);
      expect(rootCtx.db.writes).toEqual([]);

      const headCtx = buildApp('it-head');
      expect((await request(headCtx.app).post('/api/users/it-member/warning').set('Authorization', 'Bearer token').send({ reason: 'Non-HR' })).status).toBe(403);
      expect(headCtx.db.writes).toEqual([]);
    });
  });
});
