import { canonicalDepartment, resolveHRDepartment } from './departments';

// P-HR approved locally: HR Head/Vice may appoint Member specialties inside HR.
// Team Leader responsibility lists must contain supported non-HR departments only.
export const hrResponsibilityDepartments = ['IT', 'PM', 'PR-FR', 'Organization', 'Marketing', 'Multi-Media', 'Presentation'] as const;

const supportedResponsibilitySet = new Set<string>(hrResponsibilityDepartments);
const legacyNonHRRuntimeSet = new Set<string>([...hrResponsibilityDepartments, 'Logistics']);

const OBSERVER_EXECUTIVE_ROLES = new Set([
  'General President', 'Vice President', 'super_admin',
]);

export const RETIRED_DIRECTOR_ROLES = new Set([
  'Operation Director',
  'Creative Director',
]);

export function isRetiredDirectorRole(role: unknown): boolean {
  return typeof role === 'string' && RETIRED_DIRECTOR_ROLES.has(role);
}

export function isRetiredDirectorActor(user: HRRoleProfile | null | undefined): boolean {
  return Boolean(user && isRetiredDirectorRole(user.role));
}

const NON_COORDINATOR_ROLES = new Set([
  'Head', 'Vice Head', 'General President', 'Vice President',
  'Operation Director', 'Creative Director', 'super_admin',
]);

export type HRIdentityClassification =
  | 'OBSERVER'
  | 'HR_LEADERSHIP'
  | 'TEAM_LEADER'
  | 'HR_COORDINATOR'
  | 'RESTRICTED_LEGACY_HR'
  | 'STANDARD';

export type HRRoleProfile = {
  id?: string;
  role?: string | null;
  department?: string | null;
  email?: string | null;
  title?: string | null;
  position?: string | null;
  responsible_departments?: unknown;
};

export const isHRDepartmentValue = (value: unknown): boolean =>
  typeof value === 'string' && value.trim().toUpperCase() === 'HR';

/**
 * HR Head / HR Vice Head classification (Precedence tier #2).
 * Never accidentally reclassified as Team Leader, Coordinator, or Restricted Legacy HR.
 */
export function isHRLeadershipActor(user: HRRoleProfile | null | undefined): boolean {
  if (!user) return false;
  return (user.role === 'Head' || user.role === 'Vice Head') && isHRDepartmentValue(user.department);
}

/**
 * Extracts the canonical supported non-HR department suffix from a Coordinator title
 * ("HR Coordinator - <Dept>"). Returns null when the title is missing, lacks a suffix,
 * targets HR/General, or contains an unsupported department value (fail closed; prevents
 * invalid enum values from reaching PostgreSQL queries).
 */
export function extractCoordinatorTitleDepartment(title: unknown): string | null {
  if (typeof title !== 'string' || !title.trim().startsWith('HR Coordinator')) return null;
  const parts = title.split(' - ');
  const suffix = parts.length > 1 ? parts[1].trim() : '';
  if (!suffix) return null;
  const upper = suffix.toUpperCase();
  if (upper === 'HR' || upper === 'GENERAL') return null;
  const normalized = upper === 'PR' || upper === 'FR' || upper === 'PR-FR'
    ? 'PR-FR'
    : canonicalDepartment(suffix);
  const matched = [...legacyNonHRRuntimeSet].find(
    (dept) => dept.toLowerCase() === normalized.toLowerCase()
  );
  return matched || null;
}

/**
 * Extracts the canonical non-HR department token from a legacy Coordinator email ("hr-<dept>@...").
 * Only accepts supported non-HR departments (including legacy PR/FR/Logistics aliases) so
 * generic addresses such as hr-admin@ or hr-tl@ never falsely match R5b.
 */
export function extractLegacyHREmailDepartment(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const match = email.trim().match(/^hr-(.+)@/i);
  if (!match || !match[1]?.trim()) return null;
  const resolved = resolveHRDepartment(match[1].trim());
  const matched = [...legacyNonHRRuntimeSet].find(
    (dept) => dept.toLowerCase() === resolved.toLowerCase()
  );
  return matched || null;
}

/**
 * Canonical HR Team Leader: role='Member', department='HR', position='Team Leader'.
 */
export function isCanonicalHRTeamLeaderActor(user: HRRoleProfile | null | undefined): boolean {
  if (!user || user.role !== 'Member') return false;
  return isHRDepartmentValue(user.department) && user.position === 'Team Leader';
}

/**
 * Structural legacy HR Team Leader marker (role='HR' + dept='HR' + position='Team Leader'),
 * regardless of whether responsible_departments contains any valid non-HR department.
 * Used to ensure empty/HR-only legacy Team Leaders fail closed to R7 rather than falling
 * through into Coordinator classification via an overlapping Coordinator title or email.
 */
export function isLegacyHRTeamLeaderPosition(user: HRRoleProfile | null | undefined): boolean {
  if (!user || user.role !== 'HR') return false;
  return isHRDepartmentValue(user.department) && user.position === 'Team Leader';
}

/**
 * Legacy HR Team Leader (R6):
 * role='HR' + department='HR' + position='Team Leader' + at least one valid, supported,
 * non-HR responsibility department after runtime normalization.
 * Profiles with zero remaining valid non-HR departments do NOT qualify as R6 and fail closed under R7.
 */
export function isLegacyHRTeamLeaderActor(user: HRRoleProfile | null | undefined): boolean {
  if (!isLegacyHRTeamLeaderPosition(user)) return false;
  return effectiveTeamLeaderDepartments(user?.responsible_departments).length > 0;
}

/**
 * Unified HR Team Leader classification (Canonical Member TL or Valid Legacy R6 TL).
 * Never classifies observers/executives or HR Head/Vice Head as Team Leaders.
 */
export function isEffectiveHRTeamLeaderActor(user: HRRoleProfile | null | undefined): boolean {
  if (!user || !user.role || NON_COORDINATOR_ROLES.has(user.role)) return false;
  return isCanonicalHRTeamLeaderActor(user) || isLegacyHRTeamLeaderActor(user);
}

/**
 * Current HR Coordinator representation: role='Member', department='HR', title starting with 'HR Coordinator'.
 */
export function isCurrentHRCoordinatorActor(user: HRRoleProfile | null | undefined): boolean {
  if (!user || user.role !== 'Member') return false;
  const dept = typeof user.department === 'string' ? user.department.trim().toUpperCase() : '';
  return dept === 'HR' && typeof user.title === 'string' && user.title.trim().startsWith('HR Coordinator');
}

/**
 * Confirmed legacy HR Coordinator stored with role='HR':
 * - R5a: role='HR' with an "HR Coordinator..." title (in HR or non-HR department)
 * - R5b: role='HR' with a valid non-HR department-prefixed email ("hr-<dept>@...") (in HR or non-HR department)
 *
 * Excludes leadership/observer roles and any legacy HR Team Leader position (both valid R6 TLs
 * and empty/HR-only legacy TLs, which must fail closed to R7 rather than bypassing via CO markers).
 */
export function isLegacyHRCoordinatorActor(user: HRRoleProfile | null | undefined): boolean {
  if (!user || user.role !== 'HR') return false;
  if (isLegacyHRTeamLeaderPosition(user)) return false;
  if (typeof user.title === 'string' && user.title.trim().startsWith('HR Coordinator')) return true;
  if (extractLegacyHREmailDepartment(user.email) !== null) return true;
  return false;
}

/**
 * Unified confirmed HR Coordinator actor classification (Current R4 or Confirmed Legacy R5a/R5b).
 * Never classifies HR leadership, executives, Directors, super_admin, or valid R6 Team Leaders as a Coordinator.
 */
export function isEffectiveHRCoordinatorActor(user: HRRoleProfile | null | undefined): boolean {
  if (!user || !user.role || NON_COORDINATOR_ROLES.has(user.role)) return false;
  return isCurrentHRCoordinatorActor(user) || isLegacyHRCoordinatorActor(user);
}

/**
 * Ambiguous legacy HR profile (R7 / RESTRICTED_LEGACY_HR):
 * role='HR' after excluding Observers, HR Head/Vice Head, valid R6 Team Leaders,
 * and confirmed R5a/R5b Coordinators. Receives least-privilege, self-only access until
 * actual organizational identity is established.
 */
export function isRestrictedLegacyHRActor(user: HRRoleProfile | null | undefined): boolean {
  if (!user || user.role !== 'HR') return false;
  if (isLegacyHRTeamLeaderActor(user)) return false;
  if (isLegacyHRCoordinatorActor(user)) return false;
  return true;
}

/**
 * Central 5-tier organizational HR classification precedence:
 * 1. Observer / Executive roles
 * 2. HR Head and HR Vice Head
 * 3. Valid Team Leader (Canonical Member TL or Valid R6 Legacy TL)
 * 4. Confirmed HR Coordinator (R4, R5a, R5b)
 * 5. Restricted ambiguous legacy HR (R7)
 */
export function classifyHRIdentity(user: HRRoleProfile | null | undefined): HRIdentityClassification {
  if (!user || !user.role) return 'STANDARD';
  if (OBSERVER_EXECUTIVE_ROLES.has(user.role)) return 'OBSERVER';
  if (isHRLeadershipActor(user)) return 'HR_LEADERSHIP';
  if (isEffectiveHRTeamLeaderActor(user)) return 'TEAM_LEADER';
  if (isEffectiveHRCoordinatorActor(user)) return 'HR_COORDINATOR';
  if (isRestrictedLegacyHRActor(user)) return 'RESTRICTED_LEGACY_HR';
  return 'STANDARD';
}

/**
 * Resolves the assigned department for any confirmed HR Coordinator (R4 or R5a/R5b).
 * Precedence: explicit Coordinator title suffix -> legacy hr-<dept>@ email token.
 * Returns null if an explicit Coordinator title lacks a suffix (fail closed).
 */
export function resolveCoordinatorDepartment(user: HRRoleProfile | null | undefined): string | null {
  if (!isEffectiveHRCoordinatorActor(user)) return null;
  if (typeof user?.title === 'string' && user.title.trim().startsWith('HR Coordinator')) {
    return extractCoordinatorTitleDepartment(user.title);
  }
  return extractLegacyHREmailDepartment(user?.email);
}

/**
 * Target-side check enforcing Team Leader operational isolation (FIX-07 & FIX-09 FR-04):
 * matches current HR Coordinators (R4), confirmed legacy role='HR' Coordinators (R5a/R5b,
 * even when stored in a non-HR department), and HR-department role='HR' profiles so Team Leaders
 * cannot bypass Coordinator isolation through alternate role representations.
 */
export const isHRCoordinatorProfile = (
  user: HRRoleProfile | null | undefined
): boolean => {
  if (!user) return false;
  const dept = typeof user.department === 'string' ? user.department.trim().toUpperCase() : '';
  const hasCoordTitle = typeof user.title === 'string' && user.title.trim().startsWith('HR Coordinator');
  if (dept === 'HR' && hasCoordTitle) return true;
  if (user.role === 'HR' && (dept === 'HR' || hasCoordTitle || extractLegacyHREmailDepartment(user.email) !== null)) {
    return true;
  }
  return false;
};

/**
 * Runtime sanitization for stored Team Leader responsible_departments.
 * Strips invalid legacy HR / General / blank / unsupported values so legacy rows
 * can never grant HR operational scope while retaining valid non-HR assignments.
 */
export function effectiveTeamLeaderDepartments(value: unknown): string[] {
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
    const matched = [...legacyNonHRRuntimeSet].find(
      (dept) => dept.toLowerCase() === normalized.toLowerCase()
    );
    if (!matched || seen.has(matched)) continue;
    seen.add(matched);
    result.push(matched);
  }
  return result;
}

/**
 * Strict assignment-time validation for new/updated Team Leader responsibility lists.
 * Rejects HR (any case/whitespace), empty/missing lists, whitespace-only/unsupported
 * entries, exact duplicates, and canonical alias duplicates (e.g. PR + FR or PR + PR-FR).
 */
export function validateTeamLeaderResponsibilities(raw: unknown): string | null {
  if (!Array.isArray(raw) || raw.length === 0) {
    return 'Team Leaders require a unique list of supported non-HR responsible departments.';
  }
  const seenCanonical = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      return 'Team Leaders require a unique list of supported non-HR responsible departments.';
    }
    const trimmed = entry.trim();
    if (trimmed.toUpperCase() === 'HR') {
      return 'HR cannot be assigned as a Team Leader responsibility department.';
    }
    if (trimmed !== entry || !supportedResponsibilitySet.has(trimmed)) {
      return 'Team Leaders require a unique list of supported non-HR responsible departments.';
    }
    const canonical = canonicalDepartment(trimmed);
    if (seenCanonical.has(canonical)) {
      return 'Team Leaders require a unique list of supported non-HR responsible departments.';
    }
    seenCanonical.add(canonical);
  }
  return null;
}

export function hrAppointmentError(body: {
  position?: string; title?: string; responsibleDepartments?: unknown;
}): string | null {
  const rawResponsibilities = body.responsibleDepartments;
  const responsibilities = Array.isArray(rawResponsibilities) ? rawResponsibilities : [];
  const coordinatorTitle = body.title?.startsWith('HR Coordinator');
  if (body.position === 'Team Leader') {
    if (coordinatorTitle) return 'Choose either Coordinator or Team Leader, not both.';
    return validateTeamLeaderResponsibilities(rawResponsibilities);
  } else {
    if (responsibilities.length) return 'Only Team Leaders can receive a responsibility list.';
    if (coordinatorTitle && !hrResponsibilityDepartments.some(department => body.title === `HR Coordinator - ${department}`)) {
      return 'Coordinators require one supported responsible department.';
    }
  }
  return null;
}
