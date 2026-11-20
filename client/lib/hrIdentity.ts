import { canonicalDepartment } from './departments';
// Presentation only: these labels never grant API permissions.
type HRIdentity = {
  role: string; department?: string | null; position?: string | null;
  title?: string | null; responsibleDepartments?: string[] | null;
};

export function hrDesignation(user: HRIdentity): string {
  if (user.department !== 'HR' || user.role !== 'Member') return user.role;
  if (user.position === 'Team Leader') return 'Team Leader';
  if (user.title?.startsWith('HR Coordinator - ') && user.title.slice('HR Coordinator - '.length).trim()) return 'HR Coordinator';
  return 'Member';
}

export function hrResponsibilities(user: HRIdentity): string[] {
  if (user.department !== 'HR' || user.role !== 'Member') return [];
  if (user.position === 'Team Leader') return [...new Set((user.responsibleDepartments || []).filter(Boolean).map(canonicalDepartment))];
  if (hrDesignation(user) === 'HR Coordinator') return [canonicalDepartment(user.title!.slice('HR Coordinator - '.length).trim())];
  return [];
}
