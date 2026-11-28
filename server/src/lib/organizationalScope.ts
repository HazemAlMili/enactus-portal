import { sameDepartment } from './departments';
import {
  effectiveTeamLeaderDepartments,
  isHRCoordinatorProfile,
  isLegacyHRCoordinatorActor,
  isLegacyHRTeamLeaderActor,
  isRetiredDirectorActor,
  resolveCoordinatorDepartment,
} from './hrRecruitmentPolicy';
// P1 owner-approved target boundary: existing backend roster scope, with HR Head
// restricted to HR for sensitive resources. This does not grant action eligibility.
type ScopeProfile = {
  id: string; role?: string; department?: string | null; email?: string | null;
  title?: string | null; position?: string | null;
  responsible_departments?: string[] | null; is_test?: boolean | null;
};

export function isInOrganizationalScope(actor: ScopeProfile, target: ScopeProfile): boolean {
  if (actor.is_test !== target.is_test) return false;
  if (actor.role === 'super_admin') return true;
  // getUsers does not expose super_admin profiles to non-root callers.
  if (target.role === 'super_admin') return false;
  if (actor.role === 'Head' || actor.role === 'Vice Head') return sameDepartment(target.department, actor.department);
  if (isRetiredDirectorActor(actor)) return false;
  if (actor.role === 'HR') {
    if (isLegacyHRTeamLeaderActor(actor)) {
      if (target.id === actor.id) return true;
      const scoped = effectiveTeamLeaderDepartments(actor.responsible_departments);
      if (!scoped.length || target.department === 'HR' || isHRCoordinatorProfile(target)) return false;
      return scoped.some(department => sameDepartment(department, target.department));
    }
    if (isLegacyHRCoordinatorActor(actor)) {
      const coordDept = resolveCoordinatorDepartment(actor);
      return target.id === actor.id || (!!coordDept && sameDepartment(target.department, coordDept));
    }
    // R7: RESTRICTED_LEGACY_HR receives self-only scope (no organization-wide or cross-user access).
    return target.id === actor.id;
  }
  if (actor.role === 'Member') {
    if (actor.department === 'HR' && actor.position === 'Team Leader') {
      if (target.id === actor.id) return true;
      const scoped = effectiveTeamLeaderDepartments(actor.responsible_departments);
      if (!scoped.length || target.department === 'HR' || isHRCoordinatorProfile(target)) return false;
      return scoped.some(department => sameDepartment(department, target.department));
    }
    if (actor.department === 'HR' && actor.title?.startsWith('HR Coordinator')) {
      const department = resolveCoordinatorDepartment(actor);
      return target.id === actor.id || (!!department && sameDepartment(target.department, department));
    }
    return target.id===actor.id;
  }
  return actor.role === 'General President' || actor.role === 'Vice President';
}
