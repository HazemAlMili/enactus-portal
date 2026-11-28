// server/src/controllers/hourController.ts
// Fully rewritten to use Supabase instead of Mongoose.

import { Request, Response, NextFunction } from 'express';
import { internalError } from '../lib/errorDiagnostics';
import { rejectObserverMutation } from '../lib/observerAuthorization';
import { canonicalDepartment, departmentReadScope, sameDepartment } from '../lib/departments';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { fitsHourLogStorage } from '../lib/hourAmount';
import { isInOrganizationalScope } from '../lib/organizationalScope';
import {
  effectiveTeamLeaderDepartments,
  isEffectiveHRCoordinatorActor,
  isEffectiveHRTeamLeaderActor,
  isHRCoordinatorProfile,
  isHRLeadershipActor,
  isRestrictedLegacyHRActor,
  isRetiredDirectorActor,
  resolveCoordinatorDepartment,
} from '../lib/hrRecruitmentPolicy';

// Owner-approved Hours-specific authorization boundaries (2026-11-27):
// 1. General President, Vice President, and super_admin are observation-only in Hours.
// 2. HR Team Leaders (canonical Member TL and valid R6 Legacy HR TL) cannot view or mutate their own hours.
const HOURS_OBSERVER_ROLES = new Set(['General President', 'Vice President', 'super_admin']);

const isHoursObserverActor = (user: { role?: string | null } | null | undefined): boolean =>
  Boolean(user?.role && HOURS_OBSERVER_ROLES.has(user.role));

const isHRTeamLeaderActor = (user: any): boolean =>
  isEffectiveHRTeamLeaderActor(user);

export const rejectHoursObserverMutation = (req: Request, res: Response): boolean => {
  if (rejectObserverMutation(req, res)) return true;
  if (!isHoursObserverActor((req as any).user)) return false;
  res.status(403).json({
    message: 'This account has observation-only access in Hours.',
    code: 'HOURS_OBSERVATION_ONLY',
  });
  return true;
};

export const rejectHoursObserverMiddleware = (req: Request, res: Response, next: NextFunction) => {
  if (rejectHoursObserverMutation(req, res)) return;
  next();
};

/**
 * POST /api/hours
 */
export const submitHours = async (req: Request, res: Response) => {
  if (rejectHoursObserverMutation(req, res)) return;
  try {
    const { amount, description, date, targetUserId } = req.body;
    const currentUser = (req as any).user;

    // Retired Directors have no Hours creation or management privileges.
    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    // R7: Ambiguous legacy role='HR' profiles are denied all Hours creations (self and target).
    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to create or manage hours.' });
    }

    const isTLPosition = isHRTeamLeaderActor(currentUser);
    const normalizedTargetUserId = typeof targetUserId === 'string' ? targetUserId.trim() : '';

    // FR-02: Team Leaders cannot log hours for themselves (implicit or explicit target).
    if (
      isTLPosition &&
      (!normalizedTargetUserId || normalizedTargetUserId.toLowerCase() === String(currentUser.id).toLowerCase())
    ) {
      return res.status(403).json({ message: 'Team Leaders are not authorized to log or manage their own hours.' });
    }

    const supabase = getSupabaseAdmin();

    const isHRCoordinator = !isTLPosition && isEffectiveHRCoordinatorActor(currentUser);
    const coordDept = isHRCoordinator ? resolveCoordinatorDepartment(currentUser) : null;
    const tlDepts = isTLPosition ? effectiveTeamLeaderDepartments(currentUser.responsible_departments) : [];
    const isTeamLeader = isTLPosition && tlDepts.length > 0;
    if (isTLPosition && !isTeamLeader) {
      return res.status(403).json({ message: 'Team Leaders without valid non-HR department assignments are not authorized to manage hours.' });
    }
    const canGiveHours = isHRLeadershipActor(currentUser) || isHRCoordinator || isTeamLeader;

    // Fail closed when a caller without Hours grant authority supplies another user's targetUserId
    // (prevents silent fallback to a Pending self-log; preserves legitimate self-hours submissions).
    if (
      normalizedTargetUserId &&
      !canGiveHours &&
      normalizedTargetUserId.toLowerCase() !== String(currentUser.id).toLowerCase()
    ) {
      return res.status(403).json({ message: 'You are not authorized to submit hours for another user.' });
    }

    // Amount is total minutes (integer) — sent directly from frontend
    const finalAmount = Math.round(Number(amount)) || 0;
    if (finalAmount === 0) {
      return res.status(400).json({ message: 'Amount must be at least one minute in magnitude.' });
    }
    if (!fitsHourLogStorage(finalAmount)) {
      return res.status(400).json({ message: 'Rounded amount exceeds hour log storage capacity (9999 minutes in magnitude).' });
    }

    const logData: any = {
      amount: finalAmount,
      description,
      date: date || new Date().toISOString(),
      is_test: currentUser.is_test || false,
    };

    if (normalizedTargetUserId && canGiveHours) {
      const { data: targetUser, error: targetError } = await supabase.from('profiles').select('*').eq('id', normalizedTargetUserId).single();
      if (targetError) throw targetError;

      // Belt-and-suspenders persisted ownership check for Team Leader self-target
      if (isTLPosition && targetUser && targetUser.id === currentUser.id) {
        return res.status(403).json({ message: 'Team Leaders are not authorized to log or manage their own hours.' });
      }

      // Isolation check
      if (targetUser && currentUser.is_test !== targetUser.is_test) {
        return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
      }
      if (!targetUser || !isInOrganizationalScope(currentUser, targetUser)) {
        return res.status(403).json({ message: 'User is outside your authorized organizational scope.' });
      }
      // HR department restriction — HR Head/Vice Head only (never Team Leaders, Coordinators, or R7)
      if (targetUser && targetUser.department === 'HR' && targetUser.id !== currentUser.id) {
        if (!isHRLeadershipActor(currentUser)) {
          return res.status(403).json({ message: 'Only HR Head/Vice Head (or Board) can manage hours for HR Department members.' });
        }
      }
      // Team Leader dept restriction (precedes Coordinator title; excludes self, HR Members and HR Coordinators)
      if (isTLPosition && targetUser) {
        if (!tlDepts.length || targetUser.department === 'HR' || isHRCoordinatorProfile(targetUser)) {
          return res.status(403).json({ message: 'Team Leaders cannot manage hours for HR members or HR Coordinators.' });
        }
        if (!tlDepts.some((dept: string) => sameDepartment(dept, targetUser.department))) {
          return res.status(403).json({ message: `You are authorized to add hours only for members in: ${tlDepts.join(', ')}` });
        }
      } else if (isHRCoordinator) {
        // Current and confirmed legacy HR Coordinator dept restriction (fail closed when unassigned)
        if (targetUser && targetUser.id !== currentUser.id && (!coordDept || !sameDepartment(targetUser.department, coordDept))) {
          return res.status(403).json({
            message: coordDept
              ? `You are authorized to add hours only for the ${coordDept} department.`
              : 'You are not authorized to add hours for this department.',
          });
        }
      }

      logData.user_id = targetUser.id;
      logData.status = 'Approved';
      logData.approved_by = currentUser.id;

    } else {
      logData.user_id = currentUser.id;

      // Auto-approve for confirmed HR Coordinators logging own hours
      if (isHRCoordinator) {
        logData.status = 'Approved';
        logData.approved_by = currentUser.id;
        
      } else {
        logData.status = 'Pending';
      }
    }

    const { data: hourLog, error } = await supabase.rpc('mutate_hour_log_atomic', {
      p_operation: 'create', p_log: logData, p_expected: null,
    });
    if (error) throw error;

    res.status(201).json(hourLog);
  } catch (error) {
    internalError(res, 'submitHours', error, 'Server Error');
  }
};

/**
 * GET /api/hours
 */
export const getHours = async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    const isTest = currentUser.is_test === true;

    let userIds: string[] | null = null; // null = no filter (see all)

    const getProfileIds = async (filters: Record<string, any>, excludeHRCoordinators = false): Promise<string[]> => {
      let q = supabase.from('profiles').select(excludeHRCoordinators ? 'id, department, title, role, email' : 'id');
      for (const [key, value] of Object.entries(filters)) {
        if (Array.isArray(value)) {
          q = q.in(key, key === 'department' ? departmentReadScope(value) : value);
        } else {
          q = key === 'department' ? q.in(key, departmentReadScope([value])) : q.eq(key, value);
        }
      }
      if (isTest) { q = q.eq('is_test', true); } else { q = q.neq('is_test', true); }
      const { data, error } = await q;
      if (error) throw error;
      const rows = excludeHRCoordinators
        ? (data || []).filter((u: any) => u.department !== 'HR' && !isHRCoordinatorProfile(u))
        : (data || []);
      return rows.map((u: any) => u.id);
    };

    const role = currentUser.role;
    const dept = currentUser.department;
    const rawDepartment = Array.isArray(req.query?.department) ? req.query.department[0] : req.query?.department;
    const requestedDepartment = typeof rawDepartment === 'string' ? rawDepartment.trim() : '';

    // Intersect an optional ?department= query with an already-authorized department list
    // (preserving whitespace/case normalization and PR/FR <-> PR-FR aliases without ever widening scope).
    const intersectAuthorizedDepartments = (allowed: readonly string[]): string[] => {
      if (!requestedDepartment || requestedDepartment.toLowerCase() === 'all') {
        return departmentReadScope(allowed);
      }
      const lowerRequest = requestedDepartment.toLowerCase();
      const canonicalRequest = lowerRequest === 'pr' || lowerRequest === 'fr' || lowerRequest === 'pr-fr'
        ? 'PR-FR'
        : requestedDepartment;
      const matched = allowed.filter((entry) => {
        const canonicalAllowed = canonicalDepartment(entry);
        return canonicalAllowed.toLowerCase() === canonicalRequest.toLowerCase() || sameDepartment(entry, canonicalRequest);
      });
      return matched.length > 0 ? departmentReadScope(matched) : [];
    };

    if (isHRTeamLeaderActor(currentUser)) {
      const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsible_departments);
      if (tlDepts.length > 0) {
        const scopedDepts = intersectAuthorizedDepartments(tlDepts);
        // GAP-HRS-03: Enforce Member-only and non-HR/non-Coordinator filtering at the backend query layer.
        userIds = scopedDepts.length > 0 ? await getProfileIds({ department: scopedDepts, role: 'Member' }, true) : [];
      } else {
        // GAP-HRS-02: Team Leaders have no personal/self-hours read permission; empty, null,
        // or legacy HR-only responsibility lists return zero hour logs (never [currentUser.id]).
        userIds = [];
      }
    } else if (isEffectiveHRCoordinatorActor(currentUser)) {
      // FIX-09 FR-03: Current and confirmed legacy HR Coordinators share identical assigned-dept + self read scope.
      const coordDept = resolveCoordinatorDepartment(currentUser);
      userIds = coordDept ? await getProfileIds({ department: coordDept }) : [currentUser.id];
      if (!userIds.includes(currentUser.id)) userIds.push(currentUser.id);
    } else if (dept === 'HR' && role === 'Member') {
      userIds = [currentUser.id];
    } else if (role === 'Member') {
      userIds = [currentUser.id];
    } else if (role === 'Head' || role === 'Vice Head') {
      userIds = await getProfileIds({ department: dept });
    } else if (isRestrictedLegacyHRActor(currentUser)) {
      // R7: RESTRICTED_LEGACY_HR — self-only read access (ignores ?department= filter; zero org/dept exposure)
      userIds = [currentUser.id];
    } else if (['General President', 'Vice President'].includes(role)) {
      const { department } = req.query;
      if (department && department !== 'All') {
        userIds = await getProfileIds({ department: department as string });
      }
      // else null = see all
    } else if (role === 'super_admin') {
      // Super Admin sees everything - no filter
      userIds = null;
    }

    // Build hour_logs query
    let query = supabase
      .from('hour_logs')
      .select(`*, user:profiles!hour_logs_user_id_fkey(id, name, role, department)`)
      .order('created_at', { ascending: false });

    if (isTest) { query = query.eq('is_test', true); } else { query = query.neq('is_test', true); }
    if (userIds !== null) { query = query.in('user_id', userIds.length > 0 ? userIds : ['00000000-0000-0000-0000-000000000000']); }

    const { data: logs, error } = await query;
    if (error) throw error;

    const mappedLogs = (logs || []).map((log: any) => ({
      id: log.id,
      user: log.user ? { ...log.user, department: canonicalDepartment(log.user.department) } : log.user,
      userId: log.user_id,
      amount: log.amount,
      description: log.description,
      status: log.status,
      createdAt: log.created_at
    }));

    res.json(mappedLogs);
  } catch (error) {
    internalError(res, 'getHours', error, 'Server Error');
  }
};

/**
 * PUT /api/hours/:id
 */
export const updateHourStatus = async (req: Request, res: Response) => {
  if (rejectHoursObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to approve or modify hours.' });
    }

    const { data: log, error: fetchError } = await supabase
      .from('hour_logs')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError || !log) return res.status(404).json({ message: 'Log not found' });

    if (currentUser.is_test !== log.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    const { data: scopeTarget, error: scopeError } = await supabase.from('profiles').select('*').eq('id', log.user_id).maybeSingle();
    if (scopeError) throw scopeError;
    if (!scopeTarget) return res.status(404).json({ message: 'User not found' });
    if (!isInOrganizationalScope(currentUser, scopeTarget)) {
      return res.status(403).json({ message: 'User is outside your authorized organizational scope.' });
    }

    // Permission check (Team Leader takes precedence over Coordinator; excludes self, HR/Coordinators)
    if (isHRTeamLeaderActor(currentUser)) {
      if (log.user_id === currentUser.id || scopeTarget.id === currentUser.id) {
        return res.status(403).json({ message: 'Team Leaders cannot approve or modify their own hour logs.' });
      }
      const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsible_departments);
      if (!tlDepts.length || scopeTarget.department === 'HR' || isHRCoordinatorProfile(scopeTarget)) {
        return res.status(403).json({ message: 'Team Leaders cannot approve hours for HR members or HR Coordinators.' });
      }
      if (!tlDepts.some((value: string) => sameDepartment(value, scopeTarget.department))) {
        return res.status(403).json({ message: `You can only approve hours for your responsible departments: ${tlDepts.join(', ')}` });
      }
    } else if (isEffectiveHRCoordinatorActor(currentUser)) {
      const coordDept = resolveCoordinatorDepartment(currentUser);
      if (log.user_id !== currentUser.id && (!coordDept || !sameDepartment(scopeTarget.department, coordDept))) {
        return res.status(403).json({
          message: coordDept
            ? `You can only approve hours for ${coordDept} department.`
            : 'You are not authorized to approve hours for this department.',
        });
      }
    } else if (currentUser.role === 'Member') {
      return res.status(403).json({ message: 'Members are not authorized to approve hours.' });
    }

    const { status } = req.body;
    if (!['Pending', 'Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ message: 'Invalid hour log status.' });
    }
    const { data: updated, error: updateError } = await supabase.rpc('mutate_hour_log_atomic', {
      p_operation: 'status', p_log: { status, approved_by: currentUser.id }, p_expected: log,
    });

    if (updateError) throw updateError;
    res.json(updated);
  } catch (error) {
    internalError(res, 'updateHourStatus', error);
  }
};

/**
 * DELETE /api/hours/:id
 */
export const deleteHourLog = async (req: Request, res: Response) => {
  if (rejectHoursObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    const logId = req.params.id;

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to delete hour logs.' });
    }

    // 1. Fetch the log
    const { data: log, error: fetchError } = await supabase
      .from('hour_logs')
      .select('*')
      .eq('id', logId)
      .single();

    if (fetchError || !log) return res.status(404).json({ message: 'Log not found' });

    // 2. Permission check (HR Head/Vice Head, Department Head/Vice Head, Team Leader, or confirmed HR Coordinator; GP/VP/super_admin/R7 denied)
    const canDelete = ['Head', 'Vice Head'].includes(currentUser.role)
      || isHRLeadershipActor(currentUser)
      || isHRTeamLeaderActor(currentUser)
      || isEffectiveHRCoordinatorActor(currentUser);
    if (!canDelete) {
      return res.status(403).json({ message: 'Not authorized to delete hour logs.' });
    }

    if (currentUser.is_test !== log.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    const { data: scopeTarget, error: scopeError } = await supabase.from('profiles').select('*').eq('id', log.user_id).maybeSingle();
    if (scopeError) throw scopeError;
    if (!scopeTarget) return res.status(404).json({ message: 'User not found' });
    if (!isInOrganizationalScope(currentUser, scopeTarget)) {
      return res.status(403).json({ message: 'User is outside your authorized organizational scope.' });
    }
    if (isHRTeamLeaderActor(currentUser)) {
      if (log.user_id === currentUser.id || scopeTarget.id === currentUser.id) {
        return res.status(403).json({ message: 'Team Leaders cannot delete their own hour logs.' });
      }
      const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsible_departments);
      if (!tlDepts.length || scopeTarget.department === 'HR' || isHRCoordinatorProfile(scopeTarget) || !tlDepts.some((value: string) => sameDepartment(value, scopeTarget.department))) {
        return res.status(403).json({ message: 'Team Leaders cannot delete hour logs for HR members or HR Coordinators.' });
      }
    }

    const { error: deleteError } = await supabase.rpc('mutate_hour_log_atomic', {
      p_operation: 'delete', p_log: {}, p_expected: log,
    });
    if (deleteError) throw deleteError;

    res.json({ message: 'Hour log deleted successfully' });
  } catch (error) {
    internalError(res, 'deleteHourLog', error, 'Server Error');
  }
};

/**
 * POST /api/hours/recalculate
 */
export const recalculateUserHours = async (req: Request, res: Response) => {
  if (rejectHoursObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    const { userId } = req.body;

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    // Permission check (HR Head/Vice Head only; Team Leaders, Coordinators, R7, and observers are denied)
    const canRecalculate = isHRLeadershipActor(currentUser);
    if (!canRecalculate) {
      return res.status(403).json({ message: 'Not authorized to recalculate hours.' });
    }

    if (!userId) {
      return res.status(400).json({ message: 'User ID is required.' });
    }

    const { data: targetUser, error: targetError } = await supabase
      .from('profiles').select('*').eq('id', userId).maybeSingle();
    if (targetError) throw targetError;
    if (!targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }
    if (currentUser.is_test !== targetUser.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }
    if (!isInOrganizationalScope(currentUser, targetUser)) {
      return res.status(403).json({ message: 'User is outside your authorized organizational scope.' });
    }
    const { data: result, error: recalculateError } = await supabase.rpc('recalculate_hours_atomic', { p_user_id: userId });
    if (recalculateError) throw recalculateError;
    res.json(result);
  } catch (error) {
    internalError(res, 'recalculateUserHours', error, 'Server Error');
  }
};
