// server/src/controllers/taskController.ts
// Fully rewritten to use Supabase instead of Mongoose.

import { Request, Response } from 'express';
import { internalError, reportError } from '../lib/errorDiagnostics';
import { rejectObserverMutation } from '../lib/observerAuthorization';
import { canonicalDepartment, departmentReadScope } from '../lib/departments';
import {
  effectiveTeamLeaderDepartments,
  isEffectiveHRCoordinatorActor,
  isEffectiveHRTeamLeaderActor,
  isRestrictedLegacyHRActor,
  isRetiredDirectorActor,
  resolveCoordinatorDepartment,
} from '../lib/hrRecruitmentPolicy';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { validate, createTaskSchema, updateTaskSchema } from '../lib/validation';
import { randomUUID } from 'crypto';
import { parseHRInputToMinutes } from '../lib/timeUtils';

// Mission-specific rules; HR personnel/recruitment permissions are separate.
// Revision 03 (ENACTUS-PORTAL-FIX-2026-12-01-01):
// - Executive observers (GP/VP) remain strictly view-only on all Missions.
// - HR Team Leaders and HR Coordinators participate as Members on their own legitimately assigned HR missions
//   (submit & recall), while remaining strictly observation-only on supervised non-HR Department Missions.
const isMissionCoordinator = (user: any) => isEffectiveHRCoordinatorActor(user);
const isMissionTeamLeader = (user: any) => isEffectiveHRTeamLeaderActor(user);
const isMissionExecutiveViewOnly = (user: any) => ['General President', 'Vice President'].includes(user.role);
const isHRMissionSupervisor = (user: any) => isMissionCoordinator(user) || isMissionTeamLeader(user);
const isMissionHead = (user: any) => ['Head', 'Vice Head'].includes(user.role);
const isHRLeadership = (user: any) => (user.role === 'Head' || user.role === 'Vice Head') && user.department === 'HR';
const missionHeadDepartments = (user: any): string[] => [...new Set<string>([
  ...(user.department ? [user.department] : []),
  // HR Head and HR Vice Head Mission authority is explicitly limited to HR.
  ...(isHRLeadership(user) ? [] : user.responsible_departments || []),
].map(canonicalDepartment))];
const missionReviewDepartments = (user: any): string[] => user.department === 'HR'
  ? ['HR'] : missionHeadDepartments(user);

/**
 * POST /api/tasks
 * Creates tasks for all matching members in the department.
 */
export const createTask = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const validationResult = validate(createTaskSchema, req.body);
    if (!validationResult.success) {
      return res.status(400).json({
        message: 'Invalid task data',
        errors: validationResult.errors.issues.map((err: any) => ({
          field: err.path.join('.'),
          message: err.message
        }))
      });
    }

    const { title, description, resourcesLink, deadline, taskHours, team, targetPosition } = validationResult.data;
    const currentUser = (req as any).user;
    const supabase = getSupabaseAdmin();

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    if (isMissionExecutiveViewOnly(currentUser) || isMissionCoordinator(currentUser)) {
      return res.status(403).json({ message: 'Your Mission access is view-only.' });
    }

    if (isMissionTeamLeader(currentUser)) {
      return res.status(403).json({ message: 'Team Leaders are not authorized to create Missions.' });
    }

    if (isRestrictedLegacyHRActor(currentUser)) {
      return res.status(403).json({ message: 'Restricted legacy HR accounts are not authorized to create Missions.' });
    }

    if (isHRLeadership(currentUser) &&
      req.body.department !== undefined && req.body.department !== 'HR') {
      return res.status(403).json({ message: 'HR Head/Vice Head can create Missions only within HR.' });
    }

    if (!currentUser.department) {
      return res.status(400).json({ message: 'User must belong to a department to create tasks.' });
    }

    // Find eligible members to assign to while preserving legacy HR Coordinator identity compatibility
    // and handling nullable profiles.position cleanly without changing the API contract.
    const callerDeptCanonical = canonicalDepartment(currentUser.department);
    const callerDeptScope = departmentReadScope([currentUser.department]);

    let membersQuery = supabase
      .from('profiles')
      .select('id, role, department, email, title, position, responsible_departments, team')
      .in('role', ['Member', 'HR'])
      .neq('id', currentUser.id);

    if (callerDeptCanonical !== 'HR') {
      membersQuery = membersQuery.in('department', callerDeptScope);
    }
    if (team) membersQuery = membersQuery.eq('team', team);

    if (currentUser.is_test) {
      membersQuery = membersQuery.eq('is_test', true);
    } else {
      membersQuery = membersQuery.neq('is_test', true);
    }

    const { data: rawMembers, error: membersError } = await membersQuery;
    if (membersError) throw membersError;

    const seenRecipientIds = new Set<string>();
    const members = (rawMembers || []).filter((candidate: any) => {
      if (!candidate?.id || candidate.id === currentUser.id || seenRecipientIds.has(candidate.id)) {
        return false;
      }

      if (callerDeptCanonical === 'HR') {
        const inHRDept = Boolean(candidate.department) && callerDeptScope.includes(candidate.department);
        const isLegacyHRCoord = candidate.role === 'HR' && isEffectiveHRCoordinatorActor(candidate);
        if (!inHRDept && !isLegacyHRCoord) return false;
      } else {
        // Non-HR department missions must never be assigned to HR Coordinators or HR Team Leaders
        // whose legacy profile row carries a non-HR department.
        if (isEffectiveHRCoordinatorActor(candidate) || isEffectiveHRTeamLeaderActor(candidate)) {
          return false;
        }
      }

      if (targetPosition && targetPosition !== 'Both') {
        const effectivePosition = candidate.position || 'Member';
        if (effectivePosition !== targetPosition) return false;
      }

      seenRecipientIds.add(candidate.id);
      return true;
    });

    if (!members || members.length === 0) {
      const teamMsg = team ? ` in team "${team}"` : '';
      return res.status(400).json({ message: `No members found in your department${teamMsg} to assign tasks to.` });
    }

    const taskGroupId = randomUUID();

    const tasksToCreate = members.map((member: any) => ({
      title: title || `${currentUser.department} Task - ${new Date().toLocaleDateString()}`,
      description,
      resources_link: resourcesLink || [],
      deadline: deadline || null,
      assigned_to: member.id,
      assigned_by: currentUser.id,
      department: canonicalDepartment(currentUser.department),
      team: team || null,
      target_position: targetPosition || 'Both',
      task_hours: taskHours || 0,
      task_group_id: taskGroupId,
      is_test: currentUser.is_test || false,
    }));

    const { data: tasks, error: insertError } = await supabase
      .from('tasks')
      .insert(tasksToCreate)
      .select();

    if (insertError) throw insertError;

    res.status(201).json(tasks);
  } catch (error) {
    internalError(res, 'createTask', error, 'Server Error');
  }
};

/**
 * GET /api/tasks
 * Returns tasks based on user role.
 */
export const getTasks = async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;
    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }
    const userId = currentUser.id;
    const userRole = currentUser.role;

    // Build base query with joins for populated fields
    let query = supabase
      .from('tasks')
      .select(`
        id, title, description, status, department, team, target_position, deadline,
        score_value, task_hours, resources_link, submission_link, created_at, task_group_id,
        assigned_to ( id, name, email ),
        assigned_by ( id, name )
      `)
      .order('created_at', { ascending: false });

    // Role-based filtering
    const viewMode = req.query.view;

    const isHRMember = currentUser.department === 'HR' && currentUser.role === 'Member';
    const isEffectiveTL = isEffectiveHRTeamLeaderActor(currentUser);
    const tlTaskDepartments = isEffectiveTL
      ? effectiveTeamLeaderDepartments(currentUser.responsible_departments)
      : [];
    // Preserve documented Mission-read title precedence (ROLE_PERMISSION_MATRIX.md):
    // confirmed Coordinators evaluate before canonical TL fallback (while R6 legacy TL is excluded by isLegacyHRCoordinatorActor).
    const isHRCoordinator = isMissionCoordinator(currentUser);

    if (userRole === 'super_admin' || isHRLeadership(currentUser)) {
      // Super Admin and HR Head/Vice Head observe all department Missions (assignee email minimized outside HR)
    } else if (isHRCoordinator) {
      if (viewMode === 'responsible') {
        // Supervised Department Missions: title precedence -> email token -> valid non-HR responsibility fallback.
        const coordDept = resolveCoordinatorDepartment(currentUser);
        const departments = coordDept ? [coordDept] : effectiveTeamLeaderDepartments(currentUser.responsible_departments);
        query = departments.length > 0
          ? query.in('department', departmentReadScope(departments))
          : query.eq('id', '00000000-0000-0000-0000-000000000000');
      } else {
        // Personal Missions (default): strictly legitimate HR missions personally assigned to this Coordinator,
        // independent of supervised department scope and excluding invalid non-HR departmental assignments.
        query = query.eq('assigned_to', userId).in('department', departmentReadScope(['HR']));
      }
    } else if (isEffectiveTL) {
      if (viewMode === 'responsible') {
        // Supervised Department Missions: valid non-HR responsible depts only; empty scope fails closed.
        query = tlTaskDepartments.length > 0
          ? query.in('department', departmentReadScope(tlTaskDepartments))
          : query.eq('id', '00000000-0000-0000-0000-000000000000');
      } else {
        // Personal Missions (default): strictly legitimate HR missions personally assigned to this Team Leader,
        // independent of supervisory department assignments and excluding invalid non-HR departmental assignments.
        query = query.eq('assigned_to', userId).in('department', departmentReadScope(['HR']));
      }
    } else if (isHRMember && viewMode === 'responsible' && currentUser.title?.split(' - ')[1]) {
      // Preserve the pre-existing read path for non-coordinator HR Members.
      query = query.in('department', departmentReadScope([currentUser.title.split(' - ')[1]]));
    } else if (userRole === 'Member') {
      query = query.eq('assigned_to', userId);
    } else if (userRole === 'Head' || userRole === 'Vice Head') {
      query = query.in('department', departmentReadScope(missionHeadDepartments(currentUser)));
    } else if (isRestrictedLegacyHRActor(currentUser)) {
      // R7: RESTRICTED_LEGACY_HR — read only personally assigned missions (never department-wide or created-by-self foreign tasks)
      query = query.eq('assigned_to', userId);
    } else if (['General President', 'Vice President'].includes(userRole)) {
      query = query.eq('department', 'PM');
    }

    // Isolation
    if (currentUser.is_test) {
      query = query.eq('is_test', true);
    } else {
      query = query.neq('is_test', true);
    }

    const { data: tasks, error } = await query;
    if (error) throw error;

    // Deduplication (same logic as before — keep highest-priority status per user+mission)
    const statusPriority: Record<string, number> = { 'Completed': 4, 'Rejected': 3, 'Submitted': 2, 'Pending': 1 };
    const uniqueMap = new Map<string, any>();

    (tasks || []).forEach((t: any) => {
      const assigneeId = t.assigned_to?.id || t.assigned_to || 'unassigned';
      const key = `${assigneeId}|${t.task_group_id || 'ungrouped'}|${t.title?.trim()}|${t.description?.trim()}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, t);
      } else {
        const existing = uniqueMap.get(key);
        if ((statusPriority[t.status] || 0) > (statusPriority[existing.status] || 0)) {
          uniqueMap.set(key, t);
        }
      }
    });

    const mappedTasks = Array.from(uniqueMap.values()).map((t: any) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      department: canonicalDepartment(t.department),
      team: t.team,
      targetPosition: t.target_position,
      deadline: t.deadline,
      scoreValue: t.score_value,
      taskHours: t.task_hours,
      resourcesLink: t.resources_link,
      submissionLink: t.submission_link,
      createdAt: t.created_at,
      taskGroupId: t.task_group_id,
      assignedTo: isHRLeadership(currentUser) && t.department !== 'HR' && t.assigned_to
        ? { id: t.assigned_to.id, name: t.assigned_to.name } : t.assigned_to,
      assignedBy: t.assigned_by
    }));

    res.json(mappedTasks);
  } catch (error) {
    internalError(res, 'getTasks', error, 'Server Error');
  }
};

/**
 * PUT /api/tasks/:id
 * Update task status (submit / approve / reject).
 */
export const updateTask = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    const { data: task, error: fetchError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError || !task) return res.status(404).json({ message: 'Task not found' });

    if (currentUser.is_test !== task.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    if (isMissionExecutiveViewOnly(currentUser)) {
      return res.status(403).json({ message: 'Your Mission access is view-only.' });
    }

    const validationResult = validate(updateTaskSchema, req.body);
    if (!validationResult.success) {
      return res.status(400).json({
        message: 'Invalid update data',
        errors: validationResult.errors.issues.map((err: any) => ({
          field: err.path.join('.'), message: err.message
        }))
      });
    }

    const newStatus = validationResult.data.status;

    // Personal Assignment Security Boundary (Revision 03):
    // HR Team Leaders and HR Coordinators may only submit or recall their own legitimately assigned HR missions.
    // Non-HR missions, cross-user missions, administrative statuses, and invalid status transitions are denied.
    if (isHRMissionSupervisor(currentUser)) {
      const currentStatus = task.status || 'Pending';
      const isOwnLegitimateHRMission =
        task.assigned_to === currentUser.id && canonicalDepartment(task.department) === 'HR';
      const isPersonalSubmission =
        (newStatus === 'Submitted' && ['Pending', 'Rejected', 'Submitted'].includes(currentStatus)) ||
        (newStatus === undefined &&
          validationResult.data.submissionLink !== undefined &&
          ['Pending', 'Rejected', 'Submitted'].includes(currentStatus));
      const isPersonalRecall =
        newStatus === 'Pending' &&
        currentStatus === 'Submitted' &&
        validationResult.data.submissionLink === undefined;

      if (!isOwnLegitimateHRMission || (!isPersonalSubmission && !isPersonalRecall)) {
        return res.status(403).json({
          message: 'HR Team Leaders and Coordinators can only submit or recall their own assigned HR missions.',
        });
      }
    }

    // Review is independent from creation, observation and legacy Reopen.
    if (['Completed', 'Rejected'].includes(newStatus || '') && currentUser.role !== 'super_admin' &&
      (!isMissionHead(currentUser) || !missionReviewDepartments(currentUser).includes(canonicalDepartment(task.department)))) {
      return res.status(403).json({ message: 'You are not authorized to review this task.' });
    }
    const personalWithdrawal = newStatus === 'Pending' && task.status === 'Submitted' && task.assigned_to === currentUser.id;
    const administrativeStatus = newStatus !== undefined && newStatus !== 'Submitted' && !personalWithdrawal;
    if (administrativeStatus && (currentUser.role === 'Member' ||
      isHRMissionSupervisor(currentUser) ||
      isRestrictedLegacyHRActor(currentUser) ||
      (isMissionHead(currentUser) && !missionHeadDepartments(currentUser).includes(canonicalDepartment(task.department))))) {
      return res.status(403).json({ message: 'You are not authorized to review this task.' });
    }

    if ((validationResult.data.status === 'Submitted' || validationResult.data.submissionLink !== undefined) && task.assigned_to !== currentUser.id) {
      return res.status(403).json({ message: 'Only the task owner can change this submission.' });
    }

    if (newStatus === 'Pending' && task.status === 'Submitted' && task.assigned_to !== currentUser.id) {
      return res.status(403).json({ message: 'Only the task owner can unsubmit this task.' });
    }

    // One database transaction includes rewards, logs, aggregate triggers and task state.
    // Fail closed if the RPC is absent; never fall back to the old multi-request writes.
    const { data: updated, error: updateError } = await supabase.rpc('apply_task_status_atomic', {
      p_task_id: task.id,
      p_expected_task: task,
      p_actor_id: currentUser.id,
      p_status: newStatus ?? null,
      p_set_submission_links: validationResult.data.submissionLink !== undefined,
      p_submission_links: validationResult.data.submissionLink ?? null,
    });
    if (updateError) throw updateError;
    res.json(updated);
  } catch (error) {
    internalError(res, 'updateTask', error);
  }
};

/**
 * PUT /api/tasks/:id/edit
 * 
 * Handles both bulk (applyToAll) and single-member task edits.
 * A single database transaction synchronizes checked siblings, existing rewards,
 * hour logs and the trigger-calculated profile/squad/department aggregates.
 * 
 * Squad/Department aggregation is handled by the on_hour_log_change DB trigger.
 */
export const editTask = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    // ─── 1. Fetch the target task ───
    const { data: task, error: fetchError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError || !task) {
      reportError('mission.lookup', fetchError);
      return res.status(404).json({ message: 'Task not found' });
    }

    if (currentUser.is_test !== task.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    // ─── 2. Authorization ───
    // HR Team Leaders and HR Coordinators have observation-only access to supervised Department Missions
    // and cannot edit any Mission or modify Mission rewards.
    const isSuperAdmin = currentUser.role === 'super_admin';
    const isHead = isMissionHead(currentUser);
    const canEdit = (target: any) =>
      !isMissionExecutiveViewOnly(currentUser) &&
      !isHRMissionSupervisor(currentUser) &&
      !isRestrictedLegacyHRActor(currentUser) &&
      (isHead
        ? missionHeadDepartments(currentUser).includes(canonicalDepartment(target.department))
        : (target.assigned_by === currentUser.id || isSuperAdmin));

    if (!canEdit(task)) {
      return res.status(403).json({ message: 'You are not authorized to edit this task.' });
    }

    // ─── 3. Validate & build update payload ───
    const { title, description, resourcesLink, deadline, taskHours, team, applyToAll = true } = req.body;

    if (taskHours !== undefined) {
      const numericHours = Number(taskHours);
      if (isNaN(numericHours) || numericHours < 0 || numericHours > 100) {
        return res.status(400).json({ message: 'Task hours must be between 0 and 100.' });
      }
    }

    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (resourcesLink !== undefined) updateData.resources_link = resourcesLink;
    if (deadline !== undefined) updateData.deadline = deadline;
    if (taskHours !== undefined) updateData.task_hours = Number(taskHours);
    if (team !== undefined) updateData.team = team;

    // ─── 4. Determine scope: all siblings or single task ───
    const isSingleEdit = applyToAll === false || !task.task_group_id;

    let siblingsQuery = supabase.from('tasks').select('*');
    if (!isSingleEdit) {
      siblingsQuery = siblingsQuery.eq('task_group_id', task.task_group_id);
    } else {
      siblingsQuery = siblingsQuery.eq('id', task.id);
    }

    const { data: siblings, error: siblingsError } = await siblingsQuery;
    if (siblingsError) {
      reportError('mission.siblings', siblingsError);
      throw siblingsError;
    }
    if (!siblings?.length) return res.status(404).json({ message: 'Task not found' });
    if (siblings.some(sibling => currentUser.is_test !== sibling.is_test || !canEdit(sibling))) {
      return res.status(403).json({ message: 'You are not authorized to edit every task in this group.' });
    }

    // All checked siblings, rewards, logs and aggregate triggers commit together.
    const { data: updated, error: updateError } = await supabase.rpc('apply_task_edit_atomic', {
      p_task_id: task.id,
      p_expected_tasks: siblings,
      p_group: !isSingleEdit,
      p_changes: updateData,
      p_new_minutes: taskHours !== undefined ? parseHRInputToMinutes(taskHours) : null,
    });
    if (updateError) throw updateError;
    res.json(updated);
  } catch (error: any) {
    internalError(res, 'editTask', error, 'Server Error');
  }
};


/**
 * DELETE /api/tasks/:id
 */
export const deleteTask = async (req: Request, res: Response) => {
  if (rejectObserverMutation(req, res)) return;
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    if (isRetiredDirectorActor(currentUser)) {
      return res.status(403).json({ message: 'Director role functionality has been retired.' });
    }

    const { data: task, error: fetchError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError || !task) return res.status(404).json({ message: 'Task not found' });

    if (currentUser.is_test !== task.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    // Preserve Head/Vice Head and authorized creator management; exclude executive observers,
    // HR Team Leaders & HR Coordinators (observation-only on Department Missions), and restricted legacy HR.
    const isHead = isMissionHead(currentUser);
    const canDelete = (target: any) =>
      !isMissionExecutiveViewOnly(currentUser) &&
      !isHRMissionSupervisor(currentUser) &&
      !isRestrictedLegacyHRActor(currentUser) &&
      (isHead
        ? missionHeadDepartments(currentUser).includes(canonicalDepartment(target.department))
        : target.assigned_by === currentUser.id);

    if (!canDelete(task)) {
      return res.status(403).json({ message: 'You are not authorized to delete this task.' });
    }

    // Fetch all siblings
    let siblingsQuery = supabase.from('tasks').select('*');
    if (task.task_group_id) {
       siblingsQuery = siblingsQuery.eq('task_group_id', task.task_group_id);
    } else {
       siblingsQuery = siblingsQuery.eq('id', task.id);
    }
    const { data: siblings, error: siblingsError } = await siblingsQuery;
    if (siblingsError) throw siblingsError;
    if (!siblings?.length) return res.status(404).json({ message: 'Task not found' });
    if (siblings.some(sibling => currentUser.is_test !== sibling.is_test || !canDelete(sibling))) {
      return res.status(403).json({ message: 'You are not authorized to delete every task in this group.' });
    }

    const { error } = await supabase.rpc('apply_task_delete_atomic', {
      p_task_id: task.id,
      p_expected_tasks: siblings,
      p_group: !!task.task_group_id,
    });
    if (error) throw error;

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    internalError(res, 'deleteTask', error, 'Server Error');
  }
};
