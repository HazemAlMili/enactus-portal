// server/src/controllers/userController.ts
// Fully rewritten to use Supabase instead of Mongoose.

import { Request, Response } from 'express';
import { rejectObserverMutation } from '../lib/observerAuthorization';
import {
  effectiveTeamLeaderDepartments,
  extractLegacyHREmailDepartment,
  hrAppointmentError,
  isEffectiveHRCoordinatorActor,
  isEffectiveHRTeamLeaderActor,
  isHRCoordinatorProfile,
  isHRDepartmentValue,
  isHRLeadershipActor,
  isLegacyHRCoordinatorActor,
  isLegacyHRTeamLeaderActor,
  isRestrictedLegacyHRActor,
  isRetiredDirectorActor,
  isRetiredDirectorRole,
  resolveCoordinatorDepartment,
  validateTeamLeaderResponsibilities,
} from '../lib/hrRecruitmentPolicy';
import { canonicalDepartment, departmentReadScope, sameDepartment, legacyDepartments } from '../lib/departments';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { mapProfile } from './authController';
import { recruit, RecruitmentFailure, isRecruitmentOperationKey } from '../lib/recruitment';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import { reportError, internalError } from '../lib/errorDiagnostics';

// In-memory cache for leaderboard
let leaderboardCache: { data: any[]; timestamp: number } | null = null;
const CACHE_TTL = 15000; // 15 seconds (reduced for faster updates)

/**
 * GET /api/users/leaderboard
 */
export const getLeaderboard = async (req: Request, res: Response) => {
  const startTime = Date.now();

  try {
    const currentUser = (req as any).user;
    const isTest = currentUser?.is_test === true;

    // Universal leaderboard: same ranking for ALL roles (no department filtering)
    // Only skip cache for test-mode users (they have isolated data)
    if (!isTest && leaderboardCache && (Date.now() - leaderboardCache.timestamp) < CACHE_TTL) {
      res.set('X-Cache', 'HIT');
      const rankIndex = leaderboardCache.data.findIndex(user => user.id === currentUser.id);
      return res.json({ topUsers: leaderboardCache.data.slice(0, 5), currentUserRank: rankIndex === -1 ? null : rankIndex + 1 });
    }

    const supabase = getSupabaseAdmin();

    let query = supabase
      .from('profiles')
      .select('id, name, hours_approved, department')
      .eq('role', 'Member')
      .neq('role', 'super_admin')
      .eq('is_highboard', false)
      .not('department', 'is', null)
      .order('hours_approved', { ascending: false });

    if (isTest) {
      query = query.eq('is_test', true);
    } else {
      query = query.neq('is_test', true);
    }

    // No department filtering — leaderboard is uniform across all accounts

    const { data: users, error } = await query;
    if (error) throw error;

    const mappedUsers = (users || []).map(u => ({
      id: u.id,
      name: u.name,
      department: u.department,
      hoursApproved: u.hours_approved
    }));

    const rankIndex = mappedUsers.findIndex(u => u.id === currentUser.id);
    const currentUserRank = rankIndex !== -1 ? rankIndex + 1 : null;

    const responseData = {
      topUsers: mappedUsers.slice(0, 5),
      currentUserRank
    };

    if (!isTest) {
      leaderboardCache = { data: mappedUsers, timestamp: Date.now() };
    }
    console.log(`✅ Leaderboard fetched in ${Date.now() - startTime}ms`);

    res.set('X-Cache', 'MISS');
    res.json(responseData);
  } catch (error) {
    internalError(res, 'getLeaderboard', error, 'Server Error');
  }
};

/**
 * GET /api/users
 * Role-based filtering — same logic as before, now using Supabase.
 */
export const getUsers = async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    const isTest = currentUser?.is_test === true;

    // Build the base query
    let query = supabase
      .from('profiles')
      .select('*')
      .neq('role', 'super_admin');

    // Squad lists members; other consumers retain their existing profile lists.
    // Apply this in addition to the authenticated department/test scope below.
    const isSquadView = req.query?.view === 'squad';
    if (isSquadView) {
      query = query.eq('role', 'Member').eq('is_highboard', false);
    }

    // Isolation: test users only see test users
    if (isTest) {
      query = query.eq('is_test', true);
    } else {
      query = query.neq('is_test', true);
    }

    // Role-based department scoping
    const role = currentUser?.role;
    const dept = currentUser?.department;
    // FR-10: HR Head and HR Vice Head share identical organization-wide read-only observation
    // with identical foreign private-field minimization.
    const isHRLeadership = (role === 'Head' || role === 'Vice Head') && dept === 'HR';

    if (isHRLeadership) {
      // Organization-wide observation; private profile fields stay HR-only.
    } else if (role === 'Head' || role === 'Vice Head') {
      query = query.in('department', departmentReadScope([dept]));
    } else if (isEffectiveHRTeamLeaderActor(currentUser)) {
      const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsible_departments);
      if (tlDepts.length > 0) {
        query = query.in('department', departmentReadScope(tlDepts)).neq('role', 'HR');
      } else {
        query = query.eq('id', currentUser.id);
      }
    } else if (role === 'HR') {
      if (isLegacyHRCoordinatorActor(currentUser)) {
        const coordDept = resolveCoordinatorDepartment(currentUser);
        const hasCoordTitle = typeof currentUser.title === 'string' && currentUser.title.trim().startsWith('HR Coordinator');
        if (!hasCoordTitle && coordDept && extractLegacyHREmailDepartment(currentUser.email)) {
          // Preserve exact legacy hr-<dept>@ email-prefix roster scope (compat with department-compatibility & squad-roster)
          query = isSquadView
            ? query.in('department', departmentReadScope([coordDept])).neq('id', currentUser.id)
            : query.in('department', departmentReadScope([coordDept]));
        } else if (coordDept) {
          // Crew Teams (?view=squad) shows supervised department members only (never the HR Coordinator themselves);
          // default /api/users retains self for Hours/Departments consumers.
          query = isSquadView
            ? query.in('department', departmentReadScope([coordDept])).neq('id', currentUser.id)
            : query.or(`department.in.(${departmentReadScope([coordDept]).map(d => JSON.stringify(d)).join(',')}),id.eq.${currentUser.id}`);
        } else {
          // Malformed Coordinator title fails closed (empty on squad view, self-only on default list)
          query = isSquadView
            ? query.eq('id', '00000000-0000-0000-0000-000000000000')
            : query.eq('id', currentUser.id);
        }
      } else {
        // R7: RESTRICTED_LEGACY_HR — self-only profile visibility (no organization-wide roster exposure)
        query = query.eq('id', currentUser.id);
      }
    } else if (role === 'Member' && dept === 'HR' && currentUser?.title?.trim().startsWith('HR Coordinator')) {
      const coordDept = resolveCoordinatorDepartment(currentUser);
      if (coordDept) {
        // Crew Teams (?view=squad) shows supervised department members only (never the HR Coordinator themselves);
        // default /api/users retains self for Hours/Departments consumers.
        query = isSquadView
          ? query.in('department', departmentReadScope([coordDept])).neq('id', currentUser.id)
          : query.or(`department.in.(${departmentReadScope([coordDept]).map(d => JSON.stringify(d)).join(',')}),id.eq.${currentUser.id}`);
      } else {
        query = isSquadView
          ? query.eq('id', '00000000-0000-0000-0000-000000000000')
          : query.eq('id', currentUser.id);
      }
    } else if (role === 'Member') {
      // Regular member — only see themselves
      query = query.eq('id', currentUser.id);
    }
    // General President sees all

    const { data: users, error } = await query;
    if (error) throw error;

    // Sort by role hierarchy
    const roleOrder: Record<string, number> = {
      'General President': 1, 'Vice President': 2,
      'Operation Director': 3, 'Creative Director': 3,
      'Head': 4, 'Vice Head': 5, 'HR': 6, 'Member': 7
    };
    const sorted = (users || []).sort((a: any, b: any) => {
      const rankA = roleOrder[a.role] || 99;
      const rankB = roleOrder[b.role] || 99;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name);
    });

    res.json(sorted.map(user => isHRLeadership && user.department !== 'HR'
      ? { id: user.id, name: user.name, role: user.role, department: canonicalDepartment(user.department),
          team: user.team, position: user.position, title: user.title }
      : mapProfile(user)));
  } catch (error) {
    internalError(res, 'getUsers', error, 'Server Error');
  }
};

/**
 * POST /api/users
 * Creates a new user in Supabase Auth + public.profiles.
 */
export const createUser = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const body = (req as any).validatedBody;
    const { role, position } = body;
    const legacyInput = legacyDepartments.includes(body.department) || /^HR Coordinator - (PR|FR)$/.test(body.title || '') ||
      body.responsibleDepartments?.some((value: any) => legacyDepartments.includes(value)) || body.team === 'UI/UX';
    const department = body.department ? canonicalDepartment(body.department) : body.department;
    const title = body.title?.replace(/^HR Coordinator - (PR|FR)$/, 'HR Coordinator - PR-FR');
    const mappedResponsibilities = body.responsibleDepartments?.map(canonicalDepartment);
    const responsibleDepartments = legacyInput && mappedResponsibilities ? [...new Set(mappedResponsibilities)] : mappedResponsibilities;
    const currentUser = (req as any).user;
    const supabase = getSupabaseAdmin();

    // Retired Director actors cannot recruit, and Director roles cannot be assigned to new accounts.
    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    if (isRetiredDirectorRole(role)) {
      return res.status(403).json({ message: 'Director roles are retired and cannot be assigned to new accounts.' });
    }

    // R7: Ambiguous legacy role='HR' profiles are denied recruitment privileges.
    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to recruit users.' });
    }

    // FR-02/FR-03: Never allow HR in Team Leader responsibility lists for any actor (including super_admin).
    if (Array.isArray(body.responsibleDepartments) && body.responsibleDepartments.some(isHRDepartmentValue)) {
      return res.status(400).json({ message: 'HR cannot be assigned as a Team Leader responsibility department.' });
    }
    if (currentUser.role === 'super_admin' && !legacyInput) {
      if (position === 'Team Leader') {
        const respError = validateTeamLeaderResponsibilities(body.responsibleDepartments);
        if (respError) return res.status(400).json({ message: respError });
      } else if (Array.isArray(body.responsibleDepartments) && body.responsibleDepartments.length > 0) {
        return res.status(400).json({ message: 'Only Team Leaders can receive a responsibility list.' });
      }
    }

    // HR recruitment permission checks (Super Admin Bypasses role ceiling only)
    if (currentUser.role !== 'super_admin') {
      const hrHead = isHRLeadershipActor(currentUser);
      const tlActor = !hrHead && isEffectiveHRTeamLeaderActor(currentUser);
      const coordinator = !hrHead && !isLegacyHRTeamLeaderActor(currentUser) && isEffectiveHRCoordinatorActor(currentUser);
      const ordinaryRecruiter = hrHead || tlActor || coordinator;
      if (hrHead) {
        if (role !== 'Member' || department !== 'HR') {
          return res.status(403).json({ message: 'HR Head and Vice Head can appoint Members only within HR.' });
        }
        const appointmentError = hrAppointmentError({ position, title, responsibleDepartments: legacyInput ? responsibleDepartments : body.responsibleDepartments });
        if (appointmentError) return res.status(400).json({ message: appointmentError });
      } else if (ordinaryRecruiter) {
        if (role !== 'Member' || position === 'Team Leader' || title?.startsWith('HR Coordinator') || responsibleDepartments?.length) {
          return res.status(403).json({ message: 'This recruiter may create ordinary Members only; leadership provisioning is outside the portal.' });
        }
        if (coordinator) {
          const resolvedCoordDept = resolveCoordinatorDepartment(currentUser);
          // Preserve the existing recruitment precedence for overlapping CO+TL
          // profiles; strip legacy invalid HR entries from TL responsibilities.
          const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsible_departments);
          const rawDepartments = currentUser.role === 'Member' && currentUser.position === 'Team Leader'
            ? tlDepts
            : resolvedCoordDept ? [resolvedCoordDept] : tlDepts;
          const departments = rawDepartments.map(canonicalDepartment);
          const validDepartments = ['IT', 'PM', 'PR-FR', 'Logistics', 'Organization', 'Marketing', 'Multi-Media', 'Presentation'];
          if (!departments.length || !departments.every((dept: string) => validDepartments.includes(dept)) || !departments.includes(department)) {
            return res.status(403).json({ message: 'Recruitment is limited to your assigned department.' });
          }
        }
      }
      if (department === 'HR') {
        if (!['Head', 'Vice Head', 'General President', 'Vice President'].includes(currentUser.role)) {
          return res.status(403).json({ message: 'Only the HR Head (or Board) can recruit HR members.' });
        }
      } else {
        if (currentUser.department === 'HR') {
          const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsible_departments);
          if (tlActor && tlDepts.length > 0) {
            if (!tlDepts.some((value: string) => sameDepartment(value, department))) {
              return res.status(403).json({ message: `You can only recruit for your responsible departments: ${tlDepts.join(', ')}` });
            }
          } else if (tlActor) {
            return res.status(403).json({ message: 'You are not authorized to recruit for this department.' });
          } else if (currentUser.title?.trim().startsWith('HR Coordinator')) {
            const coordDept = resolveCoordinatorDepartment(currentUser);
            if (!coordDept || !sameDepartment(coordDept, department)) {
              return res.status(403).json({
                message: coordDept
                  ? `You can only recruit for the ${coordDept} department.`
                  : 'Recruitment is limited to your assigned department.',
              });
            }
          } else if (currentUser.role === 'Member') {
            return res.status(403).json({ message: 'You are not authorized to recruit for this department.' });
          }
        }
      }
    }

    const operationKey = req.get?.('X-Recruitment-Operation');
    if (operationKey && !isRecruitmentOperationKey(operationKey)) {
      return res.status(400).json({ message: 'Invalid recruitment operation key.' });
    }
    if (legacyInput) {
      // Completed historical retries must retain their original digest, UUID and snapshots.
      // New requests cannot create retired selections or manufacture a legacy operation.
      const prior = operationKey ? await supabase.from('recruitment_operations').select('id,state,is_test')
        .eq('actor_id', currentUser.id).eq('request_key', operationKey).maybeSingle() : null;
      if (prior?.error) throw prior.error;
      if (!prior?.data || prior.data.state !== 'completed' || prior.data.is_test !== !!currentUser.is_test) {
        return res.status(400).json({ message: 'Use current departments and teams for new recruitment. Historical requests require a completed matching operation.' });
      }
    }
    const profile = await recruit(supabase, currentUser, body, operationKey);

    res.status(201).json({ id: profile.id, name: profile.name, email: profile.email, role: profile.role });
  } catch (error: any) {
    if (error instanceof RecruitmentFailure) {
      return res.status(error.status).json({ message: error.status === 400 ? error.message : 'Server Error', error: error.message,
        code: error.status === 400 ? 'RECRUITMENT_VALIDATION' : 'RECRUITMENT_INCOMPLETE',
        ...(error.traceId ? { traceId: error.traceId } : {}),
        ...(error.operationKey ? { operationKey: error.operationKey, retryable: true } : {}) });
    }
    const traceId = reportError('recruitment.create', error);
    res.status(500).json({ message: 'Server Error', error: 'The recruitment request could not be completed. Please retry.', code: 'RECRUITMENT_FAILED', traceId });
  }
};

/**
 * DELETE /api/users/:id
 */
export const deleteUser = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    const userId = req.params.id;

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to delete users.' });
    }

    // Fetch the user to delete
    const { data: userToDelete, error: fetchError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (fetchError || !userToDelete) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Isolation check
    if (currentUser?.is_test !== userToDelete.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    // Authorization check
    const isAdmin = ['General President', 'Vice President', 'Head', 'Vice Head'].includes(currentUser.role)
      || isEffectiveHRTeamLeaderActor(currentUser);
    const isHRCoordinator = isEffectiveHRCoordinatorActor(currentUser);
    const isSuperAdmin = currentUser.role === 'super_admin';
    let hasPermission = isSuperAdmin || isAdmin;

    if (isHRCoordinator) {
      const coordDept = resolveCoordinatorDepartment(currentUser);
      hasPermission = hasPermission || !!(coordDept && sameDepartment(userToDelete.department, coordDept));
    }

    if ((currentUser.role === 'Head' || currentUser.role === 'Vice Head') && sameDepartment(userToDelete.department, currentUser.department)) {
      hasPermission = true;
    }

    if (!hasPermission) {
      return res.status(403).json({ message: 'Not authorized to delete this user' });
    }

    if (!isInOrganizationalScope(currentUser, userToDelete)) {
      return res.status(403).json({ message: 'User is outside your authorized organizational scope.' });
    }
    if (!isHRHeadActor(currentUser) && isEffectiveHRTeamLeaderActor(currentUser) && (userToDelete.id === currentUser.id || userToDelete.department === 'HR' || isHRCoordinatorProfile(userToDelete))) {
      return res.status(403).json({ message: 'Team Leaders cannot remove themselves, HR members, or HR Coordinators.' });
    }

    // Delete from Supabase Auth — cascades to profiles via FK
    const { error: deleteError } = await supabase.auth.admin.deleteUser(userId);
    if (deleteError) throw deleteError;

    res.json({ message: 'User removed' });
  } catch (error) {
    internalError(res, 'deleteUser', error, 'Server Error');
  }
};

/**
 * PUT /api/users/avatar
 */
export const updateAvatar = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const { avatar } = req.body ?? {};
    const userId = (req as any).user?.id;
    const supabase = getSupabaseAdmin();

    if (avatar === undefined) {
      return res.status(400).json({ message: 'Avatar data is required' });
    }

    const { data: profile, error } = await supabase
      .from('profiles')
      .update({ avatar: avatar || null })
      .eq('id', userId)
      .select()
      .single();

    if (error) throw error;

    console.log('✅ Avatar updated for:', profile?.name);
    res.json(mapProfile(profile));
  } catch (error) {
    internalError(res, 'updateAvatar', error, 'Server error updating avatar');
  }
};

type WarningActor = {
  id: string;
  role?: string | null;
  department?: string | null;
  title?: string | null;
  position?: string | null;
  responsible_departments?: unknown;
  is_test?: boolean | null;
};

type WarningTarget = {
  id: string;
  role?: string | null;
  department?: string | null;
  title?: string | null;
  is_test?: boolean | null;
};

const isHRHeadActor = (user: WarningActor): boolean =>
  isHRLeadershipActor(user);

const isHRTeamLeaderActor = (user: WarningActor): boolean =>
  isEffectiveHRTeamLeaderActor(user);

const normalizeResponsibleDepartments = (value: unknown): string[] =>
  effectiveTeamLeaderDepartments(value);

const getWarningScopeError = (
  currentUser: WarningActor,
  targetUser: WarningTarget,
  action: 'add' | 'delete'
): { status: number; message: string } | null => {
  // D1: Preserve HR Head / Vice Head HR-department-only warning authority.
  if (isHRHeadActor(currentUser)) {
    if (targetUser.department !== 'HR') {
      return {
        status: 403,
        message: action === 'add'
          ? 'HR Head/Vice Head can only warn HR department members.'
          : 'HR Head/Vice Head can only manage HR department members.',
      };
    }
    return null;
  }

  // FR-01 & D5: Team Leader identification (department === 'HR' && position === 'Team Leader')
  // applies before generic HR-role fallback and takes precedence over Coordinator title.
  if (isHRTeamLeaderActor(currentUser)) {
    // FR-02/FR-03/FR-04: Valid non-HR responsibility list required; legacy HR entries stripped; zero fallback.
    const responsibleDepartments = normalizeResponsibleDepartments(currentUser.responsible_departments);
    if (responsibleDepartments.length === 0) {
      return {
        status: 403,
        message: action === 'add'
          ? 'You have no assigned responsibility departments to issue warnings.'
          : 'You have no assigned responsibility departments to manage warnings.',
      };
    }

    // FR-04 (D4): Self-targeting protection.
    if (targetUser.id === currentUser.id) {
      return {
        status: 403,
        message: action === 'add'
          ? 'Team Leaders cannot issue warnings to themselves.'
          : 'Team Leaders cannot manage warnings on their own account.',
      };
    }

    // FR-05 (D2): Team Leader-only Member eligibility (addWarning also enforces Member-only globally).
    if (targetUser.role !== 'Member') {
      return {
        status: 403,
        message: action === 'add'
          ? 'Team Leaders can only issue warnings to Members.'
          : 'Team Leaders can only delete warnings for Members.',
      };
    }

    // FR-05: HR Members and HR Coordinators are explicitly excluded from Team Leader warning operations.
    const targetDept = typeof targetUser.department === 'string' ? targetUser.department.trim() : '';
    if (targetDept.toUpperCase() === 'HR' || isHRCoordinatorProfile(targetUser)) {
      return {
        status: 403,
        message: action === 'add'
          ? 'Team Leaders cannot issue warnings to HR members or HR Coordinators.'
          : 'Team Leaders cannot manage warnings for HR members or HR Coordinators.',
      };
    }

    // FR-02 & FR-06 (D4): Target department must match an assigned non-HR responsibility department.
    if (!targetDept || !responsibleDepartments.some((dept) => sameDepartment(dept, targetDept))) {
      return {
        status: 403,
        message: action === 'add'
          ? 'You are only authorized to warn members of your assigned responsibility departments.'
          : 'You are only authorized to manage warnings for members of your assigned responsibility departments.',
      };
    }

    return null;
  }

  // D5 & FIX-09: Current and confirmed legacy HR Coordinators share identical assigned-department warning scope.
  if (isEffectiveHRCoordinatorActor(currentUser)) {
    const coordDept = resolveCoordinatorDepartment(currentUser);
    if (!coordDept || !sameDepartment(targetUser.department, coordDept)) {
      return {
        status: 403,
        message: coordDept
          ? (action === 'add'
            ? `You are authorized to warn members of the ${coordDept} department only.`
            : `You are authorized to manage members of the ${coordDept} department only.`)
          : (action === 'add'
            ? 'You have no assigned department to issue warnings.'
            : 'You have no assigned department to manage warnings.'),
      };
    }
  }

  return null;
};

/**
 * POST /api/users/:id/warning
 */
export const addWarning = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const targetUserId = req.params.id;
    const { reason } = req.body;
    const currentUser = (req as any).user;
    const supabase = getSupabaseAdmin();

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to issue warnings.' });
    }

    const isHRCoordinator = isEffectiveHRCoordinatorActor(currentUser);

    const isAuthorized = (
      currentUser.role === 'super_admin' ||
      currentUser.role === 'Head' || currentUser.role === 'Vice Head' ||
      currentUser.role === 'General President' ||
      isHRHeadActor(currentUser) || isEffectiveHRTeamLeaderActor(currentUser) || isHRCoordinator
    );

    if (!isAuthorized) {
      return res.status(403).json({ message: 'Only HR can issue warnings.' });
    }

    // FR-03 (D3/D5): Deny empty/invalid Team Leader responsibilities immediately with HTTP 403.
    if (!isHRHeadActor(currentUser) && isHRTeamLeaderActor(currentUser) && normalizeResponsibleDepartments(currentUser.responsible_departments).length === 0) {
      return res.status(403).json({ message: 'You have no assigned responsibility departments to issue warnings.' });
    }

    // Each retry re-reads the target and runs the same eligibility/scope checks.
    // A conditional UPDATE prevents another writer's warnings being overwritten.
    const newWarning = { reason: reason || 'Violation of conduct', date: new Date().toISOString(), issuer: currentUser.name };
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: targetUser, error: fetchError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', targetUserId)
        .single();

      if (fetchError || !targetUser) return res.status(404).json({ message: 'User not found' });
      if (targetUser.role !== 'Member') return res.status(400).json({ message: 'Warnings can only be issued to Members.' });
      if (currentUser.is_test !== targetUser.is_test) return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });

      const scopeError = getWarningScopeError(currentUser, targetUser, 'add');
      if (scopeError) {
        return res.status(scopeError.status).json({ message: scopeError.message });
      }

      // Append to warnings JSONB array
      const currentWarnings: any[] = targetUser.warnings || [];
      const updatedWarnings = [...currentWarnings, newWarning];

      let updateQuery = supabase
        .from('profiles')
        .update({ warnings: updatedWarnings })
        .eq('id', targetUserId);
      updateQuery = targetUser.warnings == null
        ? updateQuery.is('warnings', null)
        : updateQuery.eq('warnings', JSON.stringify(targetUser.warnings));
      const { data: updated, error: updateError } = await updateQuery.select().maybeSingle();

      if (updateError) throw updateError;
      if (!updated) continue;

      return res.json({ message: 'Warning issued successfully.', warnings: updated.warnings });
    }
    return res.status(409).json({ message: 'Warnings changed concurrently. Refresh and try again.' });
  } catch (error) {
    internalError(res, 'addWarning', error, 'Server Error');
  }
};

/**
 * DELETE /api/users/:id/warning/:index
 */
export const deleteWarning = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const targetUserId = req.params.id;
    const warningIndex = Number(req.params.index);
    const currentUser = (req as any).user;
    const supabase = getSupabaseAdmin();

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to manage warnings.' });
    }

    const isHRCoordinator = isEffectiveHRCoordinatorActor(currentUser);

    const isAuthorized = (
      currentUser.role === 'super_admin' ||
      currentUser.role === 'Head' || currentUser.role === 'Vice Head' ||
      currentUser.role === 'General President' ||
      isHRHeadActor(currentUser) || isEffectiveHRTeamLeaderActor(currentUser) || isHRCoordinator
    );

    if (!isAuthorized) {
      return res.status(403).json({ message: 'Only HR can manage warnings.' });
    }

    // FR-03 (D3/D5): Deny empty/invalid Team Leader responsibilities immediately with HTTP 403.
    if (!isHRHeadActor(currentUser) && isHRTeamLeaderActor(currentUser) && normalizeResponsibleDepartments(currentUser.responsible_departments).length === 0) {
      return res.status(403).json({ message: 'You have no assigned responsibility departments to manage warnings.' });
    }

    const { data: targetUser, error: fetchError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', targetUserId)
      .single();

    if (fetchError || !targetUser) return res.status(404).json({ message: 'User not found' });
    if (currentUser.is_test !== targetUser.is_test) return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });

    const scopeError = getWarningScopeError(currentUser, targetUser, 'delete');
    if (scopeError) {
      return res.status(scopeError.status).json({ message: scopeError.message });
    }

    // Remove from warnings array
    const currentWarnings: any[] = targetUser.warnings || [];
    if (!/^\d+$/.test(String(req.params.index)) || !Number.isSafeInteger(warningIndex) || warningIndex < 0 || warningIndex >= currentWarnings.length) {
      return res.status(400).json({ message: 'Invalid warning index.' });
    }
    
    const updatedWarnings = currentWarnings.filter((_, i) => i !== warningIndex);

    const { data: updated, error: updateError } = await supabase
      .from('profiles')
      .update({ warnings: updatedWarnings })
      .eq('id', targetUserId)
      .eq('warnings', JSON.stringify(currentWarnings))
      .select()
      .maybeSingle();

    if (updateError) throw updateError;
    // Retrying an index against a shifted array could delete a different warning.
    if (!updated) return res.status(409).json({ message: 'Warnings changed concurrently. Refresh and try again.' });

    res.json({ message: 'Warning deleted successfully.', warnings: updated.warnings });
  } catch (error) {
    internalError(res, 'deleteWarning', error, 'Server Error');
  }
};

/**
 * GET /api/users/warnings-insights
 * Aggregates warnings count for all members.
 */
export const getWarningsInsights = async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    const isTest = currentUser?.is_test === true;

    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to view warning insights.' });
    }

    let query = supabase
      .from('profiles')
      .select('id, name, department, role, title, email, warnings')
      .eq('role', 'Member')
      .neq('role', 'super_admin');

    if (isTest) {
      query = query.eq('is_test', true);
    } else {
      query = query.neq('is_test', true);
    }

    // Role-based scoping for Warnings Insights
    const role = currentUser?.role;
    const dept = currentUser?.department;
    const isTLInsights = !isHRHeadActor(currentUser) && isEffectiveHRTeamLeaderActor(currentUser);
    const isCoordInsights = !isHRHeadActor(currentUser) && !isTLInsights && isEffectiveHRCoordinatorActor(currentUser);

    // Ordinary non-TL, non-Coordinator HR Members admitted via authorize('HR') cannot read org-wide insights.
    if (role === 'Member' && !isTLInsights && !isCoordInsights) {
      return res.status(403).json({ message: 'Not authorized to view warning insights.' });
    }

    // Standard Heads and Vice Heads see only their own department (incl. legacy PR/FR aliases; HR leadership exempt)
    if ((role === 'Head' || role === 'Vice Head') && dept !== 'HR') {
      query = query.in('department', departmentReadScope([dept]));
    } else if (isTLInsights) {
      const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsible_departments);
      if (!tlDepts.length) {
        return res.json([]);
      }
      query = query.in('department', departmentReadScope(tlDepts));
    } else if (isCoordInsights) {
      const coordDept = resolveCoordinatorDepartment(currentUser);
      if (!coordDept) {
        return res.json([]);
      }
      query = query.in('department', departmentReadScope([coordDept]));
    }

    const { data: users, error } = await query;
    if (error) throw error;

    const insights = (users || [])
      .filter(u => u.warnings && Array.isArray(u.warnings) && u.warnings.length > 0)
      .filter(u => (!isTLInsights && !isCoordInsights) || (u.department !== 'HR' && !isHRCoordinatorProfile(u)))
      .map(u => ({
        id: u.id,
        name: u.name,
        department: canonicalDepartment(u.department),
        warningCount: (u.warnings as any[]).length,
        warnings: u.warnings
      }))
      .sort((a, b) => b.warningCount - a.warningCount);

    res.json(insights);
  } catch (error) {
    internalError(res, 'getWarningsInsights', error, 'Server Error');
  }
};
/**
 * GET /api/users/:id/history
 * Comprehensive view for HR/Admin: Profile + Warnings + Hour Logs + Tasks
 */
export const getMemberHistory = async (req: Request, res: Response) => {
  try {
    const targetUserId = req.params.id;
    const currentUser = (req as any).user;
    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    console.log(`🔍 Member History Request for ID: ${targetUserId} by ${currentUser?.name}`);

    if (!targetUserId || targetUserId === 'null' || targetUserId === 'undefined') {
      return res.status(400).json({ message: 'Invalid Member ID' });
    }
    
    const supabase = getSupabaseAdmin();
    const isTest = currentUser?.is_test === true;

    // 1. Fetch Profile (with warnings)
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', targetUserId)
      .single();

    if (profileError || !profile) {
      return res.status(404).json({ message: 'Member profile not found' });
    }

    // Security Isolation Check
    if (isTest !== profile.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    if (!isInOrganizationalScope(currentUser, profile)) {
      return res.status(403).json({ message: 'User is outside your authorized organizational scope.' });
    }
    if (isEffectiveHRTeamLeaderActor(currentUser) && (profile.id === currentUser.id || profile.department === 'HR' || isHRCoordinatorProfile(profile))) {
      return res.status(403).json({ message: 'Team Leaders cannot view personal, HR member, or HR Coordinator history.' });
    }

    // 2. Fetch Hour Logs (all, including pending)
    const { data: logs, error: logsError } = await supabase
      .from('hour_logs')
      .select('*')
      .eq('user_id', targetUserId)
      .order('date', { ascending: false });

    if (logsError) throw logsError;

    // 3. Fetch Task History (all statuses)
    const { data: tasks, error: tasksError } = await supabase
      .from('tasks')
      .select('*')
      .eq('assigned_to', targetUserId)
      .order('created_at', { ascending: false });

    if (tasksError) throw tasksError;

    res.json({
      profile: mapProfile(profile),
      logs: (logs || []).map(l => ({
        id: l.id,
        amount: Number(l.amount),
        description: l.description,
        status: l.status,
        date: l.date
      })),
      tasks: (tasks || []).map(t => ({
        id: t.id,
        title: t.title,
        status: t.status,
        deadline: t.deadline,
        createdAt: t.created_at
      }))
    });
  } catch (error) {
    internalError(res, 'getMemberHistory', error, 'Server Error');
  }
};
