jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { submitHours } from '../controllers/hourController';
import { createHourLogSchema } from '../lib/validation';
import { parseHRInputToMinutes } from '../lib/timeUtils';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

test.each([9999, -9999, 9999.49, -9999.5, 0.5, -0.51])('accepted rounded amount fits numeric(6,2): %s', async amount => {
  const db = mockSupabase({ profiles: [profile('caller', { role: 'Member', department: 'IT' })] });
  (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect(createHourLogSchema.safeParse({ amount, description: 'Storage boundary' }).success).toBe(true);
  const result = await invoke(submitHours, profile('caller', { role: 'Member', department: 'IT' }), { amount, description: 'Storage boundary' });
  expect(result.statusCode).toBe(201); expect(result.body.amount).toBe(Math.round(amount));
});
test.each([10000, -10000, 120000, -120000, 9999.5, -9999.51, Infinity])('overflow fails before any write: %s', async amount => {
  const member = profile('caller', { role: 'Member', department: 'IT', position: 'Member' });
  const db = mockSupabase({ profiles: [member] }); (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect(createHourLogSchema.safeParse({ amount, description: 'Storage boundary' }).success).toBe(false);
  expect((await invoke(submitHours, member, { amount, description: 'Storage boundary' })).statusCode).toBe(400);
  expect(db.writes).toEqual([]);
});
test.each([0, 0.49, -0.5])('rounded zero remains invalid: %s', async amount => {
  const member = profile('caller', { role: 'Member', department: 'IT', position: 'Member' });
  const db = mockSupabase(); (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
  expect((await invoke(submitHours, member, { amount, description: 'Storage boundary' })).statusCode).toBe(400);
  expect(db.writes).toEqual([]);
});
test('pseudo-decimal conversion keeps minute units at the storage edge', () => {
  expect(parseHRInputToMinutes(166.39)).toBe(9999);
  expect(parseHRInputToMinutes(166.4)).toBe(10000);
  expect(parseHRInputToMinutes(1.30)).toBe(90);
});
