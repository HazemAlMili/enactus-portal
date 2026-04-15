export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  team?: string;
  position?: 'Member' | 'Team Leader';
  title?: string;
  hoursApproved?: number;
  warnings?: Warning[];
  responsibleDepartments?: string[];
  avatar?: string;
}

export interface Warning {
  reason: string;
  date: string;
  id?: string;
}

export interface Task {
  id: string;
  title?: string;
  description: string;
  status: 'Pending' | 'Submitted' | 'Completed' | 'Rejected';
  deadline?: string;
  taskHours?: number;
  department: string;
  assignedTo?: User;
  submissionLink?: string[];
  resourcesLink?: string[];
  taskGroupId?: string;
  assignedToList?: string[];
  individualTasks?: Task[];
  statusCounts?: Record<string, number>;
  targetPosition?: 'Member' | 'Team Leader' | 'Both';
  team?: string;
  assignedBy?: User | string;
}

export interface ApiResponse<T> {
  data: T;
  message?: string;
}
