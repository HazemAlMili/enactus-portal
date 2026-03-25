// server/src/controllers/taskController.ts
// Fully rewritten to use Supabase instead of Mongoose.

import { Request, Response } from 'express';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { validate, createTaskSchema, submitTaskSchema, updateTaskSchema } from '../lib/validation';
import { randomUUID } from 'crypto';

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
      assigned_to: member.id,
      assigned_by: currentUser.id,
      department: currentUser.department,
      team: team || null,
      target_position: targetPosition || 'Both',
      score_value: 50,
      resources_link: resourcesLink || [],
      deadline: deadline || null,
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
    const isHRCoordinator = isHRMember && !isHRTeamLeader; // All other HR Members (Coordinators, regular HR members)

    if (userRole === 'super_admin') {
      // Super Admin sees everything - no filter
    } else if (isHRTeamLeader) {
      if (viewMode === 'responsible') {
        // MISSIONS tab: show tasks from responsible depts only
        query = query.in('department', currentUser.responsible_departments);
      } else {
        // Main tasks page: ONLY their personal assigned tasks
        query = query.eq('assigned_to', userId);
      }
    } else if (isHRCoordinator) {
      if (viewMode === 'responsible') {
        // MISSIONS tab: show their responsible dept tasks (extracted from title if set)
        const coordDept = currentUser.title?.split(' - ')[1];
        if (coordDept) query = query.eq('department', coordDept);
        else query = query.eq('assigned_to', userId); // fallback: no dept set in title
      } else {
        // Main tasks page: ONLY their personal assigned tasks
        query = query.eq('assigned_to', userId);
      }
    } else if (userRole === 'Member') {
      query = query.eq('assigned_to', userId);
    } else if (userRole === 'Head' || userRole === 'Vice Head') {
      query = query.eq('department', userDept);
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
      const key = `${assigneeId}|${t.title?.trim()}|${t.description?.trim()}`;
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

      // 📈 Case A: Pending/Rejected -> Completed (Increment Stats)
      if (newStatus === 'Completed' && oldStatus !== 'Completed') {
        const { data: member } = await supabase.from('profiles').select('hours_approved, points, tasks_completed').eq('id', task.assigned_to).single();
        if (member) {
          const hoursToReward = Number(task.task_hours) || 0;
          const scoreValue = Number(task.score_value) || 0;
          
          const newHours = Math.max(0, Number(member.hours_approved || 0) + hoursToReward);
          const newPoints = Math.max(0, Number(member.points || 0) + (hoursToReward * 10) + scoreValue);

          await supabase.from('profiles').update({ 
            hours_approved: newHours, 
            points: newPoints, 
            tasks_completed: (member.tasks_completed || 0) + 1 
          }).eq('id', task.assigned_to);

          if (hoursToReward > 0) {
            await supabase.from('hour_logs').insert({
              user_id: task.assigned_to,
              amount: hoursToReward,
              description: `${task.title} - Task completed`,
              status: 'Approved',
              approved_by: currentUser.id,
              date: new Date().toISOString(),
              is_test: task.is_test || false,
            });
          }
        }
      } 
      // 📉 Case B: Completed -> Pending/Rejected (Decrement Stats)
      else if (newStatus !== 'Completed' && oldStatus === 'Completed') {
        const { data: member } = await supabase.from('profiles').select('hours_approved, points, tasks_completed').eq('id', task.assigned_to).single();
        if (member) {
          const hoursToDeduct = Number(task.task_hours) || 0;
          const scoreValue = Number(task.score_value) || 0;

          const newHours = Math.max(0, Number(member.hours_approved || 0) - hoursToDeduct);
          const newPoints = Math.max(0, Number(member.points || 0) - (hoursToDeduct * 10) - scoreValue);

          await supabase.from('profiles').update({ 
            hours_approved: newHours, 
            points: newPoints, 
            tasks_completed: Math.max(0, (member.tasks_completed || 0) - 1) 
          }).eq('id', task.assigned_to);

          // Remove the auto-generated log
          await supabase.from('hour_logs').delete()
            .eq('user_id', task.assigned_to)
            .eq('description', `${task.title} - Task completed`)
            .eq('is_test', task.is_test || false);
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
 */
export const editTask = async (req: Request, res: Response) => {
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

    // Authorization: creator OR HR Coordinator/Team Leader with dept authority
    const isCreator = task.assigned_by === currentUser.id;
    const isHRCoordinator = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.title?.startsWith('HR Coordinator');
    const isTeamLeader = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length > 0;
    const isHead = currentUser.role === 'Head' || currentUser.role === 'Vice Head';

    let hasAuthority = isCreator || isHead;

    if (isHRCoordinator) {
      const coordDept = currentUser.title.split(' - ')[1];
      if (coordDept && task.department === coordDept) hasAuthority = true;
    }
    if (isTeamLeader && currentUser.responsible_departments?.includes(task.department)) {
      hasAuthority = true;
    }

    if (!hasAuthority) {
      return res.status(403).json({ message: 'You are not authorized to edit this task.' });
    }

    const { title, description, resourcesLink, deadline, taskHours, scoreValue, team, applyToAll = true } = req.body;
    const updateData: any = {};
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (resourcesLink !== undefined) updateData.resources_link = resourcesLink;
    if (deadline !== undefined) updateData.deadline = deadline;
    if (taskHours !== undefined) updateData.task_hours = Number(taskHours);
    if (scoreValue !== undefined) updateData.score_value = Number(scoreValue);
    if (team !== undefined) updateData.team = team;

    // Fetch all siblings if grouped and applyToAll is true
    let siblingsQuery = supabase.from('tasks').select('*');
    if (applyToAll !== false && task.task_group_id) {
       siblingsQuery = siblingsQuery.eq('task_group_id', task.task_group_id);
    } else {
       siblingsQuery = siblingsQuery.eq('id', task.id);
    }
    const { data: siblings } = await siblingsQuery;

    // Apply differences to already Completed tasks
    const newTaskHours = taskHours !== undefined ? Number(taskHours) : Number(task.task_hours || 0);
    const newScoreValue = scoreValue !== undefined ? Number(scoreValue) : Number(task.score_value || 0);
    
    const hourDiff = newTaskHours - Number(task.task_hours || 0);
    const scoreDiff = newScoreValue - Number(task.score_value || 0);

    if ((hourDiff !== 0 || scoreDiff !== 0 || title !== undefined) && siblings && siblings.length > 0) {
      for (const sibling of siblings) {
        if (sibling.status === 'Completed' && sibling.assigned_to) {
          const { data: member } = await supabase.from('profiles').select('hours_approved, points').eq('id', sibling.assigned_to).single();
          if (member) {
            const newHours = Math.max(0, Number(member.hours_approved || 0) + hourDiff);
            const newPoints = Math.max(0, Number(member.points || 0) + (hourDiff * 10) + scoreDiff);

            await supabase.from('profiles').update({
              hours_approved: newHours,
              points: newPoints
            }).eq('id', sibling.assigned_to);

            // Update hour logs if possible (match by OLD title)
            const { data: log } = await supabase.from('hour_logs')
              .select('*')
              .eq('user_id', sibling.assigned_to)
              .eq('description', `${sibling.title} - Task completed`)
              .eq('is_test', sibling.is_test || false)
              .single();

            if (log) {
              const logUpdate: any = {
                amount: Math.max(0, Number(log.amount) + hourDiff)
              };
              // If title changed, update description to match new title
              if (title !== undefined) {
                logUpdate.description = `${title} - Task completed`;
              }
              await supabase.from('hour_logs').update(logUpdate).eq('id', log.id);
            }
          }
        }
      }
    }

    // Update the task(s)
    let updateQuery = supabase.from('tasks').update(updateData);
    if (applyToAll !== false && task.task_group_id) {
       updateQuery = updateQuery.eq('task_group_id', task.task_group_id);
    } else {
       updateQuery = updateQuery.eq('id', task.id);
    }
    
    const { error: updateError } = await updateQuery;
    if (updateError) throw updateError;

    // Fetch the updated task to return it
    const { data: updated, error: selectError } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', task.id)
      .single();

    if (selectError) throw selectError;
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server Error' });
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

    // Authorization: creator OR HR Coordinator/Team Leader with dept authority
    const isCreator = task.assigned_by === currentUser.id;
    const isHRCoordinator = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.title?.startsWith('HR Coordinator');
    const isTeamLeader = currentUser.role === 'Member' && currentUser.department === 'HR' && currentUser.position === 'Team Leader' && currentUser.responsible_departments?.length > 0;
    const isHead = currentUser.role === 'Head' || currentUser.role === 'Vice Head';

    let hasAuthority = isCreator || isHead;

    if (isHRCoordinator) {
      const coordDept = currentUser.title.split(' - ')[1];
      if (coordDept && task.department === coordDept) hasAuthority = true;
    }
    if (isTeamLeader && currentUser.responsible_departments?.includes(task.department)) {
      hasAuthority = true;
    }

    if (!hasAuthority) {
      return res.status(403).json({ message: 'You are not authorized to delete this task.' });
    }

    // Fetch all siblings
    let siblingsQuery = supabase.from('tasks').select('*');
    if (task.task_group_id) {
       siblingsQuery = siblingsQuery.eq('task_group_id', task.task_group_id);
    } else {
       siblingsQuery = siblingsQuery.eq('id', task.id);
    }
    const { data: siblings } = await siblingsQuery;

    // Deduct hours and mission count for any completed tasks
    if (siblings && siblings.length > 0) {
      for (const sibling of siblings) {
        if (sibling.status === 'Completed' && sibling.assigned_to) {
          const { data: member } = await supabase.from('profiles').select('hours_approved, points, tasks_completed').eq('id', sibling.assigned_to).single();
          if (member) {
            const taskHours = Number(sibling.task_hours) || 0;
            const scoreValue = Number(sibling.score_value) || 0;
            
            const newHours = Math.max(0, Number(member.hours_approved || 0) - taskHours);
            const newPoints = Math.max(0, Number(member.points || 0) - (taskHours * 10) - scoreValue);

            await supabase.from('profiles').update({
              hours_approved: newHours,
              points: newPoints,
              tasks_completed: Math.max(0, Number(member.tasks_completed || 0) - 1)
            }).eq('id', sibling.assigned_to);

            // Delete the hour log for this task if it exists (only if hours > 0)
            if (taskHours > 0) {
              await supabase.from('hour_logs').delete()
                .eq('user_id', sibling.assigned_to)
                .eq('description', `${sibling.title} - Task completed`)
                .eq('is_test', sibling.is_test || false);
            }
          }
        }
      }
    }

    // Delete the task(s)
    let deleteQuery = supabase.from('tasks').delete();
    if (task.task_group_id) {
       deleteQuery = deleteQuery.eq('task_group_id', task.task_group_id);
    } else {
       deleteQuery = deleteQuery.eq('id', task.id);
    }
    const { error } = await deleteQuery;
    
    if (error) throw error;

    res.json({ message: 'Task deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server Error' });
  }
};
