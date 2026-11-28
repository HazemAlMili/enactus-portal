jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { addWarning, deleteWarning } from '../controllers/userController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

beforeEach(() => jest.clearAllMocks());
const setup = (warnings: any = []) => {
  const db = mockSupabase({ profiles: [profile('target', { role: 'Member', warnings })] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  return db;
};
const hrActor = () => profile('caller', { role: 'Head', department: 'HR', position: 'Member' });
test('simultaneous additions preserve every successful warning and points', async () => {
  const db = setup(), user = hrActor();
  const results = await Promise.all(['A', 'B', 'C'].map(reason => invoke(addWarning, user, { reason }, { id: 'target' })));
  expect(results.map(r => r.statusCode)).toEqual([200, 200, 200]);
  expect(db.tables.profiles[0].warnings.map((w: any) => w.reason).sort()).toEqual(['A', 'B', 'C']);
  expect(db.tables.profiles[0].points).toBe(20);
});
test('null legacy warnings and repeated equal reasons retain legitimate append behavior', async () => {
  const db = setup(null);
  for (let i = 0; i < 2; i++) expect((await invoke(addWarning, hrActor(), { reason: 'Same reason' }, { id: 'target' })).statusCode).toBe(200);
  expect(db.tables.profiles[0].warnings).toHaveLength(2);
});
test('competing index removals never remove a shifted second warning', async () => {
  const db = setup([{ reason: 'First' }, { reason: 'Second' }]);
  const results = await Promise.all([1, 2].map(() => invoke(deleteWarning, hrActor(), {}, { id: 'target', index: '0' })));
  expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
  expect(db.tables.profiles[0].warnings).toEqual([{ reason: 'Second' }]);
});
test('failed conditional write is not reported as success', async () => {
  const db = setup(); db.failNext('profiles', 'update');
  expect((await invoke(addWarning, hrActor(), { reason: 'Failure' }, { id: 'target' })).statusCode).toBe(500);
  expect(db.tables.profiles[0].warnings).toEqual([]);
});
test('contention exhaustion returns409 rather than a false successful write', async () => {
  const db = setup(), from = db.from;
  jest.spyOn(db, 'from').mockImplementation(table => {
    const query = from(table), update = query.update.bind(query);
    query.update = payload => { update(payload); query.maybeSingle = async () => ({ data: null, error: null }); return query; };
    return query;
  });
  expect((await invoke(addWarning, hrActor(), { reason: 'Contention' }, { id: 'target' })).statusCode).toBe(409);
  expect(db.tables.profiles[0].warnings).toEqual([]);
});
