jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => {
  const real = jest.requireActual('../lib/requestLimits');
  let limits = real.createRequestLimits({ limit: 2, windowMs: 60000 });
  return { ...real, __resetFixture: () => { limits = real.createRequestLimits({ limit: 2, windowMs: 60000 }); },
    coarseRequestLimiter: (req: any, res: any, next: any) => limits.coarse(req, res, next),
    authenticatedRequestLimiter: (req: any, res: any, next: any) => limits.authenticated(req, res, next) };
});
import express from 'express';
import request from 'supertest';
import rateLimit from 'express-rate-limit';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { protect } from '../middleware/authMiddleware';
import { coarseRequestLimiter } from '../lib/requestLimits';
import { mockSupabase, profile } from './helpers/mockSupabase';

function fixture() {
  (jest.requireMock('../lib/requestLimits') as any).__resetFixture();
  const db = mockSupabase({ profiles: [profile('a', { role: 'Member', department: 'IT' }), profile('b', { role: 'Member', department: 'PR' })] });
  db.auth.getUser.mockImplementation(async (token = '') => ['valid-a', 'valid-b', 'orphan'].includes(token)
    ? { data: { user: { id: token === 'orphan' ? 'missing' : token.slice(-1) } }, error: null } as any
    : { data: { user: null }, error: { message: 'Invalid fixture token' } } as any);
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const app = express();app.use(express.json());app.use(coarseRequestLimiter);
  app.get('/private', protect, (req, res) => res.json({ id: (req as any).user.id, role: (req as any).user.role }));
  app.get('/public', (_req, res) => res.json({ ok: true }));
  return { app, db };
}
const get = (app: any, token?: string) => { const r = request(app).get('/private');return token ? r.set('Authorization', 'Bearer ' + token) : r; };

describe('Owner-approved request budgets', () => {
  test('reproduces legacy shared-IP exhaustion with two otherwise legitimate callers', async () => {
    const app = express();app.use(rateLimit({ windowMs: 60000, limit: 2 }));app.get('/', (_req, res) => res.sendStatus(200));
    expect((await request(app).get('/').set('Authorization', 'Bearer valid-a')).status).toBe(200);
    expect((await request(app).get('/').set('Authorization', 'Bearer valid-b')).status).toBe(200);
    expect((await request(app).get('/').set('Authorization', 'Bearer valid-a')).status).toBe(429);
  });
  test('verified identities sharing one IP keep their own full budgets', async () => {
    const { app } = fixture();
    for (let i = 0; i < 2; i++) { expect((await get(app, 'valid-a')).status).toBe(200);expect((await get(app, 'valid-b')).status).toBe(200); }
    expect((await get(app, 'valid-a')).status).toBe(429);
    expect((await get(app, 'valid-b')).status).toBe(429);
  });
  test('an exhausted identity does not consume another identity allowance', async () => {
    const { app } = fixture();await get(app, 'valid-a');await get(app, 'valid-a');expect((await get(app, 'valid-a')).status).toBe(429);
    expect((await get(app, 'valid-b')).status).toBe(200);expect((await get(app, 'valid-b')).status).toBe(200);
  });
  test('arbitrary invalid tokens cannot select unlimited quota keys', async () => {
    const { app, db } = fixture();expect((await get(app, 'invalid-a')).status).toBe(401);expect((await get(app, 'invalid-b')).status).toBe(401);expect((await get(app, 'invalid-c')).status).toBe(429);
    expect(db.auth.getUser).toHaveBeenCalledTimes(2);
  });
  test('missing credentials remain IP limited without Auth lookups', async () => {
    const { app, db } = fixture();expect((await get(app)).status).toBe(401);expect((await get(app)).status).toBe(401);expect((await get(app)).status).toBe(429);expect(db.auth.getUser).not.toHaveBeenCalled();
  });
  test('a valid Auth identity without a profile gets no verified-user budget', async () => {
    const { app } = fixture();expect((await get(app, 'orphan')).status).toBe(401);expect((await get(app, 'orphan')).status).toBe(401);expect((await get(app, 'orphan')).status).toBe(429);
  });
  test('successful public health-style responses remain anonymous IP requests', async () => {
    const { app } = fixture();expect((await request(app).get('/public')).status).toBe(200);expect((await request(app).get('/public').set('Authorization', 'Bearer meaningless')).status).toBe(200);expect((await request(app).get('/public')).status).toBe(429);
  });
  test('forged identity headers/query do not change the authenticated quota', async () => {
    const { app } = fixture();await get(app, 'valid-a');await get(app, 'valid-a');const denied = await request(app).get('/private?userId=b&role=super_admin').set('Authorization', 'Bearer valid-a').set('X-User-Id', 'b');expect(denied.status).toBe(429);expect((await get(app, 'valid-b')).status).toBe(200);
  });
  test('the stored profile is still loaded on every allowed request', async () => {
    const { app, db } = fixture();expect((await get(app, 'valid-a')).body.role).toBe('Member');db.tables.profiles[0].role='Head';expect((await get(app, 'valid-a')).body.role).toBe('Head');expect(db.auth.getUser).toHaveBeenCalledTimes(2);
  });
  test('HOST-03: trust proxy = 1 isolates distinct X-Forwarded-For clients and prevents leftmost-header spoofing without validation errors', async () => {
    const real = jest.requireActual('../lib/requestLimits');
    const proxyLimits = real.createRequestLimits({ limit: 2, windowMs: 60000 });
    const proxyApp = express();
    proxyApp.set('trust proxy', 1);
    proxyApp.use(proxyLimits.coarse);
    proxyApp.get('/anon', (_req, res) => res.status(401).json({ message: 'Unauthorized' }));

    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // Distinct single-hop Vercel client IPs get independent budgets
      const rA1 = await request(proxyApp).get('/anon').set('X-Forwarded-For', '198.51.100.10');
      const rB1 = await request(proxyApp).get('/anon').set('X-Forwarded-For', '198.51.100.20');
      expect(rA1.status).toBe(401);
      expect(rA1.headers['ratelimit-remaining']).toBe('1');
      expect(rB1.status).toBe(401);
      expect(rB1.headers['ratelimit-remaining']).toBe('1');

      // Spoofing leftmost X-Forwarded-For values cannot bypass the single trusted rightmost hop
      const rA2 = await request(proxyApp).get('/anon').set('X-Forwarded-For', '203.0.113.1, 198.51.100.10');
      const rA3 = await request(proxyApp).get('/anon').set('X-Forwarded-For', '203.0.113.2, 198.51.100.10');
      expect(rA2.status).toBe(401);
      expect(rA2.headers['ratelimit-remaining']).toBe('0');
      expect(rA3.status).toBe(429);

      // Client B remains unaffected by Client A exhausting its bucket
      const rB2 = await request(proxyApp).get('/anon').set('X-Forwarded-For', '198.51.100.20');
      expect(rB2.status).toBe(401);
      expect(rB2.headers['ratelimit-remaining']).toBe('0');

      const erlWarnings = errSpy.mock.calls.flat().map(String).filter(s => s.includes('ERR_ERL_UNEXPECTED_X_FORWARDED_FOR'));
      expect(erlWarnings).toEqual([]);
    } finally {
      errSpy.mockRestore();
    }
  });
  test('HOST-03: server/src/index.ts enables trust proxy = 1 when VERCEL or NODE_ENV=production is set', () => {
    const prevVercel = process.env.VERCEL;
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.VERCEL = '1';
      process.env.NODE_ENV = 'test';
      let vercelApp: any;
      jest.isolateModules(() => {
        vercelApp = require('../index').default;
      });
      expect(vercelApp.get('trust proxy')).toBe(1);
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
