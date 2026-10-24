export interface User {
  id: string;
  name: string;
  email?: string;
  role: string;
  isHighboard?: boolean;
  department: string;
  team?: string;
  position?: 'Member' | 'Team Leader';
  title?: string;
  hoursApproved?: number;
  warnings?: Warning[];
  responsibleDepartments?: string[];
  avatar?: string;
  tasksCompleted?: number;
}

export interface Warning {
  reason: string;
  date: string;
  id?: string;
  issuer?: string;
}

export interface Task {
  id: string;
  title?: string;
  description: string;
  status: 'Pending' | 'Submitted' | 'Completed' | 'Rejected';
  deadline?: string;
  taskHours?: number;
  department: string;
  assignedTo?: Pick<User, 'id' | 'name' | 'email'> | null;
  submissionLink?: string[];
  resourcesLink?: string[];
  taskGroupId?: string;
  assignedToList?: Task['assignedTo'][];
  individualTasks?: Task[];
  statusCounts?: Record<string, number>;
  targetPosition?: 'Member' | 'Team Leader' | 'Both';
  team?: string;
  assignedBy?: Pick<User, 'id' | 'name'> | null;
  createdAt: string;
}

export interface HourLog {
  id: string;
  amount: number;
  description: string;
  status: string;
  date: string;
  createdAt?: string;
  user?: User;
}

export interface MemberHistory {
  profile: User;
  logs: HourLog[];
  tasks: Task[];
}

export type TaskUpdates = Partial<Pick<Task, 'title' | 'description' | 'deadline' | 'taskHours' | 'resourcesLink'>> & { applyToAll?: boolean };

export interface ApiResponse<T> {
  data: T;
  message?: string;
}
