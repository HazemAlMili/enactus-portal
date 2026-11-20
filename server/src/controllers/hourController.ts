// server/src/controllers/hourController.ts
// Fully rewritten to use Supabase instead of Mongoose.

import { Request, Response } from 'express';
import { internalError } from '../lib/errorDiagnostics';
import { rejectObserverMutation } from '../lib/observerAuthorization';
import { canonicalDepartment, departmentReadScope, sameDepartment, resolveHRDepartment, operationDepartments } from '../lib/departments';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { fitsHourLogStorage } from '../lib/hourAmount';
import { isInOrganizationalScope } from '../lib/organizationalScope';

/**
 * POST /api/hours
 */
export const submitHours = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const { amount, description, date, targetUserId } = req.body;
    const currentUser = (req as any).user;
    const supabase = getSupabaseAdmin();

    const isHRCoordinator = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.title?.startsWith('HR Coordinator');
    const isTeamLeader = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length > 0;
    const isSuperAdmin = currentUser.role === 'super_admin';
    const canGiveHours = isSuperAdmin || ['HR', 'General President', 'Vice President'].includes(currentUser.role) || currentUser.department === 'HR' || isHRCoordinator || isTeamLeader;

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

    if (targetUserId && canGiveHours) {
      const { data: targetUser, error: targetError } = await supabase.from('profiles').select('*').eq('id', targetUserId).single();
      if (targetError) throw targetError;

      // Isolation check
      if (targetUser && currentUser.is_test !== targetUser.is_test) {
        return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
      }
      if (!targetUser || !isInOrganizationalScope(currentUser, targetUser)) {
        return res.status(403).json({ message: 'User is outside your authorized organizational scope.' });
      }
      // HR department restriction — allow Heads, GP, VP, HR role, and HR Coordinators/TLs assigned to HR dept
      if (targetUser && targetUser.department === 'HR') {
        const coordDeptForHR = isHRCoordinator ? currentUser.title.split(' - ')[1] : null;
        const hasHRAuth = ['Head', 'Vice Head', 'General President', 'Vice President'].includes(currentUser.role)
          || currentUser.role === 'HR'
          || (isHRCoordinator && coordDeptForHR === 'HR')
          || isTeamLeader;
        if (!hasHRAuth) {
          return res.status(403).json({ message: 'Only the HR Head can add hours for HR Department members.' });
        }
      }
      // HR Coordinator dept restriction
      if (isHRCoordinator) {
        const coordDept = currentUser.title.split(' - ')[1];
        if (coordDept && targetUser && !sameDepartment(targetUser.department, coordDept) && targetUser.id !== currentUser.id) {
          return res.status(403).json({ message: `You are authorized to add hours only for the ${coordDept} department.` });
        }
      }
      // Team Leader dept restriction
      if (isTeamLeader && targetUser && !currentUser.responsible_departments.some((dept: string) => sameDepartment(dept, targetUser.department)) && targetUser.id !== currentUser.id) {
        return res.status(403).json({ message: `You are authorized to add hours only for members in: ${currentUser.responsible_departments.join(', ')}` });
      }

      logData.user_id = targetUserId;
      logData.status = 'Approved';
      logData.approved_by = currentUser.id;

    } else {
      logData.user_id = currentUser.id;

      // Auto-approve for HR/Board and HR Team Leaders/Coordinators logging own hours
      if (['HR', 'General President', 'Vice President'].includes(currentUser.role) || isTeamLeader || isHRCoordinator) {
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
    const isTest = currentUser.is_test === true;

    let userIds: string[] | null = null; // null = no filter (see all)

    const getProfileIds = async (filters: Record<string, any>): Promise<string[]> => {
      let q = supabase.from('profiles').select('id');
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
      return (data || []).map((u: any) => u.id);
    };

    const role = currentUser.role;
    const dept = currentUser.department;

    if (role === 'Member' && dept === 'HR' && currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length > 0) {
      userIds = await getProfileIds({ department: currentUser.responsible_departments });
      if (!userIds.includes(currentUser.id)) userIds.push(currentUser.id);
    } else if (dept === 'HR' && role === 'Member') {
      if (currentUser.title?.startsWith('HR Coordinator')) {
        const coordDept = currentUser.title.split(' - ')[1];
        userIds = coordDept ? await getProfileIds({ department: coordDept }) : [currentUser.id];
        if (!userIds.includes(currentUser.id)) userIds.push(currentUser.id);
      } else {
        userIds = [currentUser.id];
      }
    } else if (role === 'Member') {
      userIds = [currentUser.id];
    } else if (role === 'Head' || role === 'Vice Head') {
      userIds = await getProfileIds({ department: dept });
    } else if (role === 'Operation Director') {
      userIds = await getProfileIds({ department: operationDepartments });
    } else if (role === 'Creative Director') {
      userIds = await getProfileIds({ department: ['Marketing', 'Multi-Media', 'Presentation', 'Organization'] });
    } else if (role === 'HR') {
      const email = currentUser.email || '';
      const hrMatch = email.match(/^hr-(.+)@/);
      if (hrMatch) {
        const deptName = resolveHRDepartment(hrMatch[1]);
        userIds = await getProfileIds({ department: deptName });
      } else {
        const { department } = req.query;
        if (department && department !== 'All') {
          userIds = await getProfileIds({ department: department as string });
        }
        // else null = see all
      }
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
  if (rejectObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    if (currentUser.role === 'Operation Director' || currentUser.role === 'Creative Director') {
      return res.status(403).json({ message: 'Directors have read-only access and cannot approve hours.' });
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

    // Permission check
    const isHRMember = currentUser.department === 'HR' && currentUser.role === 'Member';

    if (isHRMember && currentUser.title?.startsWith('HR Coordinator')) {
      const { data: targetUser } = await supabase.from('profiles').select('department').eq('id', log.user_id).single();
      const coordDept = currentUser.title.split(' - ')[1];
      if (targetUser && !sameDepartment(targetUser.department, coordDept) && coordDept !== 'HR' && log.user_id !== currentUser.id) {
        return res.status(403).json({ message: `You can only approve hours for ${coordDept} department.` });
      }
    } else if (isHRMember && currentUser.position === 'Team Leader' && currentUser.responsible_departments) {
      const { data: targetUser } = await supabase.from('profiles').select('department').eq('id', log.user_id).single();
      if (targetUser && !currentUser.responsible_departments.some((value: string) => sameDepartment(value, targetUser.department)) && log.user_id !== currentUser.id) {
        return res.status(403).json({ message: `You can only approve hours for your responsible departments: ${currentUser.responsible_departments.join(', ')}` });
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
  if (rejectObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    const logId = req.params.id;

    // 1. Fetch the log
    const { data: log, error: fetchError } = await supabase
      .from('hour_logs')
      .select('*')
      .eq('id', logId)
      .single();

    if (fetchError || !log) return res.status(404).json({ message: 'Log not found' });

    // 2. Permission check (Board or HR only)
    const canDelete = ['HR', 'General President', 'Vice President', 'Head', 'Vice Head'].includes(currentUser.role) || currentUser.department === 'HR';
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
  if (rejectObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    const { userId } = req.body;

    // Permission check (Board or HR only)
    const canRecalculate = ['HR', 'General President', 'Vice President'].includes(currentUser.role) || (currentUser.department === 'HR' && ['Head', 'Vice Head'].includes(currentUser.role));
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
