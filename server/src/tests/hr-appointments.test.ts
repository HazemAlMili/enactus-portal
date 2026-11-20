jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../lib/requestLimits', () => ({ markAuthenticatedForRateLimit: jest.fn(), authenticatedRequestLimiter: (_req: any, _res: any, next: any) => next() }));
import express from 'express';
import request from 'supertest';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import userRoutes from '../routes/userRoutes';
import { mockSupabase, profile } from './helpers/mockSupabase';

const base = { name: 'Synthetic HR Member', email: 'synthetic-hr@enactus.com', password: 'fixture-only-password', role: 'Member', department: 'HR', position: 'Member' };
function fixture(role: string, extra: any = {}) {
  const actor = profile('caller', { role, department: 'HR', ...extra });
  const db = mockSupabase({ profiles: [actor], tasks: [], hour_logs: [] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  const app = express(); app.use(express.json()); app.use('/api/users', userRoutes);
  return { db, post: (body: any) => request(app).post('/api/users').auth('fixture-token', { type: 'bearer' }).send(body) };
}
beforeEach(() => jest.clearAllMocks());

describe.each(['Head', 'Vice Head'])('Approved HR %s specialty appointments', role => {
  test.each([
    {}, { title: 'HR Coordinator - IT' }, { title: 'HR Coordinator - PR-FR' },
    { position: 'Team Leader', responsibleDepartments: ['IT', 'PM', 'PR-FR'] },
  ])('creates Member specialty %j through the actual route and Saga', async extra => {
    const { db, post } = fixture(role);
    const response = await post({ ...base, ...extra, is_test: true, is_highboard: true });
    expect(response.status).toBe(201);
    const saved = db.tables.profiles.find(p => p.id === response.body.id);
    expect(saved).toMatchObject({ role: 'Member', department: 'HR', position: extra.position || 'Member', title: extra.title || null, is_test: false });
    expect(saved?.responsible_departments).toEqual(extra.position === 'Team Leader' ? extra.responsibleDepartments : []);
    expect(db.auth.admin.createUser).toHaveBeenCalledTimes(1);
    expect(db.auth.admin.createUser.mock.calls[0][0].ban_duration).toBe('876000h');
    expect(db.auth.admin.updateUserById).toHaveBeenLastCalledWith(response.body.id, { ban_duration: 'none' });
  });
  test.each(['HR', 'Head', 'Vice Head', 'General President', 'Vice President', 'Operation Director', 'Creative Director'])('forged target role %s fails before Auth/journal creation', async targetRole => {
    const { db, post } = fixture(role);
    expect((await post({ ...base, role: targetRole })).status).toBe(403);
    expect(db.writes).toEqual([]); expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });
  test.each(['IT', 'PM'])('cannot recruit into %s even with a valid specialty', async department => {
    const { db, post } = fixture(role);
    expect((await post({ ...base, department, title: 'HR Coordinator - IT' })).status).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each([
    { title: 'HR Coordinator' }, { title: 'HR Coordinator - HR' }, { title: 'HR Coordinator - arbitrary' },
    { title: 'HR Coordinator - Logistics' }, { position: 'Team Leader' },
    { position: 'Team Leader', responsibleDepartments: ['IT', 'IT'] },
    { position: 'Team Leader', responsibleDepartments: ['HR'] },
    { position: 'Team Leader', responsibleDepartments: ['IT'], title: 'HR Coordinator - IT' },
    { responsibleDepartments: ['IT'] },
  ])('malformed or conflicting specialty %j returns validation failure without side effects', async extra => {
    const { db, post } = fixture(role);
    expect((await post({ ...base, ...extra })).status).toBe(400);
    expect(db.writes).toEqual([]); expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });
});

test.each([
  ['HR', {}], ['Member', { position: 'Team Leader', responsible_departments: ['IT'] }],
  ['Member', { title: 'HR Coordinator - IT' }], ['Head', { department: 'IT' }],
  ['super_admin', { department: 'IT' }],
] as const)('specialty appointment is not inherited by %s %j', async (role, modifier) => {
  const { db, post } = fixture(role, modifier);
  expect((await post({ ...base, title: 'HR Coordinator - IT' })).status).toBe(403);
  expect(db.writes).toEqual([]); expect(db.auth.admin.createUser).not.toHaveBeenCalled();
});
