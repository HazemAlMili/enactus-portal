"use client";

import { useState, useEffect, useMemo, useCallback, memo } from 'react';
import { useRouter } from 'next/navigation';
import { apiError } from '@/lib/apiError';
import { sameDepartment } from '@/lib/departments';
import {
  effectiveTeamLeaderDepartments,
  isEffectiveHRCoordinator,
  isEffectiveHRTeamLeader,
  isHRLeadership,
  isRestrictedLegacyHR,
  isRetiredDirector,
  resolveCoordinatorDepartment,
} from '@/lib/hrIdentity';
import api from '@/lib/api';
import type { Task, User, TaskUpdates } from '@/types';
import {
  type GroupedTask,
  groupMissionsByGroup,
  isPersonalTaskAssignee,
  separatePersonalAndDepartmentMissions,
} from '@/lib/missionClassification';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, XCircle, Clock, AlertCircle, Link as LinkIcon, Upload, User as UserIcon, Building } from 'lucide-react';
import { useTaskNotifications } from '@/hooks/useTaskNotifications';
import { useNotification } from '@/components/ui/notification';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';

// Force dynamic rendering - disable Next.js caching
export const dynamic = 'force-dynamic';

const COSMIC_INPUT_CLS =
  "bg-[#02040A]/80 border border-white/20 focus:border-[#FFBF10] text-white placeholder:text-slate-500 rounded-lg font-orbitron caret-[#FFBF10] transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus:shadow-[0_0_15px_rgba(255,191,16,0.22)] focus-visible:outline-none";

const COSMIC_SELECT_CLS =
  "w-full bg-[#02040A]/85 border border-white/20 focus:border-[#FFBF10] hover:border-[#FFBF10]/50 rounded-lg font-orbitron text-xs h-10 text-white px-3 cursor-pointer transition-all outline-none [&>option]:bg-[#0B1638] [&>option]:text-white";

function isSupervisorWithSplitViews(candidate: User | null | undefined): boolean {
  if (!candidate) return false;
  const isLeadershipOrBoard = ['Head', 'Vice Head', 'General President', 'Vice President', 'super_admin'].includes(candidate.role);
  if (isLeadershipOrBoard || isHRLeadership(candidate)) return false;
  return isEffectiveHRTeamLeader(candidate) || isEffectiveHRCoordinator(candidate);
}

export default function TasksPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [departmentTasks, setDepartmentTasks] = useState<Task[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [missionScopeTab, setMissionScopeTab] = useState<'personal' | 'department'>('personal');
  const [selectedSupervisedDept, setSelectedSupervisedDept] = useState<string>('All');

  // Get notification refresh function
  const { refresh: refreshNotifications } = useTaskNotifications();
  const { showNotification } = useNotification();

  // Create Task State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [resourceLinks, setResourceLinks] = useState<string[]>(['']); // Multiple resource links
  const [deadline, setDeadline] = useState('');
  const [taskHours, setTaskHours] = useState(''); // Hours awarded on completion
  const [team, setTeam] = useState(''); // Selected team for task assignment
  const [targetPosition, setTargetPosition] = useState<'Member' | 'Team Leader' | 'Both'>('Both'); // Selective assignment
  const [isCreating, setIsCreating] = useState(false);

  const fetchTasks = useCallback(async (overrideUser?: User | null) => {
    setIsLoading(true);
    try {
      let activeUser = overrideUser ?? null;
      if (!activeUser && typeof window !== 'undefined') {
        try {
          const parsed = JSON.parse(sessionStorage.getItem('user') || 'null') as User | null;
          if (parsed?.id) activeUser = parsed;
        } catch {
          // ignore malformed storage
        }
      }

      if (isSupervisorWithSplitViews(activeUser)) {
        const [personalRes, responsibleRes] = await Promise.all([
          api.get<Task[]>('/tasks'),
          api.get<Task[]>('/tasks?view=responsible'),
        ]);
        setTasks(Array.isArray(personalRes.data) ? personalRes.data : []);
        setDepartmentTasks(Array.isArray(responsibleRes.data) ? responsibleRes.data : []);
      } else {
        const { data } = await api.get<Task[]>('/tasks');
        setTasks(Array.isArray(data) ? data : []);
        setDepartmentTasks([]);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      let parsedUser: User | null = null;
      try {
        const u = JSON.parse(sessionStorage.getItem('user') || '{}') as User;
        if (isRetiredDirector(u)) {
          router.push('/dashboard');
          return;
        }
        if (u?.id) parsedUser = u;
        if (active) setUser(parsedUser);
      } catch {
        // ignore invalid JSON
      }
      await fetchTasks(parsedUser);
    };
    void init();
    return () => { active = false; };
  }, [fetchTasks, router]);

  const handleCreateTask = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreating(true);
    try {
      // Filter out empty links
      const filteredLinks = resourceLinks.filter(link => link.trim() !== '');

      const taskData: TaskUpdates & { team?: string; targetPosition?: Task['targetPosition'] } = {
        description,
      };

      if (title) taskData.title = title;
      if (filteredLinks.length > 0) taskData.resourcesLink = filteredLinks;
      if (deadline) taskData.deadline = new Date(deadline).toISOString();
      if (taskHours) taskData.taskHours = Number(taskHours);
      if (team) taskData.team = team;
      if (targetPosition) taskData.targetPosition = targetPosition;

      await api.post('/tasks', taskData);

      // Reset form
      setTitle('');
      setDescription('');
      setResourceLinks(['']); // Reset to one empty field
      setDeadline('');
      setTaskHours(''); // Reset hours
      setTeam(''); // Reset team
      setTargetPosition('Both'); // Reset target position
      // Refresh list
      fetchTasks();
    } catch (caught) {
      const err = apiError(caught);
      console.error('Task creation error:', err);
      console.error('Error response:', err.response?.data);

      const msg = err.response?.data?.message || 'Failed to deploy mission.';
      const errors = err.response?.data?.errors;
      if (errors) {
        console.error('Validation errors:', errors);
        const errorMsg = errors.map((e) => `${e.field}: ${e.message}`).join(', ');
        showNotification(`❌ VALIDATION ERROR: ${errorMsg}`, 'error');
      } else {
        showNotification(`❌ MISSION FAILED: ${msg}`, 'error');
      }
    } finally {
      setIsCreating(false);
    }
  }, [description, title, resourceLinks, deadline, taskHours, team, targetPosition, showNotification, fetchTasks]);

  // Helper functions for managing resource links
  const removeResourceLink = (index: number) => {
    if (resourceLinks.length > 1) {
      setResourceLinks(resourceLinks.filter((_, i) => i !== index));
    }
  };

  const updateResourceLink = (index: number, value: string) => {
    const newLinks = [...resourceLinks];
    newLinks[index] = value;

    // Auto-remove if emptied (except last field) - INSTANT removal
    if (value.trim() === '' && resourceLinks.length > 1 && index !== resourceLinks.length - 1) {
      // Remove this field immediately
      setResourceLinks(resourceLinks.filter((_, i) => i !== index));
      return; // Don't set the value, just remove
    }

    setResourceLinks(newLinks);

    // Auto-add new field if last field is filled
    if (index === resourceLinks.length - 1 && value.trim() !== '') {
      setResourceLinks([...newLinks, '']);
    }
  };

  const updateStatus = useCallback(async (id: string, status: string, links?: string[]) => {
    try {
      // Filter out empty links
      const filteredLinks = links?.filter(link => link.trim() !== '') || [];

      await api.put(`/tasks/${id}`, {
        status,
        submissionLink: filteredLinks.length > 0 ? filteredLinks : undefined
      });

      // 🔊 Play sound based on status
      if (status === 'Submitted') {

      } else if (status === 'Completed') {

      } else if (status === 'Rejected') {

      }

      await fetchTasks(); // Wait for fetch to complete before resolving
      showNotification(status === 'Submitted' ? 'TRANSMISSION SENT' : `STATUS UPDATED: ${status}`, 'success');

      // Refresh notification badge immediately after any status change (submit, recall, review)
      await refreshNotifications();
    } catch (caught) {
      const err = apiError(caught);
      console.error('Task update error:', err);

      const msg = err.response?.data?.message || 'Failed to update task status.';
      const errors = err.response?.data?.errors;
      if (errors) {
        const errorMsg = errors.map((e) => `${e.field}: ${e.message}`).join(', ');
        showNotification(`❌ ERROR: ${errorMsg}`, 'error');
      } else {
        showNotification(`❌ ERROR: ${msg}`, 'error');
      }
    }
  }, [fetchTasks, refreshNotifications, showNotification]);

  // ✏️ EDIT TASK
  const handleEditTask = useCallback(async (taskId: string, updates: TaskUpdates) => {
    try {
      await api.put(`/tasks/${taskId}/edit`, updates);

      showNotification('Task updated successfully!', 'success');
      fetchTasks();
    } catch (error) {
      showNotification('Failed to update task', 'error');
      console.error(error);
    }
  }, [fetchTasks, showNotification]);

  // 🗑️ DELETE TASK
  const handleDeleteTask = useCallback(async (taskId: string) => {
    try {
      await api.delete(`/tasks/${taskId}`);

      showNotification('Task deleted successfully!', 'success');
      fetchTasks();
    } catch (error) {
      showNotification('Failed to delete task', 'error');
      console.error(error);
    }
  }, [fetchTasks, showNotification]);

  const boardRoles = ['General President', 'Vice President', 'super_admin'];

  const isHRHead = isHRLeadership(user);
  const isTeamLeader = Boolean(user && !isHRHead && isEffectiveHRTeamLeader(user));
  const isHRCoordinator = Boolean(user && !isHRHead && !isTeamLeader && isEffectiveHRCoordinator(user));
  const isRestrictedHR = isRestrictedLegacyHR(user);

  // Revision 03: HR Team Leaders and HR Coordinators are observation-only on supervised Department Missions.
  const canManage = false;

  const canCreate = Boolean(user && ['Head', 'Vice Head'].includes(user.role));
  const isHeadView = Boolean(user && (['Head', 'Vice Head', 'super_admin'].includes(user.role) || boardRoles.includes(user.role)));
  const showMissionScopeTabs = Boolean(user && !isHeadView && (isTeamLeader || isHRCoordinator));
  const isStrictMember = Boolean(user && (user.role === 'Member' || isTeamLeader || isHRCoordinator || isRestrictedHR));

  const supervisedDepartments = useMemo(() => {
    if (!user) return [] as string[];
    if (isTeamLeader) return effectiveTeamLeaderDepartments(user.responsibleDepartments);
    if (isHRCoordinator) {
      const coordDept = resolveCoordinatorDepartment(user);
      return coordDept ? [coordDept] : effectiveTeamLeaderDepartments(user.responsibleDepartments);
    }
    return [] as string[];
  }, [user, isTeamLeader, isHRCoordinator]);

  // ⚡ MEMOIZED - Prevents recreation on every render
  const getStatusColor = useCallback((status: string) => {
    switch (status) {
      case 'Completed': return 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15';
      case 'Rejected': return 'text-red-300 border-red-400/50 bg-red-500/15';
      case 'Submitted': return 'text-[#FFBF10] border-[#FFBF10]/50 bg-[#FFBF10]/15';
      default: return 'text-blue-200 border-blue-400/40 bg-blue-500/10';
    }
  }, []); // No dependencies - never changes

  // Separate Personal Missions from Supervised Department Missions for HR Team Leaders & Coordinators.
  // Legitimate HR personal assignments take precedence; invalid non-HR rows never enter Personal Missions.
  const { personalMissions, departmentMissionsRaw } = useMemo(() => {
    if (!user) return { personalMissions: [] as Task[], departmentMissionsRaw: [] as Task[] };
    const separated = separatePersonalAndDepartmentMissions(tasks, departmentTasks, user.id, {
      requireHRDepartment: isTeamLeader || isHRCoordinator,
    });
    return {
      personalMissions: separated.personalMissions,
      departmentMissionsRaw: separated.departmentMissions,
    };
  }, [tasks, departmentTasks, user, isTeamLeader, isHRCoordinator]);

  const groupedDepartmentMissions = useMemo<GroupedTask[]>(
    () => groupMissionsByGroup(departmentMissionsRaw),
    [departmentMissionsRaw]
  );

  const filteredDepartmentMissions = useMemo<GroupedTask[]>(() => {
    if (selectedSupervisedDept === 'All') return groupedDepartmentMissions;
    return groupedDepartmentMissions.filter((t) => sameDepartment(t.department, selectedSupervisedDept));
  }, [groupedDepartmentMissions, selectedSupervisedDept]);

  const isDepartmentScopeActive = showMissionScopeTabs && missionScopeTab === 'department';
  const currentCardScope: 'personal' | 'department' | 'head' = isHeadView
    ? 'head'
    : isDepartmentScopeActive
      ? 'department'
      : 'personal';

  const processedTasks = useMemo<Task[]>(() => {
    if (!user) return [];

    // Heads/Board/Super Admin: grouped view of authorized missions
    if (isHeadView) {
      return groupMissionsByGroup(tasks);
    }

    // HR Team Leaders & Coordinators: clean split between Personal Missions and Department Missions
    if (showMissionScopeTabs) {
      if (missionScopeTab === 'department') {
        return filteredDepartmentMissions;
      }
      return personalMissions;
    }

    // Ordinary Members & Restricted Legacy HR: strictly personally assigned tasks (never filtered by department)
    return tasks.filter((t) => isPersonalTaskAssignee(t, user.id));
  }, [tasks, user, isHeadView, showMissionScopeTabs, missionScopeTab, filteredDepartmentMissions, personalMissions]);

  // Helper to check overdue
  const isOverdue = (t: Task) => t.deadline && new Date() > new Date(t.deadline) && ['Pending', 'Rejected'].includes(t.status);

  // Split logic for Heads/Managers
  const incomingSubmissions = useMemo(() => isHeadView ? processedTasks.filter(t => t.status === 'Submitted') : [], [isHeadView, processedTasks]);

  const expiredMissions = useMemo(() => processedTasks.filter(t => isOverdue(t)), [processedTasks]);

  // Active Deployments:
  // Managers (Heads): Pending only (Submitted is Incoming, Done/Rejected is History)
  // Personal & Department supervision tabs: Pending, Rejected, Submitted (all non-completed, non-overdue)
  const activeDeployments = useMemo(() => isHeadView
    ? processedTasks.filter(t => t.status === 'Pending' && !isOverdue(t))
    : processedTasks.filter(t => t.status !== 'Completed' && !isOverdue(t)), [isHeadView, processedTasks]);

  // Mission History:
  const missionHistory = useMemo(() => isHeadView
    ? processedTasks.filter(t => t.status === 'Completed' || t.status === 'Rejected')
    : processedTasks.filter(t => t.status === 'Completed'), [isHeadView, processedTasks]);

  return (
    <div className="space-y-8 p-2 max-w-7xl mx-auto">

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-[#FFBF10]/20 pb-5">
        <div>
          <h1 className="font-orbitron text-2xl sm:text-3xl font-extrabold tracking-[0.16em] text-white uppercase drop-shadow-[0_0_20px_rgba(255,255,255,0.28)]">
            {canCreate ? 'COMMAND CENTER' : 'MISSION BOARD'}
          </h1>
          <p className="font-orbitron text-xs sm:text-sm tracking-[0.12em] text-slate-300/80 mt-2">
            {canCreate
              ? 'Assign and review department tasks.'
              : showMissionScopeTabs
                ? 'Review missions assigned directly to you separately from supervised department missions.'
                : 'Complete missions to earn Hours and Reputation.'}
          </p>
        </div>
      </div>

      {/* PERSONAL VS DEPARTMENT MISSIONS SEPARATION (HR Team Leaders & HR Coordinators) */}
      {showMissionScopeTabs && (
        <div className="space-y-3" data-testid="mission-scope-switcher">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-3" role="tablist" aria-label="Mission Scope">
              <Button
                type="button"
                role="tab"
                aria-selected={missionScopeTab === 'personal'}
                data-testid="tab-personal-missions"
                onClick={() => setMissionScopeTab('personal')}
                variant="ghost"
                className={cn(
                  "rounded-lg font-orbitron text-xs tracking-[0.14em] uppercase gap-2 h-10 px-5 transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10]",
                  missionScopeTab === 'personal'
                    ? "bg-[#0F1E4A]/90 hover:bg-[#0F1E4A] border border-[#FFBF10] text-[#FFBF10] hover:text-[#FFBF10] shadow-[0_0_18px_rgba(255,191,16,0.22)] font-bold"
                    : "bg-[#0B1638]/65 hover:bg-[#0F1E4A]/75 border border-white/15 hover:border-[#FFBF10]/55 text-slate-300 hover:text-[#FFBF10]"
                )}
              >
                <UserIcon className="h-4 w-4" />
                PERSONAL MISSIONS
                <span
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-bold ml-1",
                    missionScopeTab === 'personal'
                      ? "bg-[#FFBF10] text-[#02040A]"
                      : "bg-[#FFBF10]/20 text-[#FFBF10] border border-[#FFBF10]/40"
                  )}
                >
                  {personalMissions.length}
                </span>
              </Button>
              <Button
                type="button"
                role="tab"
                aria-selected={missionScopeTab === 'department'}
                data-testid="tab-department-missions"
                onClick={() => setMissionScopeTab('department')}
                variant="ghost"
                className={cn(
                  "rounded-lg font-orbitron text-xs tracking-[0.14em] uppercase gap-2 h-10 px-5 transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10]",
                  missionScopeTab === 'department'
                    ? "bg-[#0F1E4A]/90 hover:bg-[#0F1E4A] border border-[#FFBF10] text-[#FFBF10] hover:text-[#FFBF10] shadow-[0_0_18px_rgba(255,191,16,0.22)] font-bold"
                    : "bg-[#0B1638]/65 hover:bg-[#0F1E4A]/75 border border-white/15 hover:border-[#FFBF10]/55 text-slate-300 hover:text-[#FFBF10]"
                )}
              >
                <Building className="h-4 w-4" />
                DEPARTMENT MISSIONS
                <span
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-bold ml-1",
                    missionScopeTab === 'department'
                      ? "bg-[#FFBF10] text-[#02040A]"
                      : "bg-blue-500/20 text-blue-300 border border-blue-400/40"
                  )}
                >
                  {groupedDepartmentMissions.length}
                </span>
              </Button>
            </div>

            {missionScopeTab === 'department' && supervisedDepartments.length > 1 && (
              <div className="w-full sm:w-52">
                <select
                  aria-label="Filter supervised department"
                  data-testid="supervised-dept-filter"
                  value={selectedSupervisedDept}
                  onChange={(e) => setSelectedSupervisedDept(e.target.value)}
                  className={COSMIC_SELECT_CLS}
                >
                  <option value="All">All Supervised Sectors</option>
                  {supervisedDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept} Sector
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <p className="font-orbitron text-[11px] tracking-[0.11em] text-slate-300/75">
            {missionScopeTab === 'personal'
              ? 'Showing HR missions assigned directly to your account.'
              : supervisedDepartments.length > 0
                ? `Showing view-only department missions for supervised sector${supervisedDepartments.length > 1 ? 's' : ''}: ${supervisedDepartments.join(', ')}.`
                : 'No departments are currently assigned to your supervisory scope.'}
          </p>
        </div>
      )}

      {/* HEAD: Create Task Form */}
      {canCreate && (
        <Card className={`${COSMIC_CLASSES.card} py-0`}>
          {/* Top Specular Edge Highlight */}
          <div className={COSMIC_CLASSES.cardSpecular} />
          <CardHeader className="pt-6 pb-4 border-b border-white/10">
            <CardTitle className="font-orbitron text-base sm:text-lg font-extrabold tracking-[0.16em] text-[#FFBF10] uppercase flex items-center gap-2.5 drop-shadow-[0_0_12px_rgba(255,191,16,0.35)]">
              <Upload className="w-5 h-5" />
              DEPLOY NEW MISSION
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-6 pb-6">
            <form onSubmit={handleCreateTask} className="space-y-6">
              {/* Row 0: Title */}
              <div className="space-y-2">
                <Label htmlFor="title" className="font-orbitron text-[11px] font-bold tracking-[0.14em] text-[#FFBF10] uppercase flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#FFBF10] shadow-[0_0_8px_rgba(255,191,16,0.8)] inline-block" />
                  MISSION TITLE
                </Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)}
                  placeholder="Enter mission title..."
                  className={`${COSMIC_INPUT_CLS} h-11 text-sm tracking-wide`}
                  required
                />
              </div>

              {/* Row 1: Description */}
              <div className="space-y-2">
                <Label htmlFor="desc" className="font-orbitron text-[11px] font-bold tracking-[0.14em] text-blue-300 uppercase flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)] inline-block" />
                  MISSION BRIEF / DESCRIPTION
                </Label>
                <Textarea
                  id="desc"
                  value={description}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
                  placeholder="Enter detailed mission objectives, constraints, and requirements..."
                  className={`${COSMIC_INPUT_CLS} min-h-[105px] text-sm tracking-wide py-3`}
                  required
                />
              </div>

              {/* Row 2: Resources & Action & Deadline */}
              <div className="flex flex-col md:flex-row gap-4 items-end">
                {/* Three fields in one row - compact layout */}
                <div className="flex flex-wrap gap-3 w-full">
                  {/* Intelligence Links - Multiple */}
                  <div className="space-y-2 flex-1 min-w-[200px]">
                    <Label className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-[#FFBF10] uppercase flex items-center gap-1.5">
                      <LinkIcon className="w-3 h-3" />
                      INTEL LINKS
                    </Label>
                    <div className="space-y-2">
                      {resourceLinks.map((link, index) => (
                        <div key={index} className="flex gap-1.5">
                          <Input
                            value={link}
                            onChange={e => updateResourceLink(index, e.target.value)}
                            placeholder={`Link ${index + 1}: https://drive.google.com/...`}
                            className={`${COSMIC_INPUT_CLS} text-xs h-10`}
                          />
                          {resourceLinks.length > 1 && (
                            <Button
                              type="button"
                              onClick={() => removeResourceLink(index)}
                              className="h-10 w-10 p-0 rounded-lg bg-red-950/60 hover:bg-red-900/75 border border-red-500/45 text-red-200 hover:text-white transition-colors"
                            >
                              ✕
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Deadline */}
                  <div className="space-y-2 w-full md:w-40">
                    <Label htmlFor="deadline" className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-red-300 uppercase flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      DEADLINE
                    </Label>
                    <Input
                      id="deadline"
                      type="date"
                      value={deadline}
                      onChange={e => setDeadline(e.target.value)}
                      className={`${COSMIC_INPUT_CLS} text-xs w-full [color-scheme:dark] h-10`}
                    />
                  </div>

                  {/* Auto Hours */}
                  <div className="space-y-2 w-full md:w-28">
                    <Label htmlFor="taskHours" className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-blue-300 uppercase flex items-center gap-1.5">
                      ⏰ HOURS
                    </Label>
                    <Input
                      id="taskHours"
                      type="number"
                      min="0"
                      step="any"
                      value={taskHours}
                      onChange={e => setTaskHours(e.target.value)}
                      placeholder="0"
                      className={`${COSMIC_INPUT_CLS} text-xs h-10`}
                    />
                  </div>

                  {/* Team Selection - Only for multi-team departments (Multi-Media and Presentation); IT has a single team (Frontend) */}
                  {user && (user.department === 'Multi-Media' || user.department === 'Presentation') && (
                    <div className="space-y-2 w-full sm:w-44">
                      <Label htmlFor="team" className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-slate-200 uppercase flex items-center gap-1.5">
                        👥 TEAM
                      </Label>
                      <select
                        id="team"
                        value={team}
                        onChange={e => setTeam(e.target.value)}
                        className={COSMIC_SELECT_CLS}
                      >
                        <option value="">All Teams</option>
                        {user.department === 'Multi-Media' && (
                          <>
                            <option value="Graphics">Graphics</option>
                            <option value="Photography">Photography</option>
                          </>
                        )}
                        {user.department === 'Presentation' && (
                          <>
                            <option value="Presentation">Presentation</option>
                            <option value="Script Writing">Script Writing</option>
                          </>
                        )}
                      </select>
                    </div>
                  )}

                  {/* Target Position Selection - ONLY FOR HR */}
                  {user && user.department === 'HR' && (
                    <div className="space-y-2 w-full sm:w-48 animate-in fade-in slide-in-from-top-1">
                      <Label htmlFor="targetPosition" className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-slate-200 uppercase flex items-center gap-1.5">
                        🎯 ASSIGN TO (HR)
                      </Label>
                      <select
                        id="targetPosition"
                        value={targetPosition}
                        onChange={e => setTargetPosition(e.target.value as NonNullable<Task['targetPosition']>)}
                        className={COSMIC_SELECT_CLS}
                      >
                        <option value="Both">Everyone</option>
                        <option value="Member">Members Only</option>
                        <option value="Team Leader">Team Leaders Only</option>
                      </select>
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={isCreating}
                  className="w-full md:w-auto shrink-0 bg-[#FFBF10] hover:bg-[#FFD043] active:scale-[0.99] text-[#02040A] font-orbitron font-extrabold tracking-[0.14em] text-xs rounded-lg px-7 h-10 transition-all duration-200 shadow-[0_0_24px_rgba(255,191,16,0.35)] hover:shadow-[0_0_32px_rgba(255,191,16,0.55)] disabled:opacity-50 disabled:cursor-not-allowed uppercase focus-visible:ring-2 focus-visible:ring-[#FFBF10]"
                >
                  {isCreating ? (
                    <>
                      <span className="animate-spin mr-2">⟳</span> DEPLOYING...
                    </>
                  ) : (
                    <>
                      DEPLOY MISSION <Upload className="ml-2 w-4 h-4" />
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* SECTION 1: INCOMING TRANSMISSIONS (Submissions) */}
      {incomingSubmissions.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-orbitron text-lg sm:text-xl font-bold tracking-[0.16em] text-[#FFBF10] flex items-center gap-2.5 border-b border-[#FFBF10]/25 pb-2.5 uppercase">
            <span className="animate-pulse">●</span> INCOMING TRANSMISSIONS
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {incomingSubmissions.map((task) => (
              <TaskItem key={task.id} task={task} missionScope={currentCardScope} canCreate={canCreate} canManage={canManage} isHeadView={isHeadView} isStrictMember={isStrictMember} getStatusColor={getStatusColor} user={user} updateStatus={updateStatus} handleEditTask={handleEditTask} handleDeleteTask={handleDeleteTask} />
            ))}
          </div>
        </div>
      )}

      {/* SECTION 2: ACTIVE DEPLOYMENTS (Pending/Main Tasks) */}
      <div className="space-y-4">
        <h2 className="font-orbitron text-lg sm:text-xl font-bold tracking-[0.16em] text-blue-300 border-b border-blue-400/25 pb-2.5 uppercase">
          {showMissionScopeTabs
            ? isDepartmentScopeActive
              ? 'DEPARTMENT ACTIVE DEPLOYMENTS'
              : 'PERSONAL ACTIVE DEPLOYMENTS'
            : 'ACTIVE DEPLOYMENTS'}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {activeDeployments.map((task) => (
            <TaskItem key={task.id} task={task} missionScope={currentCardScope} canCreate={canCreate} canManage={canManage} isHeadView={isHeadView} isStrictMember={isStrictMember} getStatusColor={getStatusColor} user={user} updateStatus={updateStatus} handleEditTask={handleEditTask} handleDeleteTask={handleDeleteTask} />
          ))}
          {activeDeployments.length === 0 && (
            <div className="col-span-full text-center py-12 backdrop-blur-xl bg-[#0B1638]/40 border border-white/10 rounded-2xl font-orbitron tracking-[0.16em] text-slate-400 text-xs sm:text-sm uppercase">
              {showMissionScopeTabs
                ? isDepartmentScopeActive
                  ? supervisedDepartments.length === 0
                    ? 'NO SUPERVISED DEPARTMENTS ASSIGNED'
                    : 'NO ACTIVE DEPARTMENT DEPLOYMENTS'
                  : 'NO ACTIVE PERSONAL DEPLOYMENTS'
                : 'NO ACTIVE DEPLOYMENTS'}
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2.5: EXPIRED / FAILED MISSIONS */}
      {expiredMissions.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-orbitron text-lg sm:text-xl font-bold tracking-[0.16em] text-red-400 border-b border-red-500/25 pb-2.5 flex items-center gap-2 uppercase">
            <AlertCircle className="w-5 h-5 animate-pulse" />
            FAILED / EXPIRED MISSIONS
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 opacity-90">
            {expiredMissions.map((task) => (
              <TaskItem key={task.id} task={task} missionScope={currentCardScope} canCreate={canCreate} canManage={canManage} isHeadView={isHeadView} isStrictMember={isStrictMember} getStatusColor={getStatusColor} user={user} updateStatus={updateStatus} handleEditTask={handleEditTask} handleDeleteTask={handleDeleteTask} />
            ))}
          </div>
        </div>
      )}

      {/* SECTION 3: MISSION HISTORY (Completed/Rejected) */}
      {missionHistory.length > 0 && (
        <div className="space-y-4 pt-6">
          <h2 className="font-orbitron text-lg sm:text-xl font-bold tracking-[0.16em] text-slate-300/75 border-b border-white/15 pb-2.5 uppercase">
            MISSION LOGS & HISTORY
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 opacity-85 hover:opacity-100 transition-opacity">
            {missionHistory.map((task) => (
              <TaskItem key={task.id} task={task} missionScope={currentCardScope} canCreate={canCreate} canManage={canManage} isHeadView={isHeadView} isStrictMember={isStrictMember} getStatusColor={getStatusColor} user={user} updateStatus={updateStatus} handleEditTask={handleEditTask} handleDeleteTask={handleDeleteTask} />
            ))}
          </div>
        </div>
      )}

      {processedTasks.length === 0 && !isLoading && (
        <div className="text-center py-16 backdrop-blur-xl bg-[#0B1638]/45 border border-[#FFBF10]/20 rounded-2xl">
          <h3 className="font-orbitron text-lg sm:text-xl font-bold tracking-[0.18em] text-[#FFBF10] mb-2 uppercase">
            {showMissionScopeTabs
              ? isDepartmentScopeActive
                ? supervisedDepartments.length === 0
                  ? 'NO SUPERVISED DEPARTMENTS'
                  : 'NO DEPARTMENT MISSIONS'
                : 'NO PERSONAL MISSIONS'
              : 'NO ACTIVE MISSIONS'}
          </h3>
          <p className="font-orbitron text-xs sm:text-sm text-slate-300/65 tracking-[0.1em]">
            {showMissionScopeTabs
              ? isDepartmentScopeActive
                ? supervisedDepartments.length === 0
                  ? 'No departments are currently assigned to your supervisory scope.'
                  : 'No missions found in your supervised departments.'
                : 'No missions are currently assigned directly to your account.'
              : 'The fleet is awaiting orders...'}
          </p>
        </div>
      )}
    </div>
  );
}

// Extracted Component to avoid code duplication errors and maintain structure
// ⚡ PERFORMANCE: Memoized to prevent re-renders when list updates
interface TaskItemProps {
  task: Task;
  missionScope: 'personal' | 'department' | 'head';
  canCreate: boolean | null; canManage: boolean | null | undefined;
  isHeadView: boolean | null; isStrictMember: boolean | null; user: User | null;
  getStatusColor: (status: string) => string;
  updateStatus: (id: string, status: string, links?: string[]) => Promise<void>;
  handleEditTask: (id: string, updates: TaskUpdates) => Promise<void>;
  handleDeleteTask: (id: string) => Promise<void>;
}
const TaskItem = memo(function TaskItem({ task, missionScope, canCreate, isHeadView, isStrictMember, getStatusColor, user, updateStatus, handleEditTask, handleDeleteTask }: TaskItemProps) {
  const isExecutiveObserverViewOnly = ['General President', 'Vice President', 'super_admin'].includes(user?.role || '');
  const isHRTeamLeader = Boolean(user && !isHRLeadership(user) && isEffectiveHRTeamLeader(user));
  const isHRCoordinator = Boolean(user && !isHRLeadership(user) && !isHRTeamLeader && isEffectiveHRCoordinator(user));
  const isHRSupervisor = isHRTeamLeader || isHRCoordinator;
  const isDepartmentSupervisionCard = missionScope === 'department';
  const isPersonalAssignee = isPersonalTaskAssignee(task, user?.id);
  // Revision 03: HR Team Leaders and HR Coordinators participate as Members on their own legitimate HR
  // personal missions, while remaining strictly observation-only on supervised Department Missions.
  const canPerformPersonalSubmission =
    !isDepartmentSupervisionCard &&
    !isExecutiveObserverViewOnly &&
    isPersonalAssignee &&
    (!isHRSupervisor || sameDepartment(task.department, 'HR'));
  const [open, setOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editResources, setEditResources] = useState('');
  const isOverdue = task.deadline && new Date() > new Date(task.deadline) && task.status === 'Pending';
  const taskResourceLinks: string[] = Array.isArray(task.resourcesLink) ? task.resourcesLink : task.resourcesLink ? [task.resourcesLink] : [];

  // Local Submission State
  const [localSubmissionLinks, setLocalSubmissionLinks] = useState<string[]>(['']);

  const removeLocalSubmissionLink = (index: number) => {
    if (localSubmissionLinks.length > 1) {
      setLocalSubmissionLinks(localSubmissionLinks.filter((_, i) => i !== index));
    }
  };

  const updateLocalSubmissionLink = (index: number, value: string) => {
    const newLinks = [...localSubmissionLinks];
    newLinks[index] = value;

    if (value.trim() === '' && localSubmissionLinks.length > 1 && index !== localSubmissionLinks.length - 1) {
      setLocalSubmissionLinks(localSubmissionLinks.filter((_, i) => i !== index));
      return;
    }

    setLocalSubmissionLinks(newLinks);

    if (index === localSubmissionLinks.length - 1 && value.trim() !== '') {
      setLocalSubmissionLinks([...newLinks, '']);
    }
  };

  if (!user) return null;
  const canReview = (['Head', 'Vice Head'].includes(user.role) &&
    (user.department === 'HR' ? task.department === 'HR' : [user.department, ...(user.responsibleDepartments || [])].some(department => sameDepartment(department, task.department))));
  const canEditReward =
    !isExecutiveObserverViewOnly &&
    !isHRSupervisor &&
    !isRestrictedLegacyHR(user) &&
    (['Head', 'Vice Head'].includes(user.role)
      ? [user.department, ...((user.role === 'Head' || user.role === 'Vice Head') && user.department === 'HR' ? [] : user.responsibleDepartments || [])].some(department => sameDepartment(department, task.department))
      : Boolean(canCreate && task.assignedBy?.id === user.id));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Card
          className={`cursor-pointer group relative backdrop-blur-2xl bg-[#0B1638]/75 border rounded-2xl overflow-hidden transition-all duration-300 hover:border-[#FFBF10]/65 hover:shadow-[0_0_28px_rgba(255,191,16,0.18)] py-0 gap-3
            ${isOverdue ? 'border-red-500/70 shadow-[0_0_22px_rgba(239,68,68,0.22)]' : 'border-[#FFBF10]/25 shadow-[0_8px_32px_rgba(2,4,10,0.65)]'}
          `}
        >
          <div className={`absolute top-0 left-0 w-1 h-full ${
            task.status === 'Completed' ? 'bg-emerald-400' :
            task.status === 'Rejected' ? 'bg-red-500' :
            task.status === 'Submitted' ? 'bg-[#FFBF10]' :
            isOverdue ? 'bg-red-600 animate-pulse' : 'bg-blue-400/60'
          }`} />

          <CardHeader className="pl-6 pt-5 pb-2">
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Badges: Personal/Department cards OR Heads(Results only) */}
                {(isStrictMember || isDepartmentSupervisionCard || (canCreate && ['Completed', 'Rejected'].includes(task.status))) && (
                  <Badge variant="outline" className={`font-orbitron text-[10px] tracking-[0.12em] uppercase rounded-full py-1 px-2.5 ${getStatusColor(task.status)}`}>
                    {task.status}
                  </Badge>
                )}
                {isDepartmentSupervisionCard && task.department && (
                  <Badge variant="outline" className="font-orbitron text-[10px] tracking-[0.12em] uppercase rounded-full py-1 px-2.5 border-[#FFBF10]/45 text-[#FFBF10] bg-[#FFBF10]/10">
                    {task.department} SECTOR
                  </Badge>
                )}
              </div>
              {/* Only show hours to privileged users (Heads, Board, Super Admin) */}
              {isHeadView && (
                <span className="font-orbitron text-[#FFBF10] text-xs font-bold tracking-[0.12em]">
                  {task.taskHours || 0} HOURS
                </span>
              )}
              {task.department === 'HR' && task.targetPosition === 'Team Leader' && (
                <Badge className="rounded-full border-blue-400/45 text-blue-300 px-2 py-0.5 text-[9px] font-orbitron uppercase bg-blue-500/15">
                  Team Leaders
                </Badge>
              )}
              {task.department === 'HR' && task.targetPosition === 'Member' && (
                <Badge className="rounded-full border-[#FFBF10]/45 text-[#FFBF10] px-2 py-0.5 text-[9px] font-orbitron uppercase bg-[#FFBF10]/10">
                  Members
                </Badge>
              )}
            </div>
            {task.deadline && (
              <div className={`
                mt-1.5 mb-1 px-2.5 py-0.5 border rounded-full flex items-center gap-1.5 w-fit
                ${isOverdue
                  ? 'bg-red-500/20 border-red-500/60 text-red-300 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.35)]'
                  : 'bg-[#FFBF10]/10 border-[#FFBF10]/40 text-[#FFBF10]'
                }
              `}>
                <Clock className="w-3 h-3" />
                <span className="text-[10px] font-bold tracking-wider font-orbitron">
                  {isOverdue ? "EXPIRED!" : `${new Date(task.deadline).toLocaleDateString()}`}
                </span>
              </div>
            )}
            <CardTitle className="font-orbitron text-white text-sm sm:text-base font-bold tracking-[0.08em] pt-2 break-words leading-snug">
              {task.title || 'Department Task'}
            </CardTitle>

            {/* Show Submitter Name Prominently for Submitted Tasks */}
            {task.status === 'Submitted' && (user?.role === 'Head' || user?.role === 'Vice Head') && (
              <div className="mt-2 flex items-center gap-2">
                <div className="px-2.5 py-1 bg-[#FFBF10]/15 border border-[#FFBF10]/40 rounded-lg flex items-center gap-1.5">
                  <span className="text-[#FFBF10] font-orbitron text-[10px] font-bold tracking-wider">SUBMITTED BY:</span>
                  <span className="text-amber-200 font-orbitron text-[10px] font-bold">
                    {task.individualTasks
                      ? task.individualTasks.filter((t) => t.status === 'Submitted').map((t) => t.assignedTo?.name || 'Unknown Crew Member').join(', ')
                      : (task.assignedTo?.name || 'Unknown Crew Member')}
                  </span>
                </div>
              </div>
            )}

            {/* Show Assignee Name for Pending Tasks (Creators & Supervised Department Mission cards) */}
            {((task.status === 'Pending' && canCreate) || isDepartmentSupervisionCard) && (
              <div className="mt-2 flex items-center gap-2">
                <div className="px-2.5 py-1 bg-blue-500/10 border border-blue-400/30 rounded-lg flex items-center gap-1.5">
                  <span className="text-blue-300 font-orbitron text-[10px] font-bold tracking-wider">ASSIGNED TO:</span>
                  <span className="text-slate-100 font-orbitron text-[10px] font-bold">
                    {task.assignedToList && task.assignedToList.length > 1
                      ? `ALL MEMBERS (${task.assignedToList.length})`
                      : (task.assignedTo?.name || 'Unassigned')}
                  </span>
                </div>
              </div>
            )}

            {/* Show Submission Progress for Submitted Grouped Tasks */}
            {task.status === 'Submitted' && canCreate && task.statusCounts && (
              <div className="mt-2 flex items-center gap-2">
                <div className="px-2.5 py-1 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-lg flex items-center gap-1.5">
                  <span className="text-[#FFBF10] font-orbitron text-[10px] font-bold tracking-wider">SUBMISSIONS:</span>
                  <span className="text-amber-200 font-orbitron text-[10px] font-bold">
                    {task.statusCounts.Submitted} / {task.assignedToList?.length || 1}
                  </span>
                </div>
              </div>
            )}

            {/* Show Rejected Task in Red */}
            {task.status === 'Rejected' && canCreate && (
              <div className="mt-2 flex items-center gap-2">
                <div className="px-2.5 py-1 bg-red-500/15 border border-red-500/40 rounded-lg flex items-center gap-1.5">
                  <span className="text-red-400 font-orbitron text-[10px] font-bold tracking-wider">REJECTED:</span>
                  <span className="text-red-200 font-orbitron text-[10px] font-bold">
                    {task.individualTasks
                      ? task.individualTasks
                          .filter((t) => t.status === 'Rejected')
                          .map((t) => t.assignedTo?.name)
                          .join(', ')
                      : task.assignedTo?.name}
                  </span>
                </div>
              </div>
            )}

            {/* Show Completer Name for Completed Tasks */}
            {task.status === 'Completed' && canCreate && (
              <div className="mt-2 flex items-center gap-2">
                <div className="px-2.5 py-1 bg-emerald-500/15 border border-emerald-400/40 rounded-lg flex items-center gap-1.5">
                  <span className="text-emerald-300 font-orbitron text-[10px] font-bold tracking-wider">COMPLETED BY:</span>
                  <span className="text-emerald-100 font-orbitron text-[10px] font-bold">
                    {task.individualTasks
                      ? task.individualTasks.filter((t) => t.status === 'Completed').map((t) => t.assignedTo?.name).join(', ')
                      : task.assignedTo?.name}
                  </span>
                </div>
              </div>
            )}
          </CardHeader>
          <CardContent className="pl-6 text-xs sm:text-sm text-slate-300/80 h-[60px] overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1638] to-transparent pointer-events-none" />
            {task.description}
          </CardContent>
          <CardFooter className="pl-6 pt-1 pb-4 text-[10px] text-[#FFBF10]/70 font-orbitron tracking-[0.16em] flex justify-end items-center">
            <span className="opacity-0 group-hover:opacity-100 transition-opacity text-[#FFBF10]">OPEN &gt;</span>
          </CardFooter>
        </Card>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto cosmic-scrollbar backdrop-blur-2xl bg-[#0B1638]/95 border border-[#FFBF10]/35 shadow-[0_0_60px_rgba(2,4,10,0.95),0_0_25px_rgba(255,191,16,0.15)] rounded-2xl text-white">
        <DialogHeader>
          <div className="flex justify-between items-center mb-2">
            {(isStrictMember || (canCreate && ['Completed', 'Rejected'].includes(task.status))) && (
              <Badge variant="outline" className={`font-orbitron tracking-[0.12em] rounded-full w-fit ${getStatusColor(task.status)}`}>
                {task.status.toUpperCase()}
              </Badge>
            )}
            {isHeadView && (
              <div className="flex flex-col items-end">
                <span className="text-[#FFBF10] font-orbitron text-xs sm:text-sm font-bold tracking-[0.14em]">
                  REWARD: {task.taskHours || 0} HOURS
                </span>
                {user?.role === 'super_admin' && (
                  <span className="text-slate-400 font-orbitron text-[10px] mt-1">OBSERVATION ONLY</span>
                )}
              </div>
            )}
          </div>
          <DialogTitle className="text-xl sm:text-2xl font-orbitron font-extrabold tracking-[0.1em] text-white mb-2 uppercase">
            {task.title || 'Mission Details'}
          </DialogTitle>
          <DialogDescription className="sr-only">{task.description}</DialogDescription>
          {/* ADMIN CONTROLS: Edit & Delete */}
          {(() => {
            const isCreator = String(task.assignedBy?.id || task.assignedBy) === String(user?.id);
            const isHead = ['Head', 'Vice Head'].includes(user?.role || '');
            const headDepartments = [user?.department, ...((user?.role === 'Head' || user?.role === 'Vice Head') && user?.department === 'HR' ? [] : user?.responsibleDepartments || [])];
            const isHeadOfDept = isHead && headDepartments.some(department => sameDepartment(department, task.department));

            // Revision 03: HR Team Leaders and HR Coordinators are strictly observation-only on supervised Department Missions.
            const canEditDelete =
              !isExecutiveObserverViewOnly &&
              !isHRSupervisor &&
              !isRestrictedLegacyHR(user) &&
              (isHead ? isHeadOfDept : Boolean(canCreate && isCreator)) &&
              !isEditMode;

            if (!canEditDelete) return null;

            return (
              <div className="flex gap-2 mb-4 mt-2">
                <Button
                  onClick={() => {
                    setEditTitle(task.title || '');
                    setEditDescription(task.description);
                    setEditDeadline(task.deadline ? new Date(task.deadline).toISOString().split('T')[0] : '');
                    setEditHours(task.taskHours?.toString() || '');
                    setEditResources(taskResourceLinks.join('\n'));
                    setIsEditMode(true);
                  }}
                  variant="outline"
                  size="sm"
                  className="rounded-lg font-orbitron text-xs border-blue-400/50 bg-blue-950/40 text-blue-300 hover:bg-blue-900/50 hover:text-white"
                >
                  ✏️ EDIT
                </Button>
                <Button
                  onClick={() => setShowDeleteConfirm(true)}
                  variant="outline"
                  size="sm"
                  className="rounded-lg font-orbitron text-xs border-red-500/50 bg-red-950/40 text-red-300 hover:bg-red-900/60 hover:text-white"
                >
                  🗑️ DELETE
                </Button>
              </div>
            );
          })()}

          {/* EDIT MODE UI */}
          {isEditMode && (
            <div className="space-y-4 mb-4 p-4 bg-[#02040A]/65 border border-blue-400/35 rounded-xl">
              <div className="flex justify-between items-center mb-2">
                <span className="font-orbitron text-blue-300 text-xs font-bold tracking-[0.14em]">📝 EDIT MODE</span>
              </div>

              {/* Title */}
              <div className="space-y-2">
                <Label className="font-orbitron text-xs text-blue-300">MISSION TITLE</Label>
                <Input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className={`${COSMIC_INPUT_CLS} text-sm`}
                  placeholder="Enter new title..."
                />
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label className="font-orbitron text-xs text-blue-300">MISSION DESCRIPTION</Label>
                <Textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className={`${COSMIC_INPUT_CLS} text-sm min-h-[100px]`}
                  placeholder="Enter new description..."
                />
              </div>

              {/* Resources Link */}
              <div className="space-y-2">
                <Label className="font-orbitron text-xs text-blue-300">INTELLIGENCE / RESOURCES LINK</Label>
                <Textarea
                  value={editResources}
                  onChange={(e) => setEditResources(e.target.value)}
                  className={`${COSMIC_INPUT_CLS} text-sm`}
                  placeholder="One resource link per line"
                />
              </div>

              {/* Row: Deadline + Hours */}
              <div className="grid grid-cols-2 gap-4">
                {/* Deadline */}
                <div className="space-y-2">
                  <Label className="font-orbitron text-xs text-red-300">⏰ DEADLINE</Label>
                  <Input
                    type="date"
                    value={editDeadline}
                    onChange={(e) => setEditDeadline(e.target.value)}
                    className={`${COSMIC_INPUT_CLS} text-sm [color-scheme:dark]`}
                  />
                </div>

                {/* Task Hours */}
                <div className="space-y-2">
                  <Label className="font-orbitron text-xs text-[#FFBF10]">💎 REWARD HOURS</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    value={editHours}
                    onChange={(e) => setEditHours(e.target.value)}
                    className={`${COSMIC_INPUT_CLS} text-sm`}
                    placeholder="0"
                  />
                </div>
              </div>
              {/* Action Buttons */}
              <div className="flex gap-2 pt-2">
                <Button
                  onClick={() => {
                    if (editTitle.trim() && editDescription.trim()) {
                      const updates: TaskUpdates = {
                        title: editTitle,
                        description: editDescription,
                        resourcesLink: editResources.split(/\r?\n/).map(link => link.trim()).filter(Boolean),
                      };
                      if (editDeadline) updates.deadline = editDeadline;
                      if (editHours) updates.taskHours = parseFloat(editHours);

                      handleEditTask(task.id, updates);
                      setIsEditMode(false);
                      setOpen(false);
                    }
                  }}
                  className="rounded-lg font-orbitron text-xs bg-emerald-600 hover:bg-emerald-500 text-white"
                  disabled={!editTitle.trim() || !editDescription.trim()}
                >
                  ✅ SAVE CHANGES
                </Button>
                <Button
                  onClick={() => setIsEditMode(false)}
                  variant="outline"
                  className="rounded-lg font-orbitron text-xs border-white/20 bg-white/5 text-slate-300 hover:bg-white/10"
                >
                  ✖️ CANCEL
                </Button>
              </div>
            </div>
          )}

          {/* DELETE CONFIRMATION MODAL */}
          {showDeleteConfirm && (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowDeleteConfirm(false)}>
              <div className="backdrop-blur-2xl bg-[#0B1638]/95 border border-red-500/50 rounded-2xl p-6 max-w-md w-full shadow-[0_0_40px_rgba(239,68,68,0.35)]" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-3 mb-4">
                  <span className="text-3xl">⚠️</span>
                  <h3 className="font-orbitron font-bold text-red-400 text-lg tracking-[0.12em]">DELETE MISSION?</h3>
                </div>

                <div className="space-y-3 mb-6">
                  <p className="font-orbitron text-xs text-slate-300">
                    You are about to delete:
                  </p>
                  <div className="p-3 bg-red-950/50 border border-red-500/35 rounded-xl">
                    <p className="font-orbitron text-red-300 text-[10px] mb-1">MISSION:</p>
                    <p className="font-orbitron text-white text-sm">{task.title}</p>
                  </div>
                  <p className="font-orbitron text-xs text-red-400">
                    ⚠️ This action cannot be undone.
                  </p>
                </div>

                <div className="flex gap-3">
                  <Button
                    onClick={() => {
                      handleDeleteTask(task.id);
                      setShowDeleteConfirm(false);
                      setOpen(false);
                    }}
                    className="flex-1 bg-red-600 hover:bg-red-500 rounded-lg font-orbitron text-xs text-white"
                  >
                    🗑️ CONFIRM DELETE
                  </Button>
                  <Button
                    onClick={() => setShowDeleteConfirm(false)}
                    variant="outline"
                    className="flex-1 rounded-lg font-orbitron text-xs border-white/20 bg-white/5 text-slate-300 hover:bg-white/10"
                  >
                    ✖️ CANCEL
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4 text-xs font-orbitron text-slate-300 bg-[#02040A]/60 border border-white/10 p-3.5 rounded-xl">
            <div>
              <span className="text-[#FFBF10] block mb-1 text-[10px] tracking-[0.14em]">ASSIGNED TO:</span>
              {task.assignedToList && task.assignedToList.length > 1
                ? `ALL DEPARTMENT MEMBERS (${task.assignedToList.length})`
                : `${task.assignedTo?.name} (${task.assignedTo?.email})`}
            </div>
            <div>
              <span className="text-[#FFBF10] block mb-1 text-[10px] tracking-[0.14em]">ISSUED BY:</span>
              {task.assignedBy?.name}
            </div>
            {task.deadline && (
              <div className="col-span-2 border-t border-white/10 pt-2 mt-1">
                <span className={`block mb-1 text-[10px] tracking-[0.14em] ${isOverdue ? 'text-red-400' : 'text-[#FFBF10]'}`}>DEADLINE:</span>
                <span className={`${isOverdue ? 'text-red-300 font-bold' : 'text-slate-200'}`}>
                  {new Date(task.deadline).toLocaleDateString()}
                  {isOverdue && " (MISSION TIMEOUT)"}
                </span>
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="space-y-2">
            <Label className="font-orbitron text-blue-300 text-xs tracking-[0.14em]">MISSION BRIEFING</Label>
            <div className="p-4 bg-[#02040A]/65 border border-white/15 rounded-xl text-sm leading-relaxed text-slate-200 max-h-32 overflow-y-auto cosmic-scrollbar">
              {task.description}
            </div>
          </div>

          {taskResourceLinks.length > 0 && (
            <div className="space-y-2">
              <Label className="font-orbitron text-blue-300 text-xs tracking-[0.14em]">INTELLIGENCE / RESOURCES</Label>
              <div className="max-h-24 overflow-y-auto cosmic-scrollbar space-y-2">
                {taskResourceLinks.map((link, index) => (
                  <a key={index} href={link} target="_blank" rel="noreferrer" className="flex items-center gap-3 p-3 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl hover:bg-[#FFBF10]/15 transition-colors group">
                    <LinkIcon className="w-4 h-4 text-[#FFBF10] shrink-0" />
                    <span className="text-sm text-[#FFBF10] truncate underline decoration-[#FFBF10]/50 group-hover:decoration-[#FFBF10]">
                      {link}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Submission Form — strictly for authorized personal assignees (never Department Missions or executive observers) */}
          {canPerformPersonalSubmission && ['Pending', 'Rejected'].includes(task.status) && (
            <>
              {!isOverdue ? (
                <div className="space-y-3 pt-4 border-t border-white/10">
                  <Label className="font-orbitron text-[#FFBF10] text-xs tracking-[0.14em]">SUBMIT MISSION WORK</Label>
                  {task.status === 'Rejected' && (
                    <p className="text-red-300 text-xs font-orbitron mb-2">
                      <AlertCircle className="w-3 h-3 inline mr-1" />
                      Your previous submission was rejected.
                    </p>
                  )}

                  {/* Dynamic Submission Links */}
                  <div className="space-y-2">
                    {localSubmissionLinks.map((link: string, index: number) => (
                      <div key={index} className="flex gap-2">
                        <Input
                          placeholder={index === 0 ? "Paste link..." : "Additional link..."}
                          className={`${COSMIC_INPUT_CLS} text-xs h-10`}
                          value={link}
                          onChange={(e) => updateLocalSubmissionLink(index, e.target.value)}
                        />
                        {localSubmissionLinks.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeLocalSubmissionLink(index)}
                            className="rounded-lg text-red-400 hover:text-red-300 hover:bg-red-500/15"
                          >
                            ×
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>

                  <Button
                    onClick={async () => {
                      await updateStatus(task.id, 'Submitted', localSubmissionLinks);
                      setOpen(false);
                    }}
                    className="bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] font-orbitron font-extrabold tracking-[0.14em] text-xs rounded-lg w-full h-10 shadow-[0_0_20px_rgba(255,191,16,0.3)]"
                    disabled={!localSubmissionLinks || !localSubmissionLinks.some((link: string) => link.trim())}
                  >
                    SUBMIT
                  </Button>
                </div>
              ) : (
                <div className="pt-4 border-t border-red-500/30">
                  <div className="p-3 bg-red-950/50 border border-red-500/50 rounded-xl text-center">
                    <span className="text-red-400 font-orbitron text-xs font-bold flex items-center justify-center gap-2">
                      <AlertCircle className="w-4 h-4" /> MISSION FAILED
                    </span>
                    <p className="text-[10px] text-red-300 font-orbitron mt-1">DEADLINE EXCEEDED - SUBMISSION LOCKED</p>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Unsubmit Button (for Authorized Personal Assignee) */}
          {canPerformPersonalSubmission && task.status === 'Submitted' && (
            <div className="space-y-3 pt-4 border-t border-white/10">
              <Label className="font-orbitron text-[#FFBF10] text-xs tracking-[0.14em]">MISSION TRANSMITTED</Label>
              <div className="p-3 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl">
                <p className="text-[10px] text-amber-200 font-orbitron">
                  Your mission is currently under review by headquarters.
                </p>
              </div>
              <Button
                onClick={async () => {
                  await updateStatus(task.id, 'Pending');
                  setOpen(false);
                }}
                variant="outline"
                className="w-full border-[#FFBF10]/50 bg-[#FFBF10]/5 text-[#FFBF10] hover:bg-[#FFBF10]/15 rounded-lg font-orbitron text-xs"
              >
                ↩ UNSUBMIT MISSION
              </Button>
            </div>
          )}

          {/* Review Actions - show while any individual task is still Submitted */}
          {(task.status === 'Submitted' || task.individualTasks?.some((t) => t.status === 'Submitted')) && (
            <div className="space-y-3 pt-4 border-t border-white/10">
              <Label className="font-orbitron text-[#FFBF10] text-xs tracking-[0.14em]">PENDING APPROVAL</Label>

              {/* For grouped tasks, show each submitted member's work */}
              {task.individualTasks ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {task.individualTasks
                    .filter((t) => t.status === 'Submitted')
                    .map((individualTask) => (
                      <div key={individualTask.id} className="p-3 bg-[#02040A]/60 border border-[#FFBF10]/25 rounded-xl">
                        <div className="flex justify-between items-center mb-2">
                          <span className="text-[#FFBF10] font-orbitron text-xs font-bold">{individualTask.assignedTo?.name}</span>
                        </div>
                        <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/25 rounded-lg mb-2">
                          <span className="text-[10px] font-orbitron text-[#FFBF10] block mb-1">SUBMITTED WORK:</span>
                          {individualTask.submissionLink && individualTask.submissionLink.length > 0 ? (
                            <div className="space-y-1">
                              {individualTask.submissionLink.map((link: string, idx: number) => (
                                <a key={idx} href={link} target="_blank" className="text-xs text-blue-300 hover:underline break-all block">
                                  {link}
                                </a>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">No links provided</span>
                          )}
                        </div>
                        {canReview && <div className="space-y-2">
                          <div className="flex items-center gap-2 flex-wrap border-t border-[#FFBF10]/20 pt-2 mb-2">
                            <Label className="font-orbitron text-[10px] text-[#FFBF10]">REWARD HOURS:</Label>
                            <Input
                              type="number" step="0.5" min="0"
                              defaultValue={individualTask.taskHours || 0}
                              id={`review-hours-${individualTask.id}`}
                              className={`${COSMIC_INPUT_CLS} h-7 text-xs p-1 w-16 text-center`}
                            />
                            <Button
                              onClick={async () => {
                                const val = (document.getElementById(`review-hours-${individualTask.id}`) as HTMLInputElement)?.value;
                                await handleEditTask(individualTask.id, { taskHours: parseFloat(val || "0"), applyToAll: false });
                              }}
                              size="sm"
                              className="h-7 rounded-lg font-orbitron text-[10px] bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] font-bold border-0"
                            >
                              SAVE
                            </Button>
                          </div>
                          <Button
                            onClick={() => updateStatus(individualTask.id, 'Completed')}
                            size="sm"
                            className="w-full bg-emerald-600 hover:bg-emerald-500 rounded-lg font-orbitron text-xs text-white"
                          >
                            <CheckCircle2 className="w-3 h-3 mr-1" />
                            APPROVE
                          </Button>
                          <Button
                            onClick={() => updateStatus(individualTask.id, 'Rejected')}
                            variant="destructive"
                            size="sm"
                            className="w-full rounded-lg font-orbitron text-xs"
                          >
                            <XCircle className="w-3 h-3 mr-1" />
                            REJECT
                          </Button>
                        </div>}
                      </div>
                    ))}
                </div>
              ) : (
                // For non-grouped tasks (old tasks or single assignments)
                <>
                  <div className="p-3 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl mb-4">
                    <span className="text-[10px] font-orbitron text-[#FFBF10] block mb-1">SUBMITTED WORK:</span>
                    {task.submissionLink && task.submissionLink.length > 0 ? (
                      <div className="space-y-1">
                        {task.submissionLink.map((link: string, idx: number) => (
                          <a key={idx} href={link} target="_blank" className="text-sm text-blue-300 hover:underline break-all block">
                            {link}
                          </a>
                        ))}
                      </div>
                    ) : (
                      <a href={task.submissionLink?.[0]} target="_blank" className="text-sm text-blue-300 hover:underline break-all">
                        {task.submissionLink}
                      </a>
                    )}
                  </div>
                  {canReview && <div className="grid grid-cols-2 gap-4">
                    <Button
                      onClick={() => updateStatus(task.id, 'Rejected')}
                      variant="destructive"
                      className="rounded-lg font-orbitron text-xs"
                    >
                      <XCircle className="w-4 h-4 mr-2" />
                      REJECT
                    </Button>
                    <Button
                      onClick={() => updateStatus(task.id, 'Completed')}
                      className="bg-emerald-600 hover:bg-emerald-500 rounded-lg font-orbitron text-xs text-white"
                    >
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      APPROVE
                    </Button>
                  </div>}
                </>
              )}
            </div>
          )}

          {/* Show Completed Work for Heads — show as soon as ANY individual member is approved */}
          {(isHeadView || canCreate) && task.individualTasks && task.individualTasks.some((t) => t.status === 'Completed') && (
            <div className="space-y-3 pt-4 border-t border-white/10">
              <Label className="font-orbitron text-emerald-300 text-xs tracking-[0.14em]">COMPLETED WORK</Label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {task.individualTasks
                  .filter((t) => t.status === 'Completed')
                  .map((individualTask) => (
                    <div key={individualTask.id} className="p-3 bg-[#02040A]/60 border border-emerald-400/25 rounded-xl">
                      <div className="flex justify-between items-center mb-2">
                        <span className="text-emerald-300 font-orbitron text-xs font-bold">{individualTask.assignedTo?.name}</span>
                      </div>
                      <div className="p-2.5 bg-emerald-500/10 border border-emerald-400/25 rounded-lg">
                        <span className="text-[10px] font-orbitron text-emerald-300 block mb-1">SUBMITTED WORK:</span>
                        {individualTask.submissionLink && individualTask.submissionLink.length > 0 ? (
                          <div className="space-y-1">
                            {individualTask.submissionLink.map((link: string, idx: number) => (
                              <a key={idx} href={link} target="_blank" className="text-xs text-blue-300 hover:underline break-all block">
                                {link}
                              </a>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No links provided</span>
                        )}
                      </div>
                      {canEditReward && <div className="mt-3 border-t border-emerald-400/20 pt-2 flex items-center gap-2 flex-wrap">
                        <Label className="font-orbitron text-[10px] text-[#FFBF10] whitespace-nowrap">REWARD HOURS:</Label>
                        <Input
                          type="number" step="0.5" min="0"
                          defaultValue={individualTask.taskHours || 0}
                          id={`comp-review-hours-${individualTask.id}`}
                          className={`${COSMIC_INPUT_CLS} h-7 text-xs p-1 w-16 text-center`}
                        />
                        <Button
                          onClick={async () => {
                            const val = (document.getElementById(`comp-review-hours-${individualTask.id}`) as HTMLInputElement)?.value;
                            await handleEditTask(individualTask.id, { taskHours: parseFloat(val || "0"), applyToAll: false });
                          }}
                          variant="outline"
                          size="sm"
                          className="h-7 rounded-lg font-orbitron text-[10px] bg-emerald-600 hover:bg-emerald-500 text-white border-0"
                        >
                          SAVE
                        </Button>
                      </div>}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {!isDepartmentSupervisionCard && isStrictMember && isPersonalAssignee && task.status === 'Completed' && (
            <div className="p-3.5 bg-emerald-500/15 border border-emerald-400/50 text-center rounded-xl">
              <span className="text-emerald-300 font-orbitron text-xs font-bold flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> MISSION COMPLETED
              </span>
              <p className="text-[10px] text-emerald-200 font-orbitron mt-1">HOURS AWARDED</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
});
