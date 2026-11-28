import { canonicalDepartment, departments as currentDepartments } from './departments';

// Client classification mirrors server/src/lib/hrRecruitmentPolicy.ts; backend remains authoritative.
export type HRIdentityClassification =
  | 'OBSERVER'
  | 'HR_LEADERSHIP'
  | 'TEAM_LEADER'
  | 'HR_COORDINATOR'
  | 'RESTRICTED_LEGACY_HR'
  | 'STANDARD';

type HRIdentity = {
  role: string;
  department?: string | null;
  email?: string | null;
  position?: string | null;
  title?: string | null;
  responsibleDepartments?: string[] | null;
};

const OBSERVER_EXECUTIVE_ROLES = new Set([
  'General President', 'Vice President', 'super_admin',
]);

export const RETIRED_DIRECTOR_ROLES = new Set([
  'Operation Director',
  'Creative Director',
]);

export function isRetiredDirectorRole(role?: string | null): boolean {
  return typeof role === 'string' && RETIRED_DIRECTOR_ROLES.has(role);
}

export function isRetiredDirector(user?: HRIdentity | null): boolean {
  return Boolean(user && isRetiredDirectorRole(user.role));
}

const NON_COORDINATOR_ROLES = new Set([
  'Head', 'Vice Head', 'General President', 'Vice President',
  'Operation Director', 'Creative Director', 'super_admin',
]);

const LEGACY_DEPARTMENTS = ['PR', 'FR', 'Logistics'] as const;
const SUPPORTED_NON_HR_RUNTIME_SET = new Set<string>([
  ...currentDepartments.filter((d) => d !== 'HR'),
  'Logistics',
]);

function isHRDept(value?: string | null): boolean {
  return typeof value === 'string' && value.trim().toUpperCase() === 'HR';
}

function resolveHRDepartmentToken(token: string): string {
  const normalized = (text: string) => text.replace(/[^a-zA-Z]/g, '').toLowerCase();
  const match = [...currentDepartments, ...LEGACY_DEPARTMENTS].find(
    (department) => normalized(department) === normalized(token)
  );
  return canonicalDepartment(match || token.toUpperCase().replace('MULTIMEDIA', 'Multi-Media'));
}

/**
 * Runtime normalization for Team Leader responsibleDepartments mirroring backend
 * effectiveTeamLeaderDepartments(): strips HR/General/blanks/unsupported values,
 * normalizes PR/FR aliases, deduplicates, and preserves valid non-HR departments.
 */
export function effectiveTeamLeaderDepartments(value?: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || trimmed.toUpperCase() === 'HR' || trimmed.toUpperCase() === 'GENERAL') continue;
    const upper = trimmed.toUpperCase();
    const normalized = upper === 'PR' || upper === 'FR' || upper === 'PR-FR'
      ? 'PR-FR'
      : canonicalDepartment(trimmed);
    const matched = [...SUPPORTED_NON_HR_RUNTIME_SET].find(
      (dept) => dept.toLowerCase() === normalized.toLowerCase()
    );
    if (!matched || seen.has(matched)) continue;
    seen.add(matched);
    result.push(matched);
  }
  return result;
}

export function isHRLeadership(user?: HRIdentity | null): boolean {
  if (!user) return false;
  return (user.role === 'Head' || user.role === 'Vice Head') && isHRDept(user.department);
}

export function extractCoordinatorTitleDepartment(title?: string | null): string | null {
  if (typeof title !== 'string' || !title.trim().startsWith('HR Coordinator')) return null;
  const parts = title.split(' - ');
  const suffix = parts.length > 1 ? parts[1].trim() : '';
  if (!suffix) return null;
  const upper = suffix.toUpperCase();
  if (upper === 'HR' || upper === 'GENERAL') return null;
  const normalized = upper === 'PR' || upper === 'FR' || upper === 'PR-FR'
    ? 'PR-FR'
    : canonicalDepartment(suffix);
  const matched = [...SUPPORTED_NON_HR_RUNTIME_SET].find(
    (dept) => dept.toLowerCase() === normalized.toLowerCase()
  );
  return matched || null;
}

export function extractLegacyHREmailDepartment(email?: string | null): string | null {
  if (typeof email !== 'string') return null;
  const match = email.trim().match(/^hr-(.+)@/i);
  if (!match || !match[1]?.trim()) return null;
  const resolved = resolveHRDepartmentToken(match[1].trim());
  const matched = [...SUPPORTED_NON_HR_RUNTIME_SET].find(
    (dept) => dept.toLowerCase() === resolved.toLowerCase()
  );
  return matched || null;
}

export function isCanonicalHRTeamLeader(user?: HRIdentity | null): boolean {
  if (!user || user.role !== 'Member') return false;
  return isHRDept(user.department) && user.position === 'Team Leader';
}

export function isLegacyHRTeamLeaderPosition(user?: HRIdentity | null): boolean {
  if (!user || user.role !== 'HR') return false;
  return isHRDept(user.department) && user.position === 'Team Leader';
}

export function isLegacyHRTeamLeader(user?: HRIdentity | null): boolean {
  if (!isLegacyHRTeamLeaderPosition(user)) return false;
  return effectiveTeamLeaderDepartments(user?.responsibleDepartments).length > 0;
}

export function isEffectiveHRTeamLeader(user?: HRIdentity | null): boolean {
  if (!user || !user.role || NON_COORDINATOR_ROLES.has(user.role)) return false;
  return isCanonicalHRTeamLeader(user) || isLegacyHRTeamLeader(user);
}

export function isCurrentHRCoordinator(user?: HRIdentity | null): boolean {
  if (!user || user.role !== 'Member') return false;
  return isHRDept(user.department) && typeof user.title === 'string' && user.title.trim().startsWith('HR Coordinator');
}

export function isLegacyHRCoordinator(user?: HRIdentity | null): boolean {
  if (!user || user.role !== 'HR') return false;
  if (isLegacyHRTeamLeaderPosition(user)) return false;
  if (typeof user.title === 'string' && user.title.trim().startsWith('HR Coordinator')) return true;
  if (extractLegacyHREmailDepartment(user.email) !== null) return true;
  return false;
}

export function isEffectiveHRCoordinator(user?: HRIdentity | null): boolean {
  if (!user || !user.role || NON_COORDINATOR_ROLES.has(user.role)) return false;
  return isCurrentHRCoordinator(user) || isLegacyHRCoordinator(user);
}

export function isRestrictedLegacyHR(user?: HRIdentity | null): boolean {
  if (!user || user.role !== 'HR') return false;
  if (isLegacyHRTeamLeader(user)) return false;
  if (isLegacyHRCoordinator(user)) return false;
  return true;
}

export function classifyHRIdentity(user?: HRIdentity | null): HRIdentityClassification {
  if (!user || !user.role) return 'STANDARD';
  if (OBSERVER_EXECUTIVE_ROLES.has(user.role)) return 'OBSERVER';
  if (isHRLeadership(user)) return 'HR_LEADERSHIP';
  if (isEffectiveHRTeamLeader(user)) return 'TEAM_LEADER';
  if (isEffectiveHRCoordinator(user)) return 'HR_COORDINATOR';
  if (isRestrictedLegacyHR(user)) return 'RESTRICTED_LEGACY_HR';
  return 'STANDARD';
}

export function resolveCoordinatorDepartment(user?: HRIdentity | null): string | null {
  if (!isEffectiveHRCoordinator(user)) return null;
  if (typeof user?.title === 'string' && user.title.trim().startsWith('HR Coordinator')) {
    return extractCoordinatorTitleDepartment(user.title);
  }
  return extractLegacyHREmailDepartment(user?.email);
}

export function isHRCoordinatorTarget(user?: HRIdentity | null): boolean {
  if (!user) return false;
  const hasCoordTitle = typeof user.title === 'string' && user.title.trim().startsWith('HR Coordinator');
  if (isHRDept(user.department) && hasCoordTitle) return true;
  return user.role === 'HR' && (isHRDept(user.department) || hasCoordTitle || extractLegacyHREmailDepartment(user.email) !== null);
}

export function hrDesignation(user: HRIdentity): string {
  if (isLegacyHRTeamLeader(user)) return 'Team Leader';
  if (isLegacyHRCoordinator(user)) return 'HR Coordinator';
  if (isRestrictedLegacyHR(user)) return 'HR (Restricted)';
  if (user.department !== 'HR' || user.role !== 'Member') return user.role;
  if (user.position === 'Team Leader') return 'Team Leader';
  if (extractCoordinatorTitleDepartment(user.title)) return 'HR Coordinator';
  return 'Member';
}

export function hrResponsibilities(user: HRIdentity): string[] {
  if (isLegacyHRTeamLeader(user)) {
    return effectiveTeamLeaderDepartments(user.responsibleDepartments);
  }
  if (isLegacyHRCoordinator(user)) {
    const dept = resolveCoordinatorDepartment(user);
    return dept ? [dept] : [];
  }
  if (isRestrictedLegacyHR(user)) return [];
  if (user.department !== 'HR' || user.role !== 'Member') return [];
  if (user.position === 'Team Leader') return effectiveTeamLeaderDepartments(user.responsibleDepartments);
  const coordDept = extractCoordinatorTitleDepartment(user.title);
  if (coordDept) return [coordDept];
  return [];
}
