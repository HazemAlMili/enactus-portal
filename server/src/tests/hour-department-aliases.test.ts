jest.mock('../lib/supabaseAdmin', () => ({ __esModule: true, default: jest.fn() }));
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { submitHours } from '../controllers/hourController';
import { invoke, mockSupabase, profile } from './helpers/mockSupabase';

test.each(['Coordinator', 'Team Leader'])('%s canonical PR-FR grant accepts predecessor scopes without foreign access', async kind => {
  const actor = profile('actor', { role: 'Member', department: 'HR', title: kind === 'Coordinator' ? 'HR Coordinator - PR' : null, position: kind === 'Team Leader' ? 'Team Leader' : 'Member', responsible_departments: kind === 'Team Leader' ? ['FR'] : [] });
  for (const department of ['PR', 'FR', 'PR-FR', 'IT', 'Logistics']) {
    const db = mockSupabase({ profiles: [actor, profile('target', { department })], hour_logs: [], tasks: [] });
    (getSupabaseAdmin as jest.Mock).mockReturnValue(db);
    const result = await invoke(submitHours, actor, { targetUserId: 'target', amount: 30, description: 'Canonical scope regression' });
    expect(result.statusCode).toBe(['PR', 'FR', 'PR-FR'].includes(department) ? 201 : 403);
    if (result.statusCode === 403) expect(db.rpc).not.toHaveBeenCalled();
    else expect(db.rpc).toHaveBeenCalledWith('mutate_hour_log_atomic', expect.objectContaining({ p_operation: 'create', p_log: expect.objectContaining({ amount: 30, status: 'Approved', user_id: 'target' }) }));
  }
});
