jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { deleteHourLog, recalculateUserHours } from '../controllers/hourController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(global, 'fetch').mockImplementation(async () => { throw new Error('Network forbidden in regression tests'); });
});
afterEach(() => jest.restoreAllMocks());

describe('Hour deletion partition boundary', () => {
  test.each([[true, false], [false, true]])('rejects caller=%s target=%s before any mutation', async (callerTest, targetTest) => {
    const db = mockSupabase({ profiles: [profile('target', { is_test: targetTest })], hour_logs: [{ id: 'log', user_id: 'target', status: 'Approved', amount: 60, is_test: targetTest }] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result = await invoke(deleteHourLog, profile('caller', { is_test: callerTest }), {}, { id: 'log' });
    expect(result.statusCode).toBe(403);
    expect(db.writes).toEqual([]);
  });
  test.each(['Head', 'Vice Head'])('preserves same-partition same-scope deletion for %s', async role => {
    const db = mockSupabase({ profiles: [profile('target',{department:'IT'})], hour_logs: [{ id: 'log', user_id: 'target', status: 'Approved', amount: 60, is_test: false }] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result = await invoke(deleteHourLog, profile('caller', { role, department: 'IT' }), {}, { id: 'log' });
    expect(result.statusCode).toBe(200);
    expect(result.body).toEqual({ message: 'Hour log deleted successfully' });
    expect(db.tables.hour_logs).toEqual([]);
    expect(db.tables.profiles[0].hours_approved).toBe(60);
  });
  test('denies ambiguous legacy role=HR (R7) from deleting hour logs while preserving confirmed Coordinator IT deletion', async () => {
    const dbDenied = mockSupabase({ profiles: [profile('target',{department:'IT'})], hour_logs: [{ id: 'log', user_id: 'target', status: 'Approved', amount: 60, is_test: false }] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(dbDenied);
    expect((await invoke(deleteHourLog, profile('caller', { role: 'HR', department: 'IT', title: null }), {}, { id: 'log' })).statusCode).toBe(403);
    expect(dbDenied.writes).toEqual([]);

    const dbOk = mockSupabase({ profiles: [profile('target',{department:'IT'})], hour_logs: [{ id: 'log', user_id: 'target', status: 'Approved', amount: 60, is_test: false }] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(dbOk);
    expect((await invoke(deleteHourLog, profile('caller', { role: 'HR', department: 'HR', position: 'Member', title: 'HR Coordinator - IT' }), {}, { id: 'log' })).statusCode).toBe(200);
    expect(dbOk.tables.hour_logs).toEqual([]);
  });
  test.each(['General President', 'Vice President'])('denies observation-only %s from deleting hour logs', async role => {
    const db = mockSupabase({ profiles: [profile('target',{department:'IT'})], hour_logs: [{ id: 'log', user_id: 'target', status: 'Approved', amount: 60, is_test: false }] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result = await invoke(deleteHourLog, profile('caller', { role, department: 'IT' }), {}, { id: 'log' });
    expect(result.statusCode).toBe(403);
    expect(result.body.code).toBe('HOURS_OBSERVATION_ONLY');
    expect(db.tables.hour_logs).toHaveLength(1);
    expect(db.writes).toEqual([]);
  });
});

describe('Hour recalculation partition boundary', () => {
  const hrHead = (extra: Record<string, unknown> = {}) => profile('caller', { role: 'Head', department: 'HR', position: 'Member', ...extra });
  test.each([[true, false], [false, true]])('rejects caller=%s target=%s before reading history or writing', async (callerTest, targetTest) => {
    const db = mockSupabase({ profiles: [profile('target', { is_test: targetTest })], hour_logs: [], tasks: [] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result = await invoke(recalculateUserHours, hrHead({ is_test: callerTest }), { userId: 'target' });
    expect(result.statusCode).toBe(403);
    expect(db.writes).toEqual([]);
    expect(db.queries.every(q => q.table === 'profiles')).toBe(true);
  });
  test('preserves same-partition totals and response fields', async () => {
    const db = mockSupabase({ profiles: [profile('target')], hour_logs: [{ user_id: 'target', status: 'Approved', amount: 90 }], tasks: [{ assigned_to: 'target', status: 'Completed', score_value: 5 }] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    db.rpc.mockResolvedValueOnce({data:{message:'User profile synchronized successfully',totalHours:90,tasksCompleted:1,totalPoints:15},error:null});
    const result = await invoke(recalculateUserHours, hrHead(), { userId: 'target' });
    expect(result.body).toEqual({ message: 'User profile synchronized successfully', totalHours: 90, tasksCompleted: 1, totalPoints: 15 });
    expect(db.rpc).toHaveBeenCalledWith('recalculate_hours_atomic',{p_user_id:'target'});
  });
  test('missing target is 404 without profile writes', async () => {
    const db = mockSupabase({ profiles: [], hour_logs: [], tasks: [] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result = await invoke(recalculateUserHours, hrHead(), { userId: 'missing' });
    expect(result.statusCode).toBe(404);
    expect(db.writes).toEqual([]);
  });
  test('existing super_admin controller denial remains unchanged', async () => {
    const db = mockSupabase(); (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    expect((await invoke(recalculateUserHours, profile('caller', { role: 'super_admin', department: 'IT' }), { userId: 'target' })).statusCode).toBe(403);
  });
  test('target lookup failure remains a server error, not a missing-user response', async () => {
    const db=mockSupabase({profiles:[profile('target')]});db.failNext('profiles');(getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    expect((await invoke(recalculateUserHours,hrHead(),{userId:'target'})).statusCode).toBe(500);expect(db.writes).toEqual([]);
  });
});
