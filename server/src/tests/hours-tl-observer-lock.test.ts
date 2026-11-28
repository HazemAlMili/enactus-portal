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
import authRoutes from '../routes/authRoutes';
import {
  submitHours,
  updateHourStatus,
  deleteHourLog,
  recalculateUserHours,
} from '../controllers/hourController';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

function setupWorld() {
  const profiles = [
    profile('tl-it', {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'TL IT',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['IT', 'PR-FR'],
      hours_approved: 60,
      points: 10,
    }),
    profile('tl-mixed', {
      id: '11111111-1111-4111-8111-111111111112',
      name: 'TL Legacy Mixed',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['HR', 'IT'],
    }),
    profile('tl-dual', {
      id: '11111111-1111-4111-8111-111111111113',
      name: 'TL Dual Coord',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      title: 'HR Coordinator - IT',
      responsible_departments: ['IT'],
    }),
    profile('tl-empty', {
      id: '11111111-1111-4111-8111-111111111114',
      name: 'TL Empty',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: [],
    }),
    profile('tl-null', {
      id: '11111111-1111-4111-8111-111111111115',
      name: 'TL Null',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: null,
    }),
    profile('tl-legacy-hr', {
      id: '11111111-1111-4111-8111-111111111116',
      name: 'TL Legacy HR',
      role: 'Member',
      department: 'HR',
      position: 'Team Leader',
      responsible_departments: ['HR'],
    }),
    profile('hr-head', { name: 'HR Head', role: 'Head', department: 'HR', position: 'Member' }),
    profile('hr-vice', { name: 'HR Vice', role: 'Vice Head', department: 'HR', position: 'Member' }),
    profile('hr-generic', { name: 'Legacy HR', role: 'HR', department: 'HR', position: 'Member', email: 'hr@enactus.com' }),
    profile('hr-coord-it', {
      name: 'HR Coord IT',
      role: 'Member',
      department: 'HR',
      position: 'Member',
      title: 'HR Coordinator - IT',
    }),
    profile('hr-member', { name: 'HR Member', role: 'Member', department: 'HR', position: 'Member' }),
    profile('it-member', { name: 'IT Member', role: 'Member', department: 'IT', position: 'Member', hours_approved: 30, points: 5 }),
    profile('it-head', { name: 'IT Head', role: 'Head', department: 'IT', position: 'Member' }),
    profile('mkt-member', { name: 'MKT Member', role: 'Member', department: 'Marketing', position: 'Member' }),
    profile('gp', { name: 'General President', role: 'General President', department: 'PM', position: 'Member' }),
    profile('vp', { name: 'Vice President', role: 'Vice President', department: 'PM', position: 'Member' }),
    profile('super-admin', { name: 'Super Admin', role: 'super_admin', department: 'General', position: 'Member' }),
    // Overlapping attributes on named observers (must NEVER bypass observer denial)
    profile('gp-hr-overlap', {
      name: 'GP HR Overlap',
      role: 'General President',
      department: 'HR',
      position: 'Team Leader',
      title: 'HR Coordinator - IT',
      responsible_departments: ['IT'],
    }),
    profile('vp-hr-overlap', {
      name: 'VP HR Overlap',
      role: 'Vice President',
      department: 'HR',
      position: 'Team Leader',
      title: 'HR Coordinator - IT',
      responsible_departments: ['IT'],
    }),
    profile('sa-hr-overlap', {
      name: 'SA HR Overlap',
      role: 'super_admin',
      department: 'HR',
      position: 'Team Leader',
      title: 'HR Coordinator - IT',
      responsible_departments: ['IT'],
    }),
    profile('test-it-member', { name: 'Test IT', role: 'Member', department: 'IT', position: 'Member', is_test: true }),
  ];

  const byKey = new Map<string, any>();
  const aliases: Record<string, string> = {
    'tl-it': '11111111-1111-4111-8111-111111111111',
    'tl-mixed': '11111111-1111-4111-8111-111111111112',
    'tl-dual': '11111111-1111-4111-8111-111111111113',
    'tl-empty': '11111111-1111-4111-8111-111111111114',
    'tl-null': '11111111-1111-4111-8111-111111111115',
    'tl-legacy-hr': '11111111-1111-4111-8111-111111111116',
  };
  for (const p of profiles) byKey.set(p.id, p);
  const byId = (key: string) => byKey.get(aliases[key] || key)!;

  const hour_logs = [
    { id: 'log-tl-pending', user_id: byId('tl-it').id, amount: 45, description: 'Pre-existing TL pending', status: 'Pending', is_test: false, created_at: '2026-11-25T10:00:00Z', user: byId('tl-it') },
    { id: 'log-tl-approved', user_id: byId('tl-it').id, amount: 60, description: 'Pre-existing TL approved', status: 'Approved', is_test: false, created_at: '2026-11-25T10:01:00Z', user: byId('tl-it') },
    { id: 'log-tl-empty', user_id: byId('tl-empty').id, amount: 30, description: 'Pre-existing empty TL log', status: 'Pending', is_test: false, created_at: '2026-11-25T10:02:00Z', user: byId('tl-empty') },
    { id: 'log-tl-dual', user_id: byId('tl-dual').id, amount: 30, description: 'Pre-existing dual TL log', status: 'Pending', is_test: false, created_at: '2026-11-25T10:03:00Z', user: byId('tl-dual') },
    { id: 'log-it-pending', user_id: 'it-member', amount: 30, description: 'IT pending work', status: 'Pending', is_test: false, created_at: '2026-11-25T10:04:00Z', user: byId('it-member') },
    { id: 'log-it-approved', user_id: 'it-member', amount: 30, description: 'IT approved work', status: 'Approved', is_test: false, created_at: '2026-11-25T10:05:00Z', user: byId('it-member') },
    { id: 'log-it-head', user_id: 'it-head', amount: 90, description: 'IT Head work', status: 'Approved', is_test: false, created_at: '2026-11-25T10:06:00Z', user: byId('it-head') },
    { id: 'log-hr-member', user_id: 'hr-member', amount: 40, description: 'HR member work', status: 'Pending', is_test: false, created_at: '2026-11-25T10:07:00Z', user: byId('hr-member') },
    { id: 'log-hr-coord', user_id: 'hr-coord-it', amount: 50, description: 'HR coord work', status: 'Pending', is_test: false, created_at: '2026-11-25T10:08:00Z', user: byId('hr-coord-it') },
    { id: 'log-mkt', user_id: 'mkt-member', amount: 25, description: 'MKT member work', status: 'Pending', is_test: false, created_at: '2026-11-25T10:09:00Z', user: byId('mkt-member') },
    { id: 'log-gp-own', user_id: 'gp', amount: 60, description: 'Pre-existing GP log', status: 'Pending', is_test: false, created_at: '2026-11-25T10:10:00Z', user: byId('gp') },
    { id: 'log-vp-own', user_id: 'vp', amount: 60, description: 'Pre-existing VP log', status: 'Pending', is_test: false, created_at: '2026-11-25T10:11:00Z', user: byId('vp') },
    { id: 'log-test-it', user_id: 'test-it-member', amount: 60, description: 'Test IT log', status: 'Approved', is_test: true, created_at: '2026-11-25T10:12:00Z', user: byId('test-it-member') },
  ];

  const db = mockSupabase({ profiles, hour_logs, tasks: [] });
  // Case-insensitive UUID lookup parity with PostgreSQL for .eq('id', ...)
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
  app.use('/api/hours', hourRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/auth', authRoutes);

  const as = (key: string) => ({
    get: (url: string) => request(app).get(url).auth(key, { type: 'bearer' }),
    post: (url: string, body: any) => request(app).post(url).auth(key, { type: 'bearer' }).send(body),
    put: (url: string, body: any) => request(app).put(url).auth(key, { type: 'bearer' }).send(body),
    delete: (url: string) => request(app).delete(url).auth(key, { type: 'bearer' }),
  });

  return { db, app, as, byId };
}

beforeEach(() => jest.clearAllMocks());

describe('FR-01: Team Leader self-hours read & history denial (with self-profile preserved)', () => {
  test('GET /api/hours returns only assigned non-HR Member logs for TL; empty/null/legacy-HR returns []', async () => {
    const { as } = setupWorld();
    const resIt = await as('tl-it').get('/api/hours');
    expect(resIt.status).toBe(200);
    expect(resIt.body.map((l: any) => l.id).sort()).toEqual(['log-it-approved', 'log-it-pending']);

    for (const key of ['tl-empty', 'tl-null', 'tl-legacy-hr']) {
      const res = await as(key).get('/api/hours');
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    }
  });

  test('GET /api/users/<own-id>/history denies TL self-history (no personal hour_logs leakage) while preserving self-profile and assigned member history', async () => {
    const { as, byId } = setupWorld();
    for (const key of ['tl-it', 'tl-empty', 'tl-dual']) {
      const ownHistory = await as(key).get(`/api/users/${byId(key).id}/history`);
      expect(ownHistory.status).toBe(403);
      expect(ownHistory.body.logs).toBeUndefined();
    }

    // Assigned non-HR Member history remains allowed
    const memberHistory = await as('tl-it').get('/api/users/it-member/history');
    expect(memberHistory.status).toBe(200);
    expect(memberHistory.body.logs.map((l: any) => l.id).sort()).toEqual(['log-it-approved', 'log-it-pending']);

    // Unrelated self-profile access remains intact
    const me = await as('tl-it').get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(byId('tl-it').id);
    const emptyUsers = await as('tl-empty').get('/api/users');
    expect(emptyUsers.status).toBe(200);
    expect(emptyUsers.body.map((u: any) => u.id)).toEqual([byId('tl-empty').id]);

    // HR Head & HR Vice Head oversight over TL history remains intact
    for (const leader of ['hr-head', 'hr-vice']) {
      const tlHist = await as(leader).get(`/api/users/${byId('tl-it').id}/history`);
      expect(tlHist.status).toBe(200);
      expect(tlHist.body.logs.map((l: any) => l.id).sort()).toEqual(['log-tl-approved', 'log-tl-pending']);
    }
  });

  test('shared organizationalScope self-check remains untouched for non-Hours modules', () => {
    const { byId } = setupWorld();
    expect(isInOrganizationalScope(byId('tl-it'), byId('tl-it'))).toBe(true);
  });
});

describe('FR-02: Team Leader self-hours mutation denial across all write routes', () => {
  const tlActors = ['tl-it', 'tl-mixed', 'tl-dual', 'tl-empty', 'tl-null', 'tl-legacy-hr'] as const;

  test.each(tlActors)('POST /api/hours denies %s implicit self, empty target, explicit self, whitespace self, and uppercase UUID self with zero DB writes', async (actorKey) => {
    const { as, db, byId } = setupWorld();
    const actor = byId(actorKey);
    const before = structuredClone(db.tables);
    const payloads = [
      { amount: 60, description: 'Implicit self hours' },
      { amount: 60, description: 'Empty target', targetUserId: '' },
      { amount: 60, description: 'Blank target', targetUserId: '   ' },
      { amount: 60, description: 'Null target', targetUserId: null },
      { amount: 60, description: 'Explicit self', targetUserId: actor.id },
      { amount: 60, description: 'Padded self', targetUserId: ` ${actor.id} ` },
      { amount: 60, description: 'Uppercase UUID self', targetUserId: actor.id.toUpperCase() },
      { amount: -30, description: 'Negative self deduct', targetUserId: actor.id },
    ];

    for (const payload of payloads) {
      const res = await as(actorKey).post('/api/hours', payload);
      expect(res.status).toBe(403);
    }
    expect(db.writes).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.tables).toEqual(before);
  });

  test('PUT /api/hours/:id and DELETE /api/hours/:id deny TL mutating pre-existing own logs (Pending & Approved) with unchanged DB', async () => {
    const { as, db } = setupWorld();
    const before = structuredClone(db.tables);

    // TL with non-empty assigned depts
    for (const logId of ['log-tl-pending', 'log-tl-approved']) {
      for (const status of ['Approved', 'Rejected', 'Pending']) {
        const resPut = await as('tl-it').put(`/api/hours/${logId}`, { status });
        expect(resPut.status).toBe(403);
      }
      const resDel = await as('tl-it').delete(`/api/hours/${logId}`);
      expect(resDel.status).toBe(403);
    }

    // Empty TL and Dual Coordinator+TL targeting their own pre-existing logs
    expect((await as('tl-empty').put('/api/hours/log-tl-empty', { status: 'Approved' })).status).toBe(403);
    expect((await as('tl-empty').delete('/api/hours/log-tl-empty')).status).toBe(403);
    expect((await as('tl-dual').put('/api/hours/log-tl-dual', { status: 'Approved' })).status).toBe(403);
    expect((await as('tl-dual').delete('/api/hours/log-tl-dual')).status).toBe(403);

    // Recalculate self denied
    expect((await as('tl-it').post('/api/hours/recalculate/sync', { userId: '11111111-1111-4111-8111-111111111111' })).status).toBe(403);

    expect(db.writes).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.tables).toEqual(before);
  });

  test('Positive controls: TL retains legitimate assigned non-HR Member workflow; HR Head & Vice Head retain TL hours oversight', async () => {
    const { as, byId } = setupWorld();

    // TL assigned non-HR Member operations succeed
    const grant = await as('tl-it').post('/api/hours', { amount: 45, description: 'Assigned IT grant', targetUserId: 'it-member' });
    expect(grant.status).toBe(201);
    expect(grant.body).toMatchObject({ user_id: 'it-member', status: 'Approved', amount: 45 });

    const approve = await as('tl-it').put('/api/hours/log-it-pending', { status: 'Approved' });
    expect(approve.status).toBe(200);
    expect(approve.body.status).toBe('Approved');

    const del = await as('tl-it').delete('/api/hours/log-it-approved');
    expect(del.status).toBe(200);

    // HR Head and HR Vice Head both manage TL's own HR hours identically
    for (const leader of ['hr-head', 'hr-vice']) {
      const world = setupWorld();
      expect((await world.as(leader).get('/api/hours')).body.map((l: any) => l.id)).toContain('log-tl-pending');
      expect((await world.as(leader).post('/api/hours', { amount: 30, description: 'HR oversight grant', targetUserId: byId('tl-it').id })).status).toBe(201);
      expect((await world.as(leader).put('/api/hours/log-tl-pending', { status: 'Approved' })).status).toBe(200);
      expect((await world.as(leader).delete('/api/hours/log-tl-approved')).status).toBe(200);
      expect((await world.as(leader).post('/api/hours/recalculate/sync', { userId: byId('tl-it').id })).status).toBe(200);
    }
  });
});

describe('FR-03: President, Vice President, and observer Super Admin are read-only in Hours', () => {
  const observerActors = [
    ['gp', 'HOURS_OBSERVATION_ONLY', true],
    ['vp', 'HOURS_OBSERVATION_ONLY', true],
    ['super-admin', 'OBSERVATION_ONLY', false],
    ['gp-hr-overlap', 'HOURS_OBSERVATION_ONLY', true],
    ['vp-hr-overlap', 'HOURS_OBSERVATION_ONLY', true],
    ['sa-hr-overlap', 'OBSERVATION_ONLY', false],
  ] as const;

  test.each(observerActors)('%s retains authorized org-wide GET /api/hours (including HR, excluding test partition)', async (actorKey, _code, supportsDeptFilter) => {
    const { as } = setupWorld();
    const allRes = await as(actorKey).get('/api/hours');
    expect(allRes.status).toBe(200);
    const ids = allRes.body.map((l: any) => l.id);
    expect(ids).toContain('log-it-pending');
    expect(ids).toContain('log-hr-member');
    expect(ids).toContain('log-hr-coord');
    expect(ids).toContain('log-tl-pending');
    expect(ids).toContain('log-mkt');
    expect(ids).not.toContain('log-test-it');

    if (supportsDeptFilter) {
      const hrRes = await as(actorKey).get('/api/hours?department=HR');
      expect(hrRes.status).toBe(200);
      expect(hrRes.body.every((l: any) => l.user.department === 'HR')).toBe(true);
      expect(hrRes.body.length).toBeGreaterThan(0);

      const itRes = await as(actorKey).get('/api/hours?department=IT');
      expect(itRes.status).toBe(200);
      expect(itRes.body.every((l: any) => l.user.department === 'IT')).toBe(true);
      expect(itRes.body.length).toBeGreaterThan(0);
    }
  });

  test.each(observerActors)('%s is denied on ALL Hours mutation HTTP routes (self, foreign, HR, crafted invalid) with zero DB side effects', async (actorKey, expectedCode) => {
    const { as, db, byId } = setupWorld();
    const before = structuredClone(db.tables);
    const actor = byId(actorKey);

    const attempts = [
      () => as(actorKey).post('/api/hours', { amount: 60, description: 'Observer self submit' }),
      () => as(actorKey).post('/api/hours', { amount: 60, description: 'Observer explicit self', targetUserId: actor.id }),
      () => as(actorKey).post('/api/hours', { amount: 60, description: 'Observer grant IT', targetUserId: 'it-member' }),
      () => as(actorKey).post('/api/hours', { amount: 60, description: 'Observer grant HR', targetUserId: 'hr-member' }),
      () => as(actorKey).post('/api/hours', { amount: 0, description: 'x' }), // crafted invalid payload still 403
      () => as(actorKey).put('/api/hours/log-it-pending', { status: 'Approved' }),
      () => as(actorKey).put('/api/hours/log-hr-member', { status: 'Rejected' }),
      () => as(actorKey).put('/api/hours/log-gp-own', { status: 'Approved' }),
      () => as(actorKey).delete('/api/hours/log-it-pending'),
      () => as(actorKey).delete('/api/hours/log-hr-member'),
      () => as(actorKey).delete('/api/hours/log-vp-own'),
      () => as(actorKey).post('/api/hours/recalculate/sync', { userId: 'it-member' }),
      () => as(actorKey).post('/api/hours/recalculate/sync', { userId: actor.id }),
    ];

    for (const run of attempts) {
      const res = await run();
      expect(res.status).toBe(403);
      expect(res.body.code).toBe(expectedCode);
    }

    expect(db.writes).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.tables).toEqual(before);
  });

  test.each([submitHours, updateHourStatus, deleteHourLog, recalculateUserHours])('direct controller %p denies GP, VP, and super_admin before touching DB', async (handler) => {
    for (const key of ['gp', 'vp', 'super-admin', 'gp-hr-overlap', 'vp-hr-overlap']) {
      const { db, byId } = setupWorld();
      const res = await invoke(
        handler,
        byId(key),
        { amount: 60, description: 'Direct controller test', targetUserId: 'it-member', status: 'Approved', userId: 'it-member' },
        { id: 'log-it-pending' }
      );
      expect(res.statusCode).toBe(403);
      expect(db.queries).toEqual([]);
      expect(db.writes).toEqual([]);
      expect(db.rpc).not.toHaveBeenCalled();
    }
  });
});

describe('FR-05: Unaffected role preservation controls & unauthenticated boundaries', () => {
  test('ambiguous legacy unprefixed role=HR (R7) is restricted to self-only Hours reads and denied all Hours writes under FIX-10', async () => {
    const { as, db } = setupWorld();
    const res = await as('hr-generic').get('/api/hours');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect((await as('hr-generic').post('/api/hours', { amount: 30, description: 'R7 own blocked' })).status).toBe(403);
    expect((await as('hr-generic').post('/api/hours', { amount: 30, description: 'R7 grant blocked', targetUserId: 'it-member' })).status).toBe(403);
    expect((await as('hr-generic').put('/api/hours/log-it-pending', { status: 'Approved' })).status).toBe(403);
    expect((await as('hr-generic').delete('/api/hours/log-mkt')).status).toBe(403);
    expect((await as('hr-generic').post('/api/hours/recalculate/sync', { userId: 'it-member' })).status).toBe(403);
    expect(db.writes).toEqual([]);
  });

  test('ordinary Member and HR Coordinator retain existing Hours behavior unchanged', async () => {
    const { as } = setupWorld();
    const ownSubmit = await as('it-member').post('/api/hours', { amount: 30, description: 'Member own session' });
    expect(ownSubmit.status).toBe(201);
    expect(ownSubmit.body.status).toBe('Pending');

    const coordGrant = await as('hr-coord-it').post('/api/hours', { amount: 30, description: 'Coord IT grant', targetUserId: 'it-member' });
    expect(coordGrant.status).toBe(201);
    expect(coordGrant.body.status).toBe('Approved');
  });

  test('unauthenticated requests remain 401 across all Hours routes with zero DB writes', async () => {
    const { app, db } = setupWorld();
    expect((await request(app).get('/api/hours')).status).toBe(401);
    expect((await request(app).post('/api/hours').send({ amount: 60, description: 'Anon' })).status).toBe(401);
    expect((await request(app).put('/api/hours/log-it-pending').send({ status: 'Approved' })).status).toBe(401);
    expect((await request(app).delete('/api/hours/log-it-pending')).status).toBe(401);
    expect((await request(app).post('/api/hours/recalculate/sync').send({ userId: 'it-member' })).status).toBe(401);
    expect(db.writes).toEqual([]);
  });
});
