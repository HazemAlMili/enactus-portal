"use client";

import { useState, useEffect, useMemo, useCallback } from 'react';
import { apiError } from '@/lib/apiError';
import { departments as currentDepartments, canonicalDepartment } from '@/lib/departments';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import type { User, Task, TaskUpdates } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Users, CheckSquare, Building, AlertTriangle, Edit3, Trash2 } from 'lucide-react';
import { useNotification } from '@/components/ui/notification';
import MemberHistoryModal from '@/components/modals/MemberHistoryModal';
import {
  effectiveTeamLeaderDepartments,
  isEffectiveHRCoordinator,
  isEffectiveHRTeamLeader,
  isHRCoordinatorTarget,
  isHRLeadership,
  isRestrictedLegacyHR,
  isRetiredDirector,
  resolveCoordinatorDepartment,
} from '@/lib/hrIdentity';
import { cn } from '@/lib/utils';
import { formatMinutesToPseudoDecimal } from '@/lib/timeUtils';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';
import DepartmentsLoading from './loading';

// Force dynamic rendering - disable Next.js caching
export const dynamic = 'force-dynamic';

export default function DepartmentsPage() {
  const router = useRouter();
  const { showNotification } = useNotification();
  const [users, setUsers] = useState<User[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activeTab, setActiveTab] = useState<'members' | 'missions'>('members');
  const [selectedDept, setSelectedDept] = useState<string>('All');
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedTeam, setSelectedTeam] = useState<string>('All');

  const SUB_TEAMS: Record<string, string[]> = {
    'IT': ['Frontend'],
    'Multi-Media': ['Graphics', 'Photography'],
    'Presentation': ['Presentation', 'Script Writing'],
  };

  // Edit task state
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [deleteTaskId, setDeleteTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editResources, setEditResources] = useState('');

  // Member history state
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  useEffect(() => {
    const storedUser = sessionStorage.getItem('user');
    if (storedUser) {
        const u = JSON.parse(storedUser);
        setUser(u);
        
        const isHRHead = isHRLeadership(u);
        const isTeamLeader = !isHRHead && isEffectiveHRTeamLeader(u);
        const isHRCoordinator = !isHRHead && !isTeamLeader && isEffectiveHRCoordinator(u);
        const isRestrictedHR = isRestrictedLegacyHR(u);
        const isGuest = u.role === 'guest';
        
        if (isRetiredDirector(u) || isRestrictedHR || (!['Head', 'Vice Head', 'General President', 'Vice President', 'super_admin'].includes(u.role) && !isHRCoordinator && !isTeamLeader && !isGuest)) {
            router.push('/dashboard');
            return;
        }

        // Lock departments for heads/coordinators
        if (['Head', 'Vice Head'].includes(u.role) && u.department) {
            setSelectedDept(u.department);
        } else if (isHRCoordinator) {
            const coordDept = resolveCoordinatorDepartment(u) || u.responsibleDepartments?.[0];
            if (coordDept) setSelectedDept(coordDept);
        }
    } else {
        router.push('/');
        return;
    }
    fetchUsers();
    fetchTasks();
  }, [router]);

  useEffect(() => {
    setSelectedTeam('All');
  }, [selectedDept]);

  const isHRHead = isHRLeadership(user);
  const isTeamLeader = !isHRHead && isEffectiveHRTeamLeader(user);
  const isHRCoordinator = !isHRHead && !isTeamLeader && isEffectiveHRCoordinator(user);
  const isRestrictedHR = isRestrictedLegacyHR(user);
  const tlEffectiveDepartments = useMemo(
    () => (isTeamLeader
      ? effectiveTeamLeaderDepartments(user?.responsibleDepartments).filter(department => currentDepartments.includes(department))
      : []),
    [isTeamLeader, user?.responsibleDepartments]
  );
  const isHead = user && ['Head', 'Vice Head'].includes(user.role);
  const headDepartments = isHead ? [...new Set([user?.department, ...(isHRHead ? [] : user?.responsibleDepartments || [])])] : [];
  const resolvedCoordDept = isHRCoordinator ? resolveCoordinatorDepartment(user) : null;
  const coordinatorDepartments = isHRCoordinator ? (resolvedCoordDept ? [resolvedCoordDept] : user?.responsibleDepartments || []) : [];
  // Revision 03: HR Team Leaders and HR Coordinators have observation-only access to supervised Department Missions.
  // Non-Mission permissions (member history, hours, warnings, recruitment) remain unchanged.
  const missionViewOnly =
    ['General President', 'Vice President', 'super_admin'].includes(user?.role || '') ||
    isTeamLeader ||
    isHRCoordinator ||
    isRestrictedHR;
  const canManage =
    !!user &&
    !missionViewOnly &&
    user.role !== 'Member' &&
    user.role !== 'guest' &&
    user.role !== 'HR';
  const isLocked = isRestrictedHR || (!isHRHead && isHead && headDepartments.length === 1) || (isHRCoordinator && coordinatorDepartments.length <= 1);
  
  // Expanded Access: HR leadership, Team Leaders, Coordinators, Heads, Vices, Board, and Super Admin observer (never R7 or retired Directors)
  const canViewHistory = Boolean(user && !isRetiredDirector(user) && !isRestrictedHR && (
    ['General President', 'Vice President', 'super_admin', 'Head', 'Vice Head'].includes(user.role) ||
    isTeamLeader ||
    isHRCoordinator
  ));

  const fetchUsers = async () => {
    try {
      const { data } = await api.get('/users');
      setUsers(data);
    } catch (error) {
      console.error("Failed to fetch guild data", error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchTasks = async () => {
    try {
      // view=responsible: HR Coordinators/TLs see their responsible dept tasks (not HR dept tasks)
      const { data } = await api.get('/tasks?view=responsible');
      setTasks(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to fetch tasks", error);
    }
  };

  const handleEditTask = async (taskId: string, specificTask?: { taskHours: number, applyToAll: boolean }) => {
    if (!specificTask && (!editTitle.trim() || !editDescription.trim())) return;
    try {
      let updates: TaskUpdates = {};
      
      if (specificTask) {
         updates = { taskHours: specificTask.taskHours, applyToAll: specificTask.applyToAll };
      } else {
         updates = { title: editTitle, description: editDescription, resourcesLink: editResources.split(/\r?\n/).map(link => link.trim()).filter(Boolean), applyToAll: true };
         if (editDeadline) updates.deadline = editDeadline;
         if (editHours) updates.taskHours = parseFloat(editHours);
      }
      
      await api.put(`/tasks/${taskId}/edit`, updates);
      fetchTasks();
      if (!specificTask) setIsEditOpen(false);
      showNotification('Mission updated successfully!', 'success');
    } catch (caught) {
      const error = apiError(caught);
      console.error(error);
      showNotification(error.response?.data?.message || 'Failed to edit mission.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTaskId) return;
    try {
      await api.delete(`/tasks/${deleteTaskId}`);
      fetchTasks();
      setDeleteTaskId(null);
      showNotification('Task deleted successfully!', 'success');
    } catch (caught) {
      const error = apiError(caught);
      console.error(error);
      showNotification(error.response?.data?.message || 'Failed to delete task.', 'error');
    }
  };

  const openEdit = (task: Task) => {
    setSelectedTask(task);
    setEditTitle(task.title || '');
    setEditDescription(task.description);
    setEditDeadline(task.deadline ? new Date(task.deadline).toISOString().split('T')[0] : '');
    setEditHours(task.taskHours?.toString() || '');
    setEditResources(Array.isArray(task.resourcesLink) ? task.resourcesLink.join('\n') : task.resourcesLink || '');
    setIsEditOpen(true);
  };

  // ⚡ MEMOIZED
  const groupedUsers = useMemo(() => {
    const groups = users
      .filter((u: User) => u.role === 'Member')
      .reduce((acc: Record<string, User[]>, u: User) => {
        const dept = canonicalDepartment(u.department || 'Unassigned');
        if (!acc[dept]) acc[dept] = [];
        acc[dept].push(u);
        return acc;
      }, {});

    // Sort each department's members by hoursApproved descending
    Object.keys(groups).forEach(dept => {
      groups[dept].sort((a, b) => (b.hoursApproved || 0) - (a.hoursApproved || 0));
    });

    return groups;
  }, [users]);

  const groupedTasks = useMemo(() => {
    // First, group duplicate tasks by taskGroupId || id
    const grouped = new Map<string, Task>();
    
    tasks.forEach(task => {
        const groupId = task.taskGroupId || task.id;
        if (!grouped.has(groupId)) {
            grouped.set(groupId, {
               ...task,
               assignedToList: task.assignedTo ? [task.assignedTo] : [],
               individualTasks: [task],
               statusCounts: {
                 [task.status]: 1,
                 Submitted: task.status === 'Submitted' ? 1 : 0,
                 Completed: task.status === 'Completed' ? 1 : 0,
                 Rejected: task.status === 'Rejected' ? 1 : 0,
                 Pending: task.status === 'Pending' ? 1 : 0
               }
            });
        } else {
            const existing = grouped.get(groupId)!;
            if (task.assignedTo) existing.assignedToList?.push(task.assignedTo);
            existing.individualTasks?.push(task);
            if (existing.statusCounts) {
              existing.statusCounts[task.status] = (existing.statusCounts[task.status] || 0) + 1;
              const total = existing.individualTasks?.length || 1;
              const subs = existing.statusCounts['Submitted'] || 0;
              const comps = existing.statusCounts['Completed'] || 0;
              const rejs = existing.statusCounts['Rejected'] || 0;

              if (comps === total) existing.status = 'Completed';
              else if (rejs === total) existing.status = 'Rejected';
              else if (subs > 0 || comps > 0) existing.status = 'Submitted';
              else existing.status = 'Pending';
            }
        }
    });

    // Sub-group by department
    return Array.from(grouped.values()).reduce((acc: Record<string, Task[]>, t: Task) => {
      const dept = canonicalDepartment(t.department || 'General');
      if (!acc[dept]) acc[dept] = [];
      acc[dept].push(t);
      return acc;
    }, {});
  }, [tasks]);

  useEffect(() => {
    if (selectedTask) {
        let found = false;
        for (const deptTasks of Object.values(groupedTasks)) {
            const match = deptTasks.find(t => (t.taskGroupId && t.taskGroupId === selectedTask.taskGroupId) || t.id === selectedTask.id);
            if (match) {
                if (match !== selectedTask) setSelectedTask(match);
                found = true;
                break;
            }
        }
        if (!found) setSelectedTask(null);
    }
  }, [groupedTasks, selectedTask]);

  const displayedUserGroups = useMemo(() => {
    let baseGroups = selectedDept === 'All'
      ? groupedUsers
      : { [selectedDept]: groupedUsers[selectedDept] || [] };

    // Apply TL department filtering only when non-HR responsibleDepartments is non-empty so
    // backend self-fallback records remain visible when no valid non-HR departments are assigned.
    if (selectedDept === 'All' && isTeamLeader && tlEffectiveDepartments.length > 0) {
      const allowedDepts = new Set(tlEffectiveDepartments);
      if (allowedDepts.size > 0) {
        const scopedGroups: Record<string, User[]> = {};
        Object.entries(baseGroups).forEach(([dept, members]) => {
          if (allowedDepts.has(dept)) {
            scopedGroups[dept] = members;
          }
        });
        baseGroups = scopedGroups;
      }
    }

    if (selectedTeam === 'All') return baseGroups;

    const filtered: Record<string, User[]> = {};
    Object.entries(baseGroups).forEach(([dept, members]) => {
      filtered[dept] = members.filter(m => m.team === selectedTeam);
    });
    return filtered;
  }, [selectedDept, groupedUsers, selectedTeam, isTeamLeader, tlEffectiveDepartments]);

  const displayedTaskGroups = useMemo(() => {
    let baseGroups = selectedDept === 'All'
      ? groupedTasks
      : { [selectedDept]: groupedTasks[selectedDept] || [] };

    if (selectedDept === 'All' && isTeamLeader && tlEffectiveDepartments.length > 0) {
      const allowedDepts = new Set(tlEffectiveDepartments);
      if (allowedDepts.size > 0) {
        const scopedGroups: Record<string, Task[]> = {};
        Object.entries(baseGroups).forEach(([dept, tasks]) => {
          if (allowedDepts.has(dept)) {
            scopedGroups[dept] = tasks;
          }
        });
        baseGroups = scopedGroups;
      }
    }

    if (selectedTeam === 'All') return baseGroups;

    const filtered: Record<string, Task[]> = {};
    Object.entries(baseGroups).forEach(([dept, tasks]) => {
        // Only include tasks for the selected team
        filtered[dept] = tasks.filter(t => t.team === selectedTeam);
    });
    return filtered;
  }, [selectedDept, groupedTasks, selectedTeam, isTeamLeader, tlEffectiveDepartments]);

  const hasDisplayedUsers = useMemo(() => {
    return Object.values(displayedUserGroups).some(members => members && members.length > 0);
  }, [displayedUserGroups]);

  // Total mission count for the CURRENTLY FILTERED view
  const displayedMissionCount = useMemo(() => {
    return Object.values(displayedTaskGroups).reduce((sum, deptTasks) => sum + (deptTasks?.length || 0), 0);
  }, [displayedTaskGroups]);

  let allDepartments = currentDepartments;
  if (isTeamLeader) {
    allDepartments = tlEffectiveDepartments;
  }

  const getStatusColor = useCallback((status: string) => {
    switch (status) {
      case 'Pending': return 'border-[#FFBF10]/50 text-[#FFBF10] bg-[#FFBF10]/10';
      case 'Submitted': return 'border-blue-400/50 text-blue-300 bg-blue-500/10';
      case 'Completed': return 'border-emerald-400/50 text-emerald-300 bg-emerald-500/10';
      case 'Rejected': return 'border-red-400/50 text-red-300 bg-red-500/10';
      default: return 'border-slate-500/50 text-slate-400';
    }
  }, []);

  if (isLoading) {
    return <DepartmentsLoading />;
  }

  return (
    <div className="space-y-8 w-full max-w-full overflow-hidden p-1">
      {/* Page Header */}
      <div className={`${COSMIC_CLASSES.card} flex flex-col md:flex-row justify-between items-start md:items-center gap-5 p-5 sm:p-6`}>
        <div className={COSMIC_CLASSES.cardSpecular} />
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0 shadow-[0_0_16px_rgba(255,191,16,0.16)]">
            <Building className="w-5 h-5 sm:w-6 sm:h-6 text-[#FFBF10]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-orbitron text-xl sm:text-2xl md:text-3xl font-extrabold tracking-[0.16em] text-white uppercase drop-shadow-[0_0_18px_rgba(255,255,255,0.28)] truncate">
              SECTOR HUB
            </h2>
            <p className="font-orbitron text-[10px] sm:text-xs tracking-[0.14em] text-[#FFBF10] font-semibold uppercase mt-1 drop-shadow-[0_0_8px_rgba(255,191,16,0.35)]">
              VIEW ACTIVE CREW MEMBERS AND DEPARTMENT MISSIONS
            </p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto">
          {/* Department Filter */}
          {!isLocked && (
            <div className="w-full sm:w-52 shrink-0">
              <Select value={selectedDept} onValueChange={setSelectedDept}>
                <SelectTrigger className="rounded-lg border-[#FFBF10]/35 hover:border-[#FFBF10]/70 bg-[#060B19]/90 text-xs font-orbitron tracking-[0.12em] text-white h-10 w-full focus:ring-1 focus:ring-[#FFBF10] focus:border-[#FFBF10] shadow-[0_0_14px_rgba(255,191,16,0.08)] transition-all">
                  <SelectValue placeholder="FILTER SECTOR" />
                </SelectTrigger>
                <SelectContent className="rounded-xl backdrop-blur-2xl bg-[#0B1638]/95 border-[#FFBF10]/40 text-white shadow-[0_12px_40px_rgba(2,4,10,0.9)]">
                  {(isHRHead || user?.role === 'General President' || user?.role === 'Vice President' || isTeamLeader || user?.role === 'super_admin') && (
                    <SelectItem value="All" className="font-orbitron text-xs tracking-[0.1em] text-slate-200 focus:bg-[#0F1E4A] focus:text-[#FFBF10] cursor-pointer rounded-lg">
                      ALL SECTORS
                    </SelectItem>
                  )}
                  {allDepartments.filter(dept => isHead && !isHRHead ? headDepartments.includes(dept) : isHRCoordinator ? coordinatorDepartments.includes(dept) : true).map(dept => {
                    const shortName = ({
                      'Organization': 'ORG', 'Marketing': 'MKT',
                      'Multi-Media': 'MM', 'Presentation': 'PRES'
                    } as Record<string, string>)[dept] || dept;
                    return (
                      <SelectItem key={dept} value={dept} className="font-orbitron text-xs tracking-[0.1em] text-slate-200 focus:bg-[#0F1E4A] focus:text-[#FFBF10] cursor-pointer rounded-lg">
                        {shortName} SECTOR
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Team Filter (Sub-teams) */}
          {selectedDept !== 'All' && SUB_TEAMS[selectedDept] && (
            <div className="w-full sm:w-48 shrink-0">
              {selectedDept === 'IT' && SUB_TEAMS.IT.length === 1 ? (
                <div
                  data-testid="it-single-team-indicator"
                  aria-label="Active team: Frontend"
                  className="rounded-lg border border-[#FFBF10]/40 bg-[#060B19]/90 text-[#FFBF10] text-xs font-orbitron tracking-[0.12em] h-10 w-full px-3 flex items-center justify-between select-none"
                >
                  <span className="text-[10px] text-slate-400">TEAM</span>
                  <span>{SUB_TEAMS.IT[0].toUpperCase()}</span>
                </div>
              ) : (
                <Select value={selectedTeam} onValueChange={setSelectedTeam}>
                  <SelectTrigger className="rounded-lg border-blue-400/40 hover:border-[#FFBF10]/70 bg-[#060B19]/90 text-xs font-orbitron tracking-[0.12em] text-white h-10 w-full focus:ring-1 focus:ring-[#FFBF10] focus:border-[#FFBF10] transition-all">
                    <SelectValue placeholder="FILTER TEAM" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl backdrop-blur-2xl bg-[#0B1638]/95 border-[#FFBF10]/40 text-white shadow-[0_12px_40px_rgba(2,4,10,0.9)]">
                    <SelectItem value="All" className="font-orbitron text-xs tracking-[0.1em] text-slate-200 focus:bg-[#0F1E4A] focus:text-[#FFBF10] cursor-pointer rounded-lg">
                      ALL TEAMS
                    </SelectItem>
                    {SUB_TEAMS[selectedDept].map(team => (
                      <SelectItem key={team} value={team} className="font-orbitron text-xs tracking-[0.1em] text-slate-200 focus:bg-[#0F1E4A] focus:text-[#FFBF10] cursor-pointer rounded-lg">
                        {team.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap gap-3 px-1">
        <Button
          onClick={() => setActiveTab('members')}
          variant="ghost"
          className={cn(
            "rounded-lg font-orbitron text-xs tracking-[0.14em] uppercase gap-2 h-10 px-5 transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10]",
            activeTab === 'members'
              ? "bg-[#0F1E4A]/90 hover:bg-[#0F1E4A] border border-[#FFBF10] text-[#FFBF10] hover:text-[#FFBF10] shadow-[0_0_18px_rgba(255,191,16,0.22)] font-bold"
              : "bg-[#0B1638]/65 hover:bg-[#0F1E4A]/75 border border-white/15 hover:border-[#FFBF10]/55 text-slate-300 hover:text-[#FFBF10]"
          )}
        >
          <Users className="h-4 w-4" />
          CREW MEMBERS
        </Button>
        {/* Missions tab: Accessible to all who can manage (includes Heads) */}
        {((user?.role !== 'Member' && !isRestrictedHR) || isHRCoordinator || isTeamLeader) && (
          <Button
            onClick={() => setActiveTab('missions')}
            variant="ghost"
            className={cn(
              "rounded-lg font-orbitron text-xs tracking-[0.14em] uppercase gap-2 h-10 px-5 transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10]",
              activeTab === 'missions'
                ? "bg-[#0F1E4A]/90 hover:bg-[#0F1E4A] border border-[#FFBF10] text-[#FFBF10] hover:text-[#FFBF10] shadow-[0_0_18px_rgba(255,191,16,0.22)] font-bold"
                : "bg-[#0B1638]/65 hover:bg-[#0F1E4A]/75 border border-white/15 hover:border-[#FFBF10]/55 text-slate-300 hover:text-[#FFBF10]"
            )}
          >
            <CheckSquare className="h-4 w-4" />
            MISSIONS
            {displayedMissionCount > 0 && (
              <span className={cn(
                "px-2 py-0.5 rounded-full text-[10px] font-bold ml-1",
                activeTab === 'missions'
                  ? "bg-[#FFBF10] text-[#02040A]"
                  : "bg-[#FFBF10]/20 text-[#FFBF10] border border-[#FFBF10]/40"
              )}>
                {displayedMissionCount}
              </span>
            )}
          </Button>
        )}
      </div>

      {/* ═══════════ AGENTS TAB ═══════════ */}
      {activeTab === 'members' && (
        <div className="space-y-8 pb-8">
          {!hasDisplayedUsers && (
            <div className={`${COSMIC_CLASSES.card} p-12 text-center`}>
              <div className={COSMIC_CLASSES.cardSpecular} />
              <p className="text-slate-300/75 font-orbitron text-xs sm:text-sm tracking-[0.16em] uppercase">
                NO SECTOR DATA ACCESSIBLE...
              </p>
            </div>
          )}
          {Object.entries(displayedUserGroups).map(([dept, members]) => {
            if (!members || members.length === 0) return null;
            return (
              <div key={dept} className="space-y-4">
                <div className="flex flex-wrap items-center gap-4">
                  <Badge className="inline-flex items-center gap-2 backdrop-blur-xl bg-[#0B1638]/80 border border-[#FFBF10]/45 shadow-[0_0_18px_rgba(255,191,16,0.16)] px-4 py-1.5 rounded-lg font-orbitron text-sm sm:text-base font-bold tracking-[0.16em] text-[#FFBF10] uppercase whitespace-nowrap hover:bg-[#0B1638]/80">
                    <span className="w-2 h-2 rounded-full bg-[#FFBF10] shadow-[0_0_8px_#FFBF10]" />
                    {dept} SECTOR
                  </Badge>
                  <div className="h-[1px] bg-gradient-to-r from-[#FFBF10]/45 via-blue-400/25 to-transparent flex-1 min-w-[50px]" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {members.map(member => (
                    <Card
                      key={member.id}
                      className="relative backdrop-blur-2xl bg-[#0B1638]/70 border border-[#FFBF10]/25 hover:border-[#FFBF10]/65 shadow-[0_0_40px_rgba(15,30,74,0.85)] hover:shadow-[0_0_40px_rgba(15,30,74,0.95),0_0_20px_rgba(255,191,16,0.16)] rounded-2xl overflow-hidden transition-all duration-300 group py-0"
                    >
                      <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-[#FFBF10]/55 to-transparent opacity-60 group-hover:opacity-100 transition-opacity pointer-events-none" />
                      <div className="flex flex-row items-center p-4 sm:p-5 gap-4">
                        {/* Status Indicator Bar */}
                        <div className="w-1 self-stretch bg-[#FFBF10]/35 rounded-full group-hover:bg-[#FFBF10] group-hover:shadow-[0_0_10px_rgba(255,191,16,0.6)] transition-all" />
                        
                        {/* Name & Role Section */}
                        <div className="flex-1 min-w-0">
                          <CardTitle 
                            className={cn(
                              "text-xs sm:text-sm font-bold text-white font-orbitron tracking-[0.08em] break-words leading-relaxed",
                              (canViewHistory && (!isHRHead || member.department === 'HR') && (!isTeamLeader || (member.id !== user?.id && member.department !== 'HR' && !isHRCoordinatorTarget(member)))) && "hover:text-[#FFBF10] cursor-pointer transition-colors"
                            )}
                            onClick={() => {
                              if (canViewHistory && (!isHRHead || member.department === 'HR') && (!isTeamLeader || (member.id !== user?.id && member.department !== 'HR' && !isHRCoordinatorTarget(member)))) {
                                setSelectedMember(member.id);
                                setIsHistoryOpen(true);
                              }
                            }}
                          >
                            {member.name}
                          </CardTitle>
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            <span className="text-[10px] bg-[#060B19]/85 border border-white/15 px-2.5 py-0.5 rounded-md text-slate-300 font-orbitron tracking-[0.08em] uppercase">
                              {member.role}
                            </span>
                            {member.department === 'HR' && (
                              member.position === 'Team Leader' ? (
                                <Badge className="bg-[#FFBF10]/15 text-[#FFBF10] border border-[#FFBF10]/40 rounded-md font-orbitron text-[9px] h-5 px-2 uppercase hover:bg-[#FFBF10]/15">TL</Badge>
                              ) : (
                                <Badge variant="outline" className="border-blue-400/35 text-blue-300 rounded-md font-orbitron text-[9px] h-5 px-2 uppercase bg-blue-500/10">MB</Badge>
                              )
                            )}
                          </div>
                        </div>

                        {/* Hours Section (Right side) */}
                        <div className="flex flex-col items-center justify-center pl-4 border-l border-white/10 min-w-[85px]">
                          <span className="text-[9px] text-slate-400 font-orbitron tracking-[0.18em] uppercase mb-1">HOURS</span>
                          <span className="text-xl sm:text-2xl text-[#FFBF10] font-orbitron font-extrabold drop-shadow-[0_0_12px_rgba(255,191,16,0.35)]">
                            {member.hoursApproved === undefined ? '—' : formatMinutesToPseudoDecimal(member.hoursApproved)}
                          </span>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ═══════════ MISSIONS TAB ═══════════ */}
      {activeTab === 'missions' && (
        <div className="space-y-6 pb-8">
          {displayedMissionCount === 0 && (
            <div className={`${COSMIC_CLASSES.card} p-12 text-center`}>
              <div className={COSMIC_CLASSES.cardSpecular} />
              <p className="text-slate-300/75 font-orbitron text-xs sm:text-sm tracking-[0.16em] uppercase">
                NO MISSIONS FOUND FOR YOUR DEPARTMENTS...
              </p>
            </div>
          )}
          {Object.entries(displayedTaskGroups).map(([dept, deptTasks]) => {
            if (!deptTasks || deptTasks.length === 0) return null;
            return (
              <div key={dept} className="space-y-4">
                {/* Dept Header */}
                <div className="flex flex-wrap items-center gap-4">
                  <Badge className="inline-flex items-center gap-2 backdrop-blur-xl bg-[#0B1638]/80 border border-[#FFBF10]/45 shadow-[0_0_18px_rgba(255,191,16,0.16)] px-4 py-1.5 rounded-lg font-orbitron text-sm sm:text-base font-bold tracking-[0.16em] text-[#FFBF10] uppercase whitespace-nowrap hover:bg-[#0B1638]/80">
                    <span className="w-2 h-2 rounded-full bg-[#FFBF10] shadow-[0_0_8px_#FFBF10]" />
                    {dept} MISSIONS
                  </Badge>
                  <div className="h-[1px] bg-gradient-to-r from-[#FFBF10]/45 via-blue-400/25 to-transparent flex-1 min-w-[50px]" />
                  <span className="font-orbitron text-[10px] sm:text-xs tracking-[0.14em] text-slate-300 bg-[#060B19]/80 border border-white/15 px-3 py-1 rounded-lg uppercase">
                    {deptTasks.length} MISSION{deptTasks.length !== 1 ? 'S' : ''}
                  </span>
                </div>

                {/* Task Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {deptTasks.map(task => {
                    const isOverdue = task.deadline && new Date(task.deadline) < new Date() && task.status !== 'Completed';
                    return (
                      <Card
                        key={task.id}
                        className={cn(
                          "relative backdrop-blur-2xl bg-[#0B1638]/70 border rounded-2xl overflow-hidden min-w-0 transition-all duration-300 shadow-[0_0_40px_rgba(15,30,74,0.85)] py-0",
                          isOverdue
                            ? "border-red-500/50 hover:border-red-400/80 shadow-[0_0_24px_rgba(239,68,68,0.18)]"
                            : "border-[#FFBF10]/25 hover:border-[#FFBF10]/60"
                        )}
                      >
                        <div className={cn(
                          "absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent to-transparent pointer-events-none",
                          isOverdue ? "via-red-400/70" : "via-[#FFBF10]/60"
                        )} />
                        <CardHeader className="p-4 sm:p-5 pb-3 space-y-2.5">
                          <div className="flex justify-between items-start gap-2.5">
                            <CardTitle className="text-sm font-bold text-white font-orbitron tracking-[0.06em] leading-snug flex-1">
                              {task.title}
                            </CardTitle>
                            <Badge variant="outline" className={cn("rounded-md font-orbitron text-[9px] tracking-[0.08em] shrink-0 px-2 py-0.5 uppercase", getStatusColor(task.status))}>
                              {task.status.toUpperCase()}
                            </Badge>
                          </div>

                          <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">{task.description}</p>

                          <div className="flex flex-wrap gap-3 text-[10px] font-orbitron tracking-[0.08em]">
                            {task.taskHours && user?.role !== 'Member' && (
                              <span className="text-[#FFBF10] font-semibold">💎 {task.taskHours}h</span>
                            )}
                            {task.deadline && (
                              <span className={isOverdue ? 'text-red-400 font-semibold' : 'text-slate-400'}>
                                ⏰ {new Date(task.deadline).toLocaleDateString()}
                                {isOverdue && ' (OVERDUE)'}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-col gap-1.5 mt-2 border-t border-white/10 pt-2.5">
                            {/* Pending State */}
                            {task.status === 'Pending' && (
                              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-500/10 border border-blue-400/30 rounded-lg">
                                <span className="text-blue-300 font-orbitron font-bold tracking-[0.08em] text-[9px] uppercase">Assigned To:</span>
                                <span className="text-blue-100 font-semibold text-[10px] break-all leading-snug">
                                  {task.assignedToList && task.assignedToList.length > 1
                                    ? `ALL DEPT MEMBERS (${task.assignedToList.length})`
                                    : task.assignedTo?.name || '—'}
                                </span>
                              </div>
                            )}

                            {/* Submitted State */}
                            {task.status === 'Submitted' && task.statusCounts && (
                              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#FFBF10]/10 border border-[#FFBF10]/35 rounded-lg">
                                <span className="text-[#FFBF10] font-orbitron font-bold tracking-[0.08em] text-[9px] uppercase">Submissions:</span>
                                <span className="text-amber-100 font-semibold text-[10px] break-all leading-snug">
                                  {task.statusCounts.Submitted} / {task.assignedToList?.length || 1}
                                  {task.individualTasks && ` (${task.individualTasks.filter(t => t.status === 'Submitted').map(t => t.assignedTo?.name).join(', ')})`}
                                </span>
                              </div>
                            )}

                            {/* Rejected State */}
                            {task.status === 'Rejected' && (
                              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-red-950/40 border border-red-500/40 rounded-lg">
                                <span className="text-red-300 font-orbitron font-bold tracking-[0.08em] text-[9px] uppercase">Rejected:</span>
                                <span className="text-red-100 font-semibold text-[10px] break-all leading-snug">
                                  {task.individualTasks 
                                    ? task.individualTasks.filter(t => t.status === 'Rejected').map(t => t.assignedTo?.name).join(', ')
                                    : task.assignedTo?.name || '—'}
                                </span>
                              </div>
                            )}

                            {/* Completed State */}
                            {task.status === 'Completed' && (
                              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-950/40 border border-emerald-500/40 rounded-lg">
                                <span className="text-emerald-300 font-orbitron font-bold tracking-[0.08em] text-[9px] uppercase">Completed By:</span>
                                <span className="text-emerald-100 font-semibold text-[10px] break-all leading-snug">
                                  {task.individualTasks
                                    ? task.individualTasks.filter(t => t.status === 'Completed').map(t => t.assignedTo?.name).join(', ')
                                    : task.assignedTo?.name || '—'}
                                </span>
                              </div>
                            )}

                            <div className="text-[10px] font-orbitron tracking-[0.08em] text-slate-400 mt-1">
                              <span className="text-[#FFBF10] font-semibold">ISSUED BY: </span>
                              {task.assignedBy?.name || '—'}
                            </div>
                          </div>
                        </CardHeader>

                        {/* Edit / Delete — only for canManage users */}
                        {canManage && (!isHRHead || task.department === 'HR') && (
                          <CardContent className="p-4 sm:p-5 pt-0">
                            <div className="flex gap-2 border-t border-white/10 pt-3">
                              <Button
                                onClick={() => openEdit(task)}
                                variant="outline"
                                size="sm"
                                className="flex-1 rounded-lg font-orbitron font-bold text-[11px] tracking-[0.1em] border-blue-400/40 bg-blue-500/10 text-blue-200 hover:bg-blue-500/20 hover:border-blue-400/70 hover:text-white transition-all gap-1.5"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                EDIT
                              </Button>
                              <Button
                                onClick={() => setDeleteTaskId(task.id)}
                                variant="outline"
                                size="sm"
                                className="flex-1 rounded-lg font-orbitron font-bold text-[11px] tracking-[0.1em] border-red-500/40 bg-red-950/50 text-red-200 hover:bg-red-900/70 hover:border-red-400/70 hover:text-white transition-all gap-1.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                DELETE
                              </Button>
                            </div>
                          </CardContent>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ═══════════ EDIT TASK MODAL ═══════════ */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="backdrop-blur-2xl bg-[#0B1638]/95 border border-[#FFBF10]/40 rounded-2xl max-w-lg shadow-[0_0_60px_rgba(2,4,10,0.95),0_0_25px_rgba(255,191,16,0.16)] text-white p-6 overflow-hidden">
          <div className={COSMIC_CLASSES.cardSpecular} />
          <DialogHeader className="pb-2 border-b border-[#FFBF10]/20">
            <DialogTitle className="font-orbitron font-bold tracking-[0.14em] text-[#FFBF10] text-sm uppercase flex items-center gap-2">
              <Edit3 className="w-4 h-4 text-[#FFBF10]" />
              EDIT MISSION
            </DialogTitle>
            <DialogDescription className="sr-only">Update the selected Mission details and reward.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-slate-200 uppercase">MISSION TITLE</Label>
              <Input
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                className="bg-[#060B19]/90 border border-white/15 focus:border-[#FFBF10] text-white placeholder:text-slate-500 rounded-lg text-sm focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none transition-all"
                placeholder="Enter new title..."
              />
            </div>
            <div className="space-y-2">
              <Label className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-slate-200 uppercase">MISSION DESCRIPTION</Label>
              <Textarea
                value={editDescription}
                onChange={e => setEditDescription(e.target.value)}
                className="bg-[#060B19]/90 border border-white/15 focus:border-[#FFBF10] text-white placeholder:text-slate-500 rounded-lg text-sm min-h-[100px] focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none transition-all"
                placeholder="Enter new description..."
              />
            </div>
            <div className="space-y-2">
              <Label className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-slate-200 uppercase">INTELLIGENCE / RESOURCES LINK</Label>
              <Textarea
                value={editResources}
                onChange={e => setEditResources(e.target.value)}
                className="bg-[#060B19]/90 border border-white/15 focus:border-[#FFBF10] text-white placeholder:text-slate-500 rounded-lg text-sm focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none transition-all"
                placeholder="One resource link per line"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-red-300 uppercase">⏰ DEADLINE</Label>
                <Input
                  type="date"
                  value={editDeadline}
                  onChange={e => setEditDeadline(e.target.value)}
                  className="bg-[#060B19]/90 border border-white/15 focus:border-[#FFBF10] text-white rounded-lg text-sm [color-scheme:dark] focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none transition-all"
                />
              </div>
              <div className="space-y-2">
                <Label className="font-orbitron text-[10px] font-bold tracking-[0.14em] text-[#FFBF10] uppercase">💎 REWARD HOURS</Label>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={editHours}
                  onChange={e => setEditHours(e.target.value)}
                  className="bg-[#060B19]/90 border border-white/15 focus:border-[#FFBF10] text-white rounded-lg text-sm focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none transition-all"
                  placeholder="0"
                />
              </div>
            </div>
            <div className="flex gap-3 pt-3 border-t border-white/10">
              <Button
                onClick={() => selectedTask && handleEditTask(selectedTask.id)}
                disabled={!editTitle.trim() || !editDescription.trim()}
                className="flex-1 rounded-lg font-orbitron font-extrabold text-xs tracking-[0.12em] bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] shadow-[0_0_20px_rgba(255,191,16,0.28)] disabled:opacity-50 transition-all"
              >
                ✅ SAVE CHANGES
              </Button>
              <Button
                onClick={() => setIsEditOpen(false)}
                variant="outline"
                className="rounded-lg font-orbitron font-semibold text-xs tracking-[0.12em] border-white/20 bg-[#060B19]/70 text-slate-300 hover:text-white hover:border-white/40 transition-all"
              >
                ✖️ CANCEL
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ═══════════ DELETE CONFIRMATION MODAL ═══════════ */}
      {deleteTaskId && (
        <div className="fixed inset-0 bg-[#02040A]/80 backdrop-blur-sm flex items-center justify-center z-[100] p-4" onClick={() => setDeleteTaskId(null)}>
          <div className="relative backdrop-blur-2xl bg-[#0B1638]/95 border border-red-500/50 rounded-2xl p-6 max-w-md w-full shadow-[0_0_60px_rgba(2,4,10,0.95),0_0_30px_rgba(239,68,68,0.25)] text-white overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-red-400/75 to-transparent pointer-events-none" />
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-red-500/15 border border-red-500/40 rounded-xl">
                <AlertTriangle className="w-6 h-6 text-red-400" />
              </div>
              <h3 className="font-orbitron font-bold tracking-[0.12em] text-red-400 text-lg uppercase">DELETE MISSION?</h3>
            </div>
            
            <div className="space-y-3 mb-6">
              <p className="text-sm text-slate-300 leading-relaxed">
                Are you sure you want to delete this mission?
              </p>
              <p className="font-orbitron text-xs tracking-[0.08em] text-red-400">
                ⚠️ This action cannot be undone.
              </p>
            </div>

            <div className="flex gap-3">
              <Button
                onClick={confirmDelete}
                className="flex-1 bg-red-600 hover:bg-red-500 text-white rounded-lg font-orbitron font-bold text-xs tracking-[0.12em] shadow-[0_0_20px_rgba(239,68,68,0.3)] transition-all"
              >
                🗑️ CONFIRM DELETE
              </Button>
              <Button
                onClick={() => setDeleteTaskId(null)}
                variant="outline"
                className="flex-1 rounded-lg font-orbitron font-semibold text-xs tracking-[0.12em] border-white/20 bg-[#060B19]/70 text-slate-300 hover:text-white hover:border-white/40 transition-all"
              >
                ✖️ CANCEL
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* ═══════════ MEMBER HISTORY MODAL ═══════════ */}
      <MemberHistoryModal 
        memberId={selectedMember} 
        isOpen={isHistoryOpen} 
        onClose={() => setIsHistoryOpen(false)} 
      />
    </div>
  );
}
