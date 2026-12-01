import type { Task, User } from '@/types';

export type GroupedTask = Task & {
  assignedToList: Task['assignedTo'][];
  individualTasks: Task[];
  statusCounts: Record<string, number>;
};

export interface TaskNotificationData {
  newTasksCount: number;
  pendingTasksCount: number;
  hasNewTasks: boolean;
  lastChecked: number;
}

export const EMPTY_TASK_NOTIFICATIONS: TaskNotificationData = {
  newTasksCount: 0,
  pendingTasksCount: 0,
  hasNewTasks: false,
  lastChecked: 0,
};

/**
 * Authoritative assignee check for personal missions and personal mission notifications.
 * Departmental supervision, role, or query origin alone never grants personal assignment status.
 */
export function isPersonalTaskAssignee(task: Pick<Task, 'assignedTo'> | null | undefined, userId?: string | null): boolean {
  if (!task || !userId) return false;
  const assigneeId = task.assignedTo?.id;
  return typeof assigneeId === 'string' && assigneeId === userId;
}

/**
 * Checks whether a mission belongs to the HR department (case-insensitive).
 * Used to enforce Revision 03 Section 5: HR Team Leaders and HR Coordinators only treat
 * legitimately assigned HR missions as Personal Missions (never non-HR departmental rows).
 */
export function isHRMissionDepartment(task: Pick<Task, 'department'> | null | undefined): boolean {
  return typeof task?.department === 'string' && task.department.trim().toUpperCase() === 'HR';
}

export interface PersonalMissionScopeOptions {
  requireHRDepartment?: boolean;
}

/**
 * Personal mission notifications apply only to roles that receive personal mission assignments
 * (canonical Members, canonical/legacy HR Team Leaders, canonical/legacy HR Coordinators, and legacy HR).
 * Leadership, executives, observers, and retired Directors do not receive member task notifications.
 */
export function isPersonalNotificationEligibleUser(
  user?: Pick<User, 'id' | 'role'> | { id?: string | null; role?: string | null } | null
): boolean {
  if (!user?.id || !user.role) return false;
  return user.role === 'Member' || user.role === 'HR';
}

/**
 * Computes personal task notification counts strictly from tasks directly assigned to `userId`.
 * Supervised-department tasks, tasks assigned to other users, invalid non-HR tasks (when
 * `requireHRDepartment` is enabled for HR supervisors), and duplicate task IDs are excluded.
 */
export function computePersonalTaskNotifications(
  tasks: Task[],
  userId: string,
  lastCheck: number,
  options?: PersonalMissionScopeOptions
): TaskNotificationData {
  if (!userId || !Array.isArray(tasks)) {
    return { ...EMPTY_TASK_NOTIFICATIONS, lastChecked: lastCheck };
  }

  const requireHRDepartment = Boolean(options?.requireHRDepartment);
  const seenIds = new Set<string>();
  const personalTasks: Task[] = [];
  for (const task of tasks) {
    if (!task?.id || seenIds.has(task.id)) continue;
    if (!isPersonalTaskAssignee(task, userId)) continue;
    if (requireHRDepartment && !isHRMissionDepartment(task)) continue;
    seenIds.add(task.id);
    personalTasks.push(task);
  }

  const activeTasks = personalTasks.filter((t) => t.status === 'Pending' || t.status === 'Rejected');
  const newTasks = personalTasks.filter((t) => {
    const createdAt = new Date(t.createdAt).getTime();
    return !Number.isNaN(createdAt) && createdAt > lastCheck && t.status === 'Pending';
  });

  return {
    newTasksCount: newTasks.length,
    pendingTasksCount: activeTasks.length,
    hasNewTasks: newTasks.length > 0,
    lastChecked: lastCheck,
  };
}

/**
 * Separates directly assigned Personal Missions from supervised Department Missions.
 * Legitimate personal assignment takes precedence so a mission never appears in both collections.
 * When `requireHRDepartment` is enabled (HR Team Leaders & Coordinators), only HR-department tasks
 * assigned to `userId` enter `personalMissions`; invalid non-HR rows remain strictly observation-only.
 */
export function separatePersonalAndDepartmentMissions(
  personalSource: Task[],
  responsibleSource: Task[],
  userId?: string | null,
  options?: PersonalMissionScopeOptions
): { personalMissions: Task[]; departmentMissions: Task[] } {
  const requireHRDepartment = Boolean(options?.requireHRDepartment);
  const isLegitimatePersonal = (task: Task): boolean =>
    isPersonalTaskAssignee(task, userId) && (!requireHRDepartment || isHRMissionDepartment(task));

  const personalMap = new Map<string, Task>();
  for (const task of [...(personalSource || []), ...(responsibleSource || [])]) {
    if (!task?.id) continue;
    if (isLegitimatePersonal(task) && !personalMap.has(task.id)) {
      personalMap.set(task.id, task);
    }
  }

  const departmentMap = new Map<string, Task>();
  for (const task of responsibleSource || []) {
    if (!task?.id) continue;
    if (personalMap.has(task.id) || isLegitimatePersonal(task)) continue;
    if (!departmentMap.has(task.id)) {
      departmentMap.set(task.id, task);
    }
  }

  return {
    personalMissions: Array.from(personalMap.values()),
    departmentMissions: Array.from(departmentMap.values()),
  };
}

/**
 * Groups multi-member department missions by `taskGroupId || id` with deterministic status priority.
 */
export function groupMissionsByGroup(tasks: Task[]): GroupedTask[] {
  const grouped = new Map<string, GroupedTask>();

  for (const task of tasks) {
    const groupId = task.taskGroupId || task.id;
    if (!grouped.has(groupId)) {
      grouped.set(groupId, {
        ...task,
        assignedToList: [task.assignedTo],
        individualTasks: [task],
        taskGroupId: groupId,
        statusCounts: {
          [task.status]: 1,
          Submitted: task.status === 'Submitted' ? 1 : 0,
          Completed: task.status === 'Completed' ? 1 : 0,
          Rejected: task.status === 'Rejected' ? 1 : 0,
          Pending: task.status === 'Pending' ? 1 : 0,
        },
      });
    } else {
      const existing = grouped.get(groupId)!;
      existing.assignedToList.push(task.assignedTo);
      existing.individualTasks.push(task);
      existing.statusCounts[task.status] = (existing.statusCounts[task.status] || 0) + 1;

      const s = existing.statusCounts;
      if (s.Submitted > 0) existing.status = 'Submitted';
      else if (s.Pending > 0) existing.status = 'Pending';
      else if (s.Rejected > 0) existing.status = 'Rejected';
      else existing.status = 'Completed';
    }
  }

  const priority: Record<Task['status'], number> = {
    Submitted: 1,
    Pending: 2,
    Rejected: 3,
    Completed: 4,
  };

  return Array.from(grouped.values()).sort((a, b) => priority[a.status] - priority[b.status]);
}
