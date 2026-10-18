// server/src/controllers/taskController.ts
// Fully rewritten to use Supabase instead of Mongoose.

import { Request, Response } from 'express';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { validate, createTaskSchema, submitTaskSchema, updateTaskSchema } from '../lib/validation';
import { randomUUID } from 'crypto';
import { parseHRInputToMinutes } from '../lib/timeUtils';

// Mission-specific rules; HR personnel/recruitment permissions are separate.
const isMissionCoordinator = (user: any) => user.role === 'Member' && user.department === 'HR' && user.title?.startsWith('HR Coordinator');
const isMissionViewOnly = (user: any) => ['General President', 'Vice President'].includes(user.role) || isMissionCoordinator(user);
const isMissionHead = (user: any) => ['Head', 'Vice Head'].includes(user.role);
const missionHeadDepartments = (user: any): string[] => [...new Set<string>([
  ...(user.department ? [user.department] : []),
  // The HR Head's Mission authority is explicitly limited to HR.
  ...(user.role === 'Head' && user.department === 'HR' ? [] : user.responsible_departments || []),
])];

/**
 * POST /api/tasks
 * Creates tasks for all matching members in the department.
 */
export const createTask = async (req: Request, res: Response) => {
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

    if (isMissionViewOnly(currentUser)) {
      return res.status(403).json({ message: 'Your Mission access is view-only.' });
    }

    if (!currentUser.department) {
      return res.status(400).json({ message: 'User must belong to a department to create tasks.' });
    }

    // Find members to assign to
    let membersQuery = supabase
      .from('profiles')
      .select('id')
      .in('role', ['Member', 'HR'])
      .eq('department', currentUser.department)
      .neq('id', currentUser.id);

    if (team) membersQuery = membersQuery.eq('team', team);
    if (targetPosition && targetPosition !== 'Both') membersQuery = membersQuery.eq('position', targetPosition);

    if (currentUser.is_test) {
      membersQuery = membersQuery.eq('is_test', true);
    } else {
      membersQuery = membersQuery.neq('is_test', true);
    }

    const { data: members, error: membersError } = await membersQuery;
    if (membersError) throw membersError;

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
      department: currentUser.department,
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
    console.error(error);
    res.status(500).json({ message: 'Server Error' });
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
    const userId = currentUser.id;
    const userRole = currentUser.role;
    const userDept = currentUser.department;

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
    const isHRTeamLeader = isHRMember && currentUser.position === 'Team Leader' && (currentUser.responsible_departments?.length > 0);
    const isHRCoordinator = isMissionCoordinator(currentUser);

    if (userRole === 'super_admin') {
      // Super Admin sees everything - no filter
    } else if (isHRCoordinator) {
      const coordDept = currentUser.title?.split(' - ')[1];
      const departments = coordDept ? [coordDept] : currentUser.responsible_departments || [];
      query = query.in('department', departments);
    } else if (isHRTeamLeader) {
      if (viewMode === 'responsible') {
        // MISSIONS tab: show tasks from responsible depts only
        query = query.in('department', currentUser.responsible_departments);
      } else {
        // Main tasks page: ONLY their personal assigned tasks
        query = query.eq('assigned_to', userId);
      }
    } else if (isHRMember && viewMode === 'responsible' && currentUser.title?.split(' - ')[1]) {
      // Preserve the pre-existing read path for non-coordinator HR Members.
      query = query.eq('department', currentUser.title.split(' - ')[1]);
    } else if (userRole === 'Member') {
      query = query.eq('assigned_to', userId);
    } else if (userRole === 'Head' || userRole === 'Vice Head') {
      query = query.in('department', missionHeadDepartments(currentUser));
    } else if (userRole === 'HR') {
      query = query.or(`assigned_to.eq.${userId},and(assigned_by.eq.${userId},department.eq.${userDept})`);
    } else if (['General President', 'Vice President'].includes(userRole)) {
      query = query.eq('department', 'PM');
    } else if (userRole === 'Operation Director') {
      query = query.in('department', ['PR', 'FR', 'Logistics', 'PM']);
    } else if (userRole === 'Creative Director') {
      query = query.in('department', ['Marketing', 'Multi-Media', 'Presentation', 'Organization']);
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
      department: t.department,
      team: t.team,
      targetPosition: t.target_position,
      deadline: t.deadline,
      scoreValue: t.score_value,
      taskHours: t.task_hours,
      resourcesLink: t.resources_link,
      submissionLink: t.submission_link,
      createdAt: t.created_at,
      taskGroupId: t.task_group_id,
      assignedTo: t.assigned_to,
      assignedBy: t.assigned_by
    }));

    res.json(mappedTasks);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server Error' });
  }
};

/**
 * PUT /api/tasks/:id
 * Update task status (submit / approve / reject).
 */
export const updateTask = async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    const { data: task, error: fetchError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError || !task) return res.status(404).json({ message: 'Task not found' });

    if (currentUser.is_test !== task.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    if (isMissionViewOnly(currentUser)) {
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

    const updateData: any = {};

    const newStatus = validationResult.data.status;
    const personalWithdrawal = newStatus === 'Pending' && task.status === 'Submitted' && task.assigned_to === currentUser.id;
    const administrativeStatus = newStatus !== undefined && newStatus !== 'Submitted' && !personalWithdrawal;
    if (administrativeStatus && (currentUser.role === 'Member' ||
      (isMissionHead(currentUser) && !missionHeadDepartments(currentUser).includes(task.department)))) {
      return res.status(403).json({ message: 'You are not authorized to review this task.' });
    }

    if ((validationResult.data.status === 'Submitted' || validationResult.data.submissionLink !== undefined) && task.assigned_to !== currentUser.id) {
      return res.status(403).json({ message: 'Only the task owner can change this submission.' });
    }

    if (req.body.status) {
      const newStatus = req.body.status;
      const oldStatus = task.status;

      // 🛑 Authorization for Unsubmit (Pending): only the assignee can unsubmit their own task
      if (newStatus === 'Pending' && oldStatus === 'Submitted') {
        if (task.assigned_to !== currentUser.id) {
          return res.status(403).json({ message: 'Only the task owner can unsubmit this task.' });
        }
        updateData.submission_link = []; // Clear links on unsubmit
      }

      updateData.status = newStatus;

      // 📈 Case A: Pending/Rejected -> Completed (Increment Stats — Idempotent)
      if (newStatus === 'Completed' && oldStatus !== 'Completed') {
        const { data: member, error: memberError } = await supabase.from('profiles').select('hours_approved, tasks_completed, points').eq('id', task.assigned_to).single();
        if (memberError) throw memberError;
        if (member) {
          const hoursToReward = parseHRInputToMinutes(task.task_hours);
          const pointsToReward = Math.round((hoursToReward / 60) * 10);
          
          const newHours = Math.max(0, Number(member.hours_approved || 0) + hoursToReward);
          const newPoints = Math.max(0, Number(member.points || 0) + pointsToReward);

          const { error: profileError } = await supabase.from('profiles').update({
            hours_approved: newHours, 
            tasks_completed: (member.tasks_completed || 0) + 1,
            points: newPoints,
          }).eq('id', task.assigned_to);
          if (profileError) throw profileError;

          // Idempotent log upsert: prevent duplicate logs on yo-yo transitions
          // (Pending → Completed → Rejected → Completed)
          if (hoursToReward > 0) {
            const { data: existingLog, error: logFetchError } = await supabase.from('hour_logs')
              .select('id')
              .eq('task_id', task.id)
              .eq('user_id', task.assigned_to)
              .maybeSingle();
            if (logFetchError) throw logFetchError;

            if (existingLog) {
              // Log survived from a previous completion — update it
              const { error: logError } = await supabase.from('hour_logs').update({
                amount: hoursToReward,
                status: 'Approved',
                approved_by: currentUser.id,
              }).eq('id', existingLog.id);
              if (logError) throw logError;
            } else {
              // No existing log — create a fresh one
              const { error: logError } = await supabase.from('hour_logs').insert({
                user_id: task.assigned_to,
                amount: hoursToReward,
                description: `${task.title} - Task completed`,
                status: 'Approved',
                approved_by: currentUser.id,
                date: new Date().toISOString(),
                is_test: task.is_test || false,
                task_id: task.id,
              });
              if (logError) throw logError;
            }
          }
        }
      } 
      // 📉 Case B: Completed -> Pending/Rejected (Decrement Stats)
      else if (newStatus !== 'Completed' && oldStatus === 'Completed') {
        const { data: member, error: memberError } = await supabase.from('profiles').select('hours_approved, tasks_completed, points').eq('id', task.assigned_to).single();
        if (memberError) throw memberError;
        if (member) {
          const hoursToDeduct = parseHRInputToMinutes(task.task_hours);
          const pointsToDeduct = Math.round((hoursToDeduct / 60) * 10);

          const newHours = Math.max(0, Number(member.hours_approved || 0) - hoursToDeduct);
          const newPoints = Math.max(0, Number(member.points || 0) - pointsToDeduct);

          const { error: profileError } = await supabase.from('profiles').update({
            hours_approved: newHours, 
            tasks_completed: Math.max(0, (member.tasks_completed || 0) - 1),
            points: newPoints,
          }).eq('id', task.assigned_to);
          if (profileError) throw profileError;

          // Remove the auto-generated log (use task_id for reliable lookup)
          const { error: logError } = await supabase.from('hour_logs').delete()
            .eq('task_id', task.id)
            .eq('user_id', task.assigned_to);
          if (logError) throw logError;
        }
      }
    }

    if (req.body.submissionLink) updateData.submission_link = req.body.submissionLink;

    const { data: updated, error: updateError } = await supabase
      .from('tasks')
      .update(updateData)
      .eq('id', req.params.id)
      .select()
      .single();

    if (updateError) throw updateError;
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: 'Server Error' });
  }
};

/**
 * PUT /api/tasks/:id/edit
 * 
 * Handles both bulk (applyToAll) and single-member task edits.
 * When taskHours change on a Completed task, retroactively syncs:
 *   1. The hour_log record (upsert) ← fires DB trigger for squad/dept aggregation
 *   2. The profile hours_approved/points (belt-and-suspenders with trigger)
 * 
 * Squad/Department aggregation is handled by the on_hour_log_change DB trigger.
 */
export const editTask = async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    // ─── 1. Fetch the target task ───
    const { data: task, error: fetchError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError || !task) {
      console.error('❌ editTask: Task not found', req.params.id, fetchError);
      return res.status(404).json({ message: 'Task not found' });
    }

    if (currentUser.is_test !== task.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    // ─── 2. Authorization ───
    const isSuperAdmin = currentUser.role === 'super_admin';
    const isTeamLeader = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length > 0;
    const isHead = isMissionHead(currentUser);
    const canEdit = (target: any) => !isMissionViewOnly(currentUser) && (isHead
      ? missionHeadDepartments(currentUser).includes(target.department)
      : target.assigned_by === currentUser.id || isSuperAdmin ||
        (isTeamLeader && currentUser.responsible_departments.includes(target.department)));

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
      console.error('❌ editTask: Failed to fetch siblings', siblingsError);
      throw siblingsError;
    }
    if (!siblings?.length) return res.status(404).json({ message: 'Task not found' });
    if (siblings.some(sibling => currentUser.is_test !== sibling.is_test || !canEdit(sibling))) {
      return res.status(403).json({ message: 'You are not authorized to edit every task in this group.' });
    }

    // ─── 5. Retroactive hour sync for Completed siblings ───
    const oldMinutes = parseHRInputToMinutes(task.task_hours);
    const newMinutes = taskHours !== undefined ? parseHRInputToMinutes(taskHours) : oldMinutes;
    const minuteDifference = newMinutes - oldMinutes;

    console.log(`📝 editTask [${task.id}]: applyToAll=${!isSingleEdit}, oldMin=${oldMinutes}, newMin=${newMinutes}, delta=${minuteDifference}, siblings=${siblings?.length || 0}`);

    if ((taskHours !== undefined || title !== undefined) && siblings && siblings.length > 0) {
      for (const sibling of siblings) {
        const oldSiblingMinutes = parseHRInputToMinutes(sibling.task_hours);
        const newMinutes = taskHours !== undefined ? parseHRInputToMinutes(taskHours) : oldSiblingMinutes;
        const minuteDifference = newMinutes - oldSiblingMinutes;
        if (sibling.status === 'Completed' && sibling.assigned_to && (minuteDifference !== 0 || title !== undefined)) {
          console.log(`  🔄 Syncing sibling [${sibling.id}] for user [${sibling.assigned_to}]`);

          // 5a. Belt-and-suspenders: manually update profile hours/points delta
          //     (The DB trigger on hour_logs will also recalculate, ensuring consistency)
          if (minuteDifference !== 0) {
            const { data: member, error: memberError } = await supabase
              .from('profiles')
              .select('hours_approved, points')
              .eq('id', sibling.assigned_to)
              .single();

            if (memberError) {
              console.error(`  ❌ Profile fetch failed for user [${sibling.assigned_to}]:`, memberError.message);
              throw memberError;
            } else if (member) {
              const newHours = Math.max(0, Number(member.hours_approved || 0) + minuteDifference);
              const pointsDelta = Math.round((minuteDifference / 60) * 10);
              const newPoints = Math.max(0, Number(member.points || 0) + pointsDelta);

              const { error: profileUpdateError } = await supabase
                .from('profiles')
                .update({ hours_approved: newHours, points: newPoints })
                .eq('id', sibling.assigned_to);

              if (profileUpdateError) {
                console.error(`  ❌ Profile update failed for user [${sibling.assigned_to}]:`, profileUpdateError.message);
                throw profileUpdateError;
              } else {
                console.log(`  ✅ Profile updated: hours ${member.hours_approved} → ${newHours}, points ${member.points} → ${newPoints}`);
              }
            }
          }

          // 5b. Upsert the hour_log (this fires the DB trigger for squad/dept sync)
          const { data: existingLog, error: logFetchError } = await supabase
            .from('hour_logs')
            .select('*')
            .eq('task_id', sibling.id)
            .eq('user_id', sibling.assigned_to)
            .maybeSingle();

          if (logFetchError) {
            console.error(`  ❌ Hour log fetch failed for task [${sibling.id}]:`, logFetchError.message);
            throw logFetchError;
          }

          if (existingLog) {
            // Log exists → update amount and (optionally) description
            const logUpdate: any = { amount: Math.max(0, newMinutes) };
            if (title !== undefined) {
              logUpdate.description = `${title} - Task completed`;
            }

            const { error: logUpdateError } = await supabase
              .from('hour_logs')
              .update(logUpdate)
              .eq('id', existingLog.id);

            if (logUpdateError) {
              console.error(`  ❌ Hour log UPDATE failed [${existingLog.id}]:`, logUpdateError.message);
              // This is critical — surface it in the response
              return res.status(500).json({
                message: 'Failed to update hour log. Profile may be out of sync.',
                error: logUpdateError.message,
              });
            }
            console.log(`  ✅ Hour log updated [${existingLog.id}]: amount → ${logUpdate.amount}`);

          } else if (newMinutes > 0) {
            // Log missing (manually deleted) → re-create with correct task_id
            const { error: logInsertError } = await supabase
              .from('hour_logs')
              .insert({
                user_id: sibling.assigned_to,
                amount: newMinutes,
                description: `${title !== undefined ? title : sibling.title} - Task completed`,
                status: 'Approved',
                approved_by: sibling.assigned_by,
                date: new Date().toISOString(),
                is_test: sibling.is_test || false,
                task_id: sibling.id,
              });

            if (logInsertError) {
              console.error(`  ❌ Hour log INSERT failed for task [${sibling.id}]:`, logInsertError.message);
              return res.status(500).json({
                message: 'Failed to create hour log. Profile may be out of sync.',
                error: logInsertError.message,
              });
            }
            console.log(`  ✅ Hour log re-created for task [${sibling.id}], amount=${newMinutes}`);

          } else {
            console.log(`  ⏭️ Skipping hour log (newMinutes=0, no existing log)`);
          }
        }
      }
    }

    // ─── 6. Update the task record(s) ───
    const updateQuery = supabase.from('tasks').update(updateData)
      .in('id', siblings.map(sibling => sibling.id))
      .eq('is_test', currentUser.is_test);

    const { error: updateError } = await updateQuery;
    if (updateError) {
      console.error('❌ editTask: Task update failed:', updateError.message);
      throw updateError;
    }

    // ─── 7. Return the updated task ───
    const { data: updated, error: selectError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', task.id)
      .single();

    if (selectError) {
      console.error('❌ editTask: Failed to re-fetch updated task:', selectError.message);
      throw selectError;
    }

    console.log(`✅ editTask complete [${task.id}]: task_hours=${updated.task_hours}`);
    res.json(updated);
  } catch (error: any) {
    console.error('❌ editTask unhandled error:', error?.message || error);
    res.status(500).json({ message: 'Server Error', error: error?.message });
  }
};


/**
 * DELETE /api/tasks/:id
 */
export const deleteTask = async (req: Request, res: Response) => {
  try {
    const supabase = getSupabaseAdmin();
    const currentUser = (req as any).user;

    const { data: task, error: fetchError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (fetchError || !task) return res.status(404).json({ message: 'Task not found' });

    if (currentUser.is_test !== task.is_test) {
      return res.status(403).json({ message: 'Security Breach: Isolation mismatch.' });
    }

    // Preserve creator/HR Team Leader management, excluding view-only profiles.
    const isTeamLeader = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length > 0;
    const isHead = isMissionHead(currentUser);
    const canDelete = (target: any) => !isMissionViewOnly(currentUser) && (isHead
      ? missionHeadDepartments(currentUser).includes(target.department)
      : target.assigned_by === currentUser.id ||
        (isTeamLeader && currentUser.responsible_departments.includes(target.department)));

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

    // Deduct hours and mission count for any completed tasks
    if (siblings && siblings.length > 0) {
      for (const sibling of siblings) {
        if (sibling.status === 'Completed' && sibling.assigned_to) {
          const { data: member, error: memberError } = await supabase.from('profiles').select('hours_approved, tasks_completed').eq('id', sibling.assigned_to).single();
          if (memberError) throw memberError;
          if (member) {
            const taskHoursMinutes = parseHRInputToMinutes(sibling.task_hours);
            
            const newHours = Math.max(0, Number(member.hours_approved || 0) - taskHoursMinutes);

            const { error: profileError } = await supabase.from('profiles').update({
              hours_approved: newHours,
              tasks_completed: Math.max(0, Number(member.tasks_completed || 0) - 1)
            }).eq('id', sibling.assigned_to);
            if (profileError) throw profileError;

            // Delete the hour log by task_id (reliable, no description matching)
            const { error: logError } = await supabase.from('hour_logs').delete()
              .eq('task_id', sibling.id)
              .eq('user_id', sibling.assigned_to);
            if (logError) throw logError;
          }
        }
      }
    }

    // Delete the task(s)
    const deleteQuery = supabase.from('tasks').delete()
      .in('id', siblings.map(sibling => sibling.id))
      .eq('is_test', currentUser.is_test);
    const { error } = await deleteQuery;
    
    if (error) throw error;

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server Error' });
  }
};
