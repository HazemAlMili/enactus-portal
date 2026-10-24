// Contract-only fixture for existing controller/workflow unit tests.
// Real atomicity/locks/triggers/ACLs are verified by the isolated PostgreSQL integration.
import { parseHRInputToMinutes } from '../../lib/timeUtils';
type Row = Record<string, any>;
export function mockTaskStatusRpc(tables: Record<string, Row[]>) {
  return jest.fn(async (name: string, p: Row): Promise<any> => {
    if (name !== 'apply_task_status_atomic') return { data: null, error: { code: 'PGRST202' } };
    const task = tables.tasks?.find(t => t.id === p.p_task_id);
    if (!task || JSON.stringify(task) !== JSON.stringify(p.p_expected_task)) return { data: null, error: { code: '40001' } };
    const status = p.p_status ?? task.status;
    const entering = status === 'Completed' && task.status !== 'Completed';
    const leaving = status !== 'Completed' && task.status === 'Completed';
    if (entering || leaving) {
      const member = tables.profiles?.find(u => u.id === task.assigned_to);
      const minutes = parseHRInputToMinutes(task.task_hours), points = Math.round(minutes / 60 * 10);
      const logs = (tables.hour_logs ||= []).filter(l => l.task_id === task.id && l.user_id === task.assigned_to);
      if (!member || (entering && minutes > 0 && (logs.length > 1 || logs[0]?.status === 'Approved'))) return { data: null, error: { code: 'P0001' } };
      const sign = entering ? 1 : -1;
      member.hours_approved = Math.max(0, Number(member.hours_approved || 0) + sign * minutes);
      member.points = Math.max(0, Number(member.points || 0) + sign * points);
      member.tasks_completed = Math.max(0, Number(member.tasks_completed || 0) + sign);
      if (leaving) tables.hour_logs = tables.hour_logs.filter(l => !logs.includes(l));
      else if (minutes > 0) {
        if (logs[0]) Object.assign(logs[0], { amount: minutes, status: 'Approved', approved_by: p.p_actor_id });
        else tables.hour_logs.push({ id: `reward-${task.id}`, task_id: task.id, user_id: task.assigned_to, amount: minutes, status: 'Approved', approved_by: p.p_actor_id, is_test: task.is_test || false, description: `${task.title} - Task completed` });
      }
    }
    if (status === 'Pending' && task.status === 'Submitted') task.submission_link = [];
    if (p.p_status !== null) task.status = status;
    if (p.p_set_submission_links) task.submission_link = structuredClone(p.p_submission_links);
    return { data: structuredClone(task), error: null };
  });
}
