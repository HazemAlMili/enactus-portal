// server/src/controllers/userController.ts
// Fully rewritten to use Supabase instead of Mongoose.

import { Request, Response } from 'express';
import { rejectObserverMutation } from '../lib/observerAuthorization';
import { hrAppointmentError } from '../lib/hrRecruitmentPolicy';
import { canonicalDepartment, departmentReadScope, sameDepartment, resolveHRDepartment, operationDepartments, legacyDepartments } from '../lib/departments';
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
    const isTest = currentUser?.is_test === true;

    // Build the base query
    let query = supabase
      .from('profiles')
      .select('*')
      .neq('role', 'super_admin');

    // Squad lists members; other consumers retain their existing profile lists.
    // Apply this in addition to the authenticated department/test scope below.
    if (req.query?.view === 'squad') {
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

    if (role === 'Head' && dept === 'HR') {
      // Organization-wide observation; private profile fields stay HR-only.
    } else if (role === 'Head' || role === 'Vice Head') {
      query = query.in('department', departmentReadScope([dept]));
    } else if (role === 'Operation Director') {
      query = query.in('department', departmentReadScope(operationDepartments));
    } else if (role === 'Creative Director') {
      query = query.in('department', ['Marketing', 'Multi-Media', 'Presentation', 'Organization']);
    } else if (role === 'HR') {
      const email = currentUser.email || '';
      const hrMatch = email.match(/^hr-(.+)@/);
      if (hrMatch) {
        query = query.in('department', departmentReadScope([resolveHRDepartment(hrMatch[1])]));
      }
      // General HR role sees all
    } else if (
      role === 'Member' &&
      dept === 'HR' &&
      currentUser?.position === 'Team Leader' &&
      currentUser?.responsible_departments?.length > 0
    ) {
      const depts = departmentReadScope(currentUser.responsible_departments).map((d: string) => `"${d}"`).join(',');
      query = query.or(`department.in.(${depts}),id.eq.${currentUser.id}`);
    } else if (role === 'Member' && dept === 'HR' && currentUser?.title?.startsWith('HR Coordinator')) {
      const coordDept = currentUser.title.split(' - ')[1];
      if (coordDept) {
        query = query.or(`department.in.(${departmentReadScope([coordDept]).map(d => JSON.stringify(d)).join(',')}),id.eq.${currentUser.id}`);
      } else {
        query = query.eq('id', currentUser.id);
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

    res.json(sorted.map(user => role === 'Head' && dept === 'HR' && user.department !== 'HR'
      ? { id: user.id, name: user.name, role: user.role, department: user.department,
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

    // HR recruitment permission checks (Super Admin Bypasses)
    if (currentUser.role !== 'super_admin') {
      const hrHead = currentUser.department === 'HR' && ['Head', 'Vice Head'].includes(currentUser.role);
      const coordinator = currentUser.role === 'Member' && currentUser.department === 'HR' &&
        currentUser.title?.startsWith('HR Coordinator');
      const ordinaryRecruiter = hrHead || coordinator || (currentUser.department === 'HR' &&
        (currentUser.role === 'HR' || currentUser.position === 'Team Leader'));
      if (hrHead) {
        if (role !== 'Member' || department !== 'HR') {
          return res.status(403).json({ message: 'HR Head and Vice Head can appoint Members only within HR.' });
        }
        const appointmentError = hrAppointmentError({ position, title, responsibleDepartments });
        if (appointmentError) return res.status(400).json({ message: appointmentError });
      } else if (ordinaryRecruiter) {
        if (role !== 'Member' || position === 'Team Leader' || title?.startsWith('HR Coordinator') || responsibleDepartments?.length) {
          return res.status(403).json({ message: 'This recruiter may create ordinary Members only; leadership provisioning is outside the portal.' });
        }
        if (coordinator) {
          const titleDepartment = currentUser.title.split(' - ')[1];
          // Preserve the existing recruitment precedence for overlapping CO+TL
          // profiles; the new Member-only target rule does not narrow their scope.
          const rawDepartments = currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length
            ? currentUser.responsible_departments : titleDepartment ? [titleDepartment] : currentUser.responsible_departments || [];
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
          if (currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length > 0) {
            if (!currentUser.responsible_departments.some((value: string) => sameDepartment(value, department))) {
              return res.status(403).json({ message: `You can only recruit for your responsible departments: ${currentUser.responsible_departments.join(', ')}` });
            }
          } else if (currentUser.title?.startsWith('HR Coordinator')) {
            const coordDept = currentUser.title.split(' - ')[1];
            if (coordDept && !sameDepartment(coordDept, department)) {
              return res.status(403).json({ message: `You can only recruit for the ${coordDept} department.` });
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
    const isAdmin = ['General President', 'Vice President', 'Head', 'Vice Head'].includes(currentUser.role) || currentUser.department === 'HR';
    const isHRCoordinator = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.title?.startsWith('HR Coordinator');
    const isSuperAdmin = currentUser.role === 'super_admin';
    let hasPermission = isSuperAdmin || isAdmin;

    if (isHRCoordinator) {
      const parts = currentUser.title ? currentUser.title.split(' - ') : [];
      const coordDept = parts.length > 1 ? parts[1].trim() : null;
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

    const isHRCoordinator = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.title?.startsWith('HR Coordinator');

    const isAuthorized = (
      currentUser.role === 'super_admin' ||
      currentUser.role === 'HR' || currentUser.role === 'Head' || currentUser.role === 'Vice Head' ||
      currentUser.department === 'HR' || currentUser.role === 'General President' || isHRCoordinator
    );

    if (!isAuthorized) {
      return res.status(403).json({ message: 'Only HR can issue warnings.' });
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

      if (isHRCoordinator) {
        const coordDept = currentUser.title.split(' - ')[1];
        if (coordDept && !sameDepartment(targetUser.department, coordDept)) {
          return res.status(403).json({ message: `You are authorized to warn members of the ${coordDept} department only.` });
        }
      }

      const isHRHead = (currentUser.role === 'Head' || currentUser.role === 'Vice Head') && currentUser.department === 'HR';
      if (isHRHead && targetUser.department !== 'HR') {
        return res.status(403).json({ message: 'HR Head/Vice Head can only warn HR department members.' });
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

    const isHRCoordinator = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.title?.startsWith('HR Coordinator');

    const isAuthorized = (
      currentUser.role === 'super_admin' ||
      currentUser.role === 'HR' || currentUser.role === 'Head' || currentUser.role === 'Vice Head' ||
      currentUser.department === 'HR' || currentUser.role === 'General President' || isHRCoordinator
    );

    if (!isAuthorized) {
      return res.status(403).json({ message: 'Only HR can manage warnings.' });
    }

    const { data: targetUser, error: fetchError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', targetUserId)
      .single();

    if (fetchError || !targetUser) return res.status(404).json({ message: 'User not found' });
    if (currentUser.is_test !== targetUser.is_test) return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });

    if (isHRCoordinator) {
      const coordDept = currentUser.title.split(' - ')[1];
      if (coordDept && !sameDepartment(targetUser.department, coordDept)) {
        return res.status(403).json({ message: `You are authorized to manage members of the ${coordDept} department only.` });
      }
    }

    const isHRHead = (currentUser.role === 'Head' || currentUser.role === 'Vice Head') && currentUser.department === 'HR';
    if (isHRHead && targetUser.department !== 'HR') {
      return res.status(403).json({ message: 'HR Head/Vice Head can only manage HR department members.' });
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
    const isTest = currentUser?.is_test === true;

    let query = supabase
      .from('profiles')
      .select('id, name, department, role, warnings')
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

    // Standard Heads and Vice Heads see only their own department (HR exempt)
    if ((role === 'Head' || role === 'Vice Head') && dept !== 'HR') {
      query = query.eq('department', dept);
    }

    const { data: users, error } = await query;
    if (error) throw error;

    const insights = (users || [])
      .filter(u => u.warnings && Array.isArray(u.warnings) && u.warnings.length > 0)
      .map(u => ({
        id: u.id,
        name: u.name,
        department: u.department,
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
