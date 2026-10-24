// Success-contract fixture only; real SQL rollback/locks/triggers are tested in isolation.
import { parseHRInputToMinutes } from '../../lib/timeUtils';
type Row = Record<string, any>;
export function mockTaskGroupRpc(tables: Record<string, Row[]>) {
  return async (name: string, p: Row): Promise<any> => {
    if (!['apply_task_edit_atomic', 'apply_task_delete_atomic'].includes(name)) return { data: null, error: { code: 'PGRST202' } };
    const rows = p.p_expected_tasks.map((t: Row) => tables.tasks.find(x => x.id === t.id));
    const anchor = rows.find((t: Row) => t?.id === p.p_task_id);
    if (!anchor || rows.some((t: Row, i: number) => !t || JSON.stringify(t) !== JSON.stringify(p.p_expected_tasks[i]))) return { data: null, error: { code: '40001' } };
    if (p.p_group && tables.tasks.filter(t => t.task_group_id === anchor.task_group_id).length !== rows.length) return { data: null, error: { code: '40001' } };
    const deleting = name === 'apply_task_delete_atomic', changes = p.p_changes || {};
    for (const task of rows) {
      if (task.status !== 'Completed' || !task.assigned_to) continue;
      if (!tables.profiles?.some(m => m.id === task.assigned_to)) return { data: null, error: { code: 'P0001' } };
      if (!deleting && (tables.hour_logs || []).filter(l => l.task_id === task.id && l.user_id === task.assigned_to).length > 1) return { data: null, error: { code: 'P0001' } };
    }
    for (const task of rows) {
      if (task.status !== 'Completed' || !task.assigned_to) continue;
      const member = tables.profiles.find(m => m.id === task.assigned_to)!;
      const oldMinutes = parseHRInputToMinutes(task.task_hours);
      const log = (tables.hour_logs ||= []).find(l => l.task_id === task.id && l.user_id === task.assigned_to);
      if (deleting) {
        member.hours_approved = Math.max(0, Number(member.hours_approved || 0) - oldMinutes);
        member.tasks_completed = Math.max(0, Number(member.tasks_completed || 0) - 1);
        tables.hour_logs = tables.hour_logs.filter(l => l.task_id !== task.id || l.user_id !== task.assigned_to);
      } else if ('task_hours' in changes || 'title' in changes) {
        const minutes = 'task_hours' in changes ? p.p_new_minutes : oldMinutes, delta = minutes - oldMinutes;
        if (delta !== 0 || 'title' in changes) {
          if (delta !== 0) {
            member.hours_approved = Math.max(0, Number(member.hours_approved || 0) + delta);
            member.points = Math.max(0, Number(member.points || 0) + Math.round(delta / 60 * 10));
          }
          if (log) { log.amount = Math.max(0, minutes); if ('title' in changes) log.description = `${changes.title} - Task completed`; }
          else if (minutes > 0) tables.hour_logs.push({ id: `reward-${task.id}`, user_id: task.assigned_to, task_id: task.id, amount: minutes, description: `${'title' in changes ? changes.title : task.title} - Task completed`, status: 'Approved', approved_by: task.assigned_by, is_test: task.is_test || false });
        }
      }
    }
    if (deleting) {
      tables.tasks = tables.tasks.filter(t => !rows.includes(t));
      for (const log of tables.hour_logs || []) if (rows.some((t: Row) => t.id === log.task_id)) log.task_id = null;
      return { data: null, error: null };
    }
    rows.forEach((t: Row) => Object.assign(t, structuredClone(changes)));
    return { data: structuredClone(anchor), error: null };
  };
}
