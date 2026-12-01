"use client";

// Import hooks and API
import { useState, useEffect, useMemo, useRef } from 'react';
import { apiError } from '@/lib/apiError';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import type { User } from '@/types';
import { formatMinutesToPseudoDecimal } from '@/lib/timeUtils';
import {
  effectiveTeamLeaderDepartments,
  hrDesignation,
  hrResponsibilities,
  isEffectiveHRCoordinator,
  isEffectiveHRTeamLeader,
  isHRCoordinatorTarget,
  isHRLeadership,
  isRestrictedLegacyHR,
  isRetiredDirector,
  resolveCoordinatorDepartment,
} from '@/lib/hrIdentity';
import { departments as currentDepartments, canonicalDepartment, sameDepartment } from '@/lib/departments';
// Import UI Components from shadcn and lucide icons
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Trash2, UserPlus, AlertTriangle, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useNotification } from '@/components/ui/notification';
import { playClickSound } from '@/lib/sounds';


// Force dynamic rendering - disable Next.js caching
export const dynamic = 'force-dynamic';

// Mirror existing recruitment department predicates, independently of roster reads.
function recruitmentDepartments(user: User | null): string[] {
  const all = currentDepartments;
  const nonHR = all.filter(department => department !== 'HR');
  if (!user || user.role === 'super_admin' || isRestrictedLegacyHR(user)) return [];
  if (isHRLeadership(user)) return ['HR'];
  if (isEffectiveHRTeamLeader(user)) {
    return effectiveTeamLeaderDepartments(user.responsibleDepartments).filter(department => nonHR.includes(department));
  }
  if (isEffectiveHRCoordinator(user)) {
    const coordDept = resolveCoordinatorDepartment(user);
    return coordDept && nonHR.includes(coordDept) ? [coordDept] : [];
  }
  return [];
}

function canAccessUsersPage(user: User | null): boolean {
  if (!user) return false;
  const isTeamLeader = isEffectiveHRTeamLeader(user);
  const isHRCoordinator = !isTeamLeader && isEffectiveHRCoordinator(user);
  const isRestrictedHR = isRestrictedLegacyHR(user);
  const isGuest = user.role === 'guest';
  return (
    !isRetiredDirector(user) &&
    !isRestrictedHR &&
    (['Head', 'Vice Head', 'General President', 'Vice President', 'super_admin'].includes(user.role) ||
      isHRCoordinator ||
      isTeamLeader ||
      isGuest)
  );
}

// Define UsersPage Component (Squad Management)
export default function UsersPage() {
  const router = useRouter();
  const { showNotification, showAlert } = useNotification();
  
  const [users, setUsers] = useState<User[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const recruitmentOperation = useRef<{ key: string; fingerprint: string } | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [nameFilter, setNameFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [warningTarget, setWarningTarget] = useState<User | null>(null);
  const [warningReason, setWarningReason] = useState('');
  const [teamFilter, setTeamFilter] = useState('ALL');

  const SUB_TEAMS: Record<string, string[]> = {
    'IT': ['Frontend'],
    'Multi-Media': ['Graphics', 'Photography'],
    'Presentation': ['Presentation', 'Script Writing'],
  };
  
  // State for the new user form data
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'Member',
    department: 'IT',
    team: '', // Team within department
    position: 'Member' as 'Member' | 'Team Leader', // New field for Member vs Team Leader
    hrDesignation: 'Member', // UI choice; persisted through the existing position/title fields.
    hrResponsibility: '', // New field for HR Head
    title: '', // New field for Title
    responsibleDepartments: [] as string[] // For Team Leaders: multiple departments they manage
  });

  // Function to fetch all users from the backend
  const fetchUsers = async () => {
    try {
      // Member-only Squad view; shared profile lists retain their own behavior.
      const { data } = await api.get<User[]>('/users?view=squad');
      setUsers(data);
    } catch (error) {
      console.error(error);
    }
  };

  // Fetch users AND current profile on component mount
  useEffect(() => {
    let active = true;
    const init = async () => {
      const storedUser = sessionStorage.getItem('user');
      if (storedUser) {
        try {
          const u = JSON.parse(storedUser) as User;
          if (!canAccessUsersPage(u)) {
            router.push('/dashboard');
            return;
          }
          if (active) setCurrentUser(u);
        } catch {
          router.push('/');
          return;
        }
      } else {
        router.push('/');
        return;
      }

      // Load roster in parallel with background /auth/me profile refresh to eliminate sequential waterfall
      void fetchUsers();
      try {
        const res = await api.get<User>('/auth/me');
        if (!active) return;
        const freshUserData = res.data;
        // Re-enforce full role/session guard on authoritative /auth/me response (handles demotion or tampered storage)
        sessionStorage.setItem('user', JSON.stringify(freshUserData));
        if (!canAccessUsersPage(freshUserData)) {
          setUsers([]);
          router.push('/dashboard');
          return;
        }
        setCurrentUser(freshUserData);
      } catch (caught) {
        if (!active) return;
        const err = apiError(caught);
        if (err.response?.status === 401 || err.response?.status === 403) {
          router.push('/');
          return;
        }
        console.error(caught);
      }
    };

    void init();
    return () => { active = false; };
  }, [router]);

  // Initialize a fresh form on opening, without wiping an in-progress form
  // when a background profile refresh completes.
  const changeRecruitDialog = (open: boolean) => {
     if (open) {
         const defaultDept = recruitmentDepartments(currentUser)[0] || '';

         setFormData({
             name: '',
             email: '',
             password: '',
             role: 'Member', 
             department: defaultDept,
             team: '',
             position: 'Member',
             hrDesignation: 'Member',
             hrResponsibility: '',
             title: '',
             responsibleDepartments: []
         });
     }
     setIsOpen(open);
  };

  // ⚡ PERFORMANCE: Memoize filtered list to prevent unnecessary calculations on every re-render
  const isHRHead = isHRLeadership(currentUser);
  const isTeamLeader = !isHRHead && isEffectiveHRTeamLeader(currentUser);
  const canAppointHR = isHRHead;
  const isHRCoordinator = Boolean(currentUser && !isHRHead && !isTeamLeader && isEffectiveHRCoordinator(currentUser));
  const isRestrictedHR = isRestrictedLegacyHR(currentUser);
  const ordinaryRecruiter = !isRestrictedHR && currentUser?.role !== 'super_admin' && (isHRHead || isTeamLeader || isHRCoordinator);
  const coordAssignedDept = isHRCoordinator ? resolveCoordinatorDepartment(currentUser) : null;
  const recruitDepartments = recruitmentDepartments(currentUser);

  const filteredUsers = useMemo(() => {
    return users
      .filter(u => {
        if (u.role !== 'Member' || u.isHighboard === true) return false;
        // HR Coordinators manage their supervised department's members only (never themselves or HR rows in Crew Teams)
        if (isHRCoordinator) {
          if (u.id === currentUser?.id) return false;
          if (!coordAssignedDept || !sameDepartment(u.department, coordAssignedDept)) return false;
        }
        const matchName = u.name.toLowerCase().includes(nameFilter.toLowerCase());
        const matchDept = deptFilter === 'ALL' || sameDepartment(u.department, deptFilter);
        const matchTeam = teamFilter === 'ALL' || u.team === teamFilter;
        return matchName && matchDept && matchTeam;
      })
      .sort((a, b) => (b.hoursApproved || 0) - (a.hoursApproved || 0));
  }, [users, nameFilter, deptFilter, teamFilter, isHRCoordinator, currentUser?.id, coordAssignedDept]);

  const issueWarning = async () => {
      if (!warningTarget) return;
      try {
          const { data } = await api.post(`/users/${warningTarget.id}/warning`, { reason: warningReason });
          // Update the target in State to reflect new warnings
          setWarningTarget(data.user || { ...warningTarget, warnings: data.warnings });
          
          // Refresh main user list
          const { data: updatedUsers } = await api.get('/users?view=squad');
          setUsers(updatedUsers);

          showNotification(`USER WARNED: ${warningTarget.name}`, 'success');
          setWarningReason('');
      } catch (caught) {
      const err = apiError(caught);
          console.error(err);
          const msg = err.response?.data?.message || "Failed to issue warning.";
          showNotification(`WARNING ERROR: ${msg}`, 'error');
      }
  };

  const deleteWarning = async (index: number) => {
      if (!warningTarget) return;
      try {
          const { data } = await api.delete(`/users/${warningTarget.id}/warning/${index}`);
          // Update the target in State
          setWarningTarget(data.user || { ...warningTarget, warnings: data.warnings });
          
          // Refresh main user list
          const { data: updatedUsers } = await api.get('/users?view=squad');
          setUsers(updatedUsers);

          showNotification(`WARNING REMOVED`, 'success');
      } catch (caught) {
      const err = apiError(caught);
          console.error(err);
          const msg = err.response?.data?.message || "Failed to delete warning.";
          showNotification(`ERROR: ${msg}`, 'error');
      }
  };

  // Handler for creating a new user
  const handleCreate = async () => {
    if (formData.role !== 'Member') {
      showNotification('HEAD AND BOARD ACCOUNTS ARE PROVISIONED OUTSIDE THE PORTAL.', 'error');
      return;
    }
    // ⚔️ UNIFIED FRONTEND VALIDATION
    if (formData.name.trim().length < 3) {
      showNotification("NAME MUST BE AT LEAST 3 CHARACTERS", 'error');
      return;
    }
    if (formData.email.trim().length < 3) {
      showNotification("USERNAME MUST BE AT LEAST 3 CHARACTERS", 'error');
      return;
    }
    if (formData.password.length < 6) {
      showNotification("PASSWORD MUST BE AT LEAST 6 CHARACTERS", 'error');
      return;
    }

    try {
      // POST to /users with form data
      // IT currently has a single team ('Frontend'); auto-assign it without requiring a redundant selector.
      const effectiveTeam = formData.department === 'IT' ? 'Frontend' : formData.team;
      const fullEmail = `${formData.email.trim().toLowerCase()}@enactus.com`;
      const payload = {
        name: formData.name, email: fullEmail, password: formData.password,
        role: formData.role, department: formData.department, team: effectiveTeam,
        position: formData.position, title: formData.title,
        responsibleDepartments: formData.responsibleDepartments,
      };
      
      // LOGIC: If Creating HR Member and Responsibility is set
      if (canAppointHR && formData.department === 'HR' && formData.role === 'Member' && formData.hrDesignation === 'Coordinator') {
          if (!formData.hrResponsibility) {
            showAlert('COORDINATORS MUST BE ASSIGNED A DEPARTMENT.', 'warning');
            return;
          }
          // Store the responsibility in the 'title' so we know what they do.
          payload.title = `HR Coordinator - ${formData.hrResponsibility}`;
      }
      
      // LOGIC: Auto-assign Title based on Team (for IT, etc.)
      if (effectiveTeam === 'Frontend') payload.title = 'Frontend Developer';
      if (effectiveTeam === 'Graphics') payload.title = 'Graphic Designer';
      if (effectiveTeam === 'Photography') payload.title = 'Photographer';
      if (effectiveTeam === 'Script Writing') payload.title = 'Script Writer';
      if (effectiveTeam === 'Presentation' && formData.department === 'Presentation') payload.title = 'Presenter';

      // Board/Head/Vice provisioning is external; HR Head/Vice appoint Member specialties.
      // Validate Team Leaders have at least one valid non-HR responsible department
      if (formData.role === 'Member' && formData.department === 'HR' && formData.position === 'Team Leader') {
         if (!formData.responsibleDepartments || formData.responsibleDepartments.length === 0) {
           showAlert("TEAM LEADERS MUST BE ASSIGNED AT LEAST ONE DEPARTMENT.", 'warning');
           return;
         }
         if (formData.responsibleDepartments.some(d => d.trim().toUpperCase() === 'HR')) {
           showAlert("HR CANNOT BE ASSIGNED AS A TEAM LEADER RESPONSIBILITY DEPARTMENT.", 'warning');
           return;
         }
      }

      // Keep one retry identity for the same form; never replay assignment copies.
      const fingerprint = JSON.stringify({ ...payload, password: undefined });
      if (!recruitmentOperation.current || recruitmentOperation.current.fingerprint !== fingerprint) {
        recruitmentOperation.current = { key: crypto.randomUUID(), fingerprint };
      }
      await api.post('/users', payload, { headers: { 'X-Recruitment-Operation': recruitmentOperation.current.key } });
      recruitmentOperation.current = null;

      setIsOpen(false);
      fetchUsers();
      showNotification('USER RECRUITED SUCCESSFULLY!', 'success');
    } catch (caught) {
      const error = apiError(caught);
      const respData = error.response?.data;
      // Axios errors can carry the recruitment password and bearer header.
      console.error('Recruitment request failed', { status: error.response?.status, code: respData?.code || error.code, traceId: respData?.traceId });
      const prefix = `RECRUIT ERROR: [${error.response?.status ? `HTTP ${error.response.status}` : 'NETWORK'}]`;
      // If the server returned field-level validation errors (400), format them clearly
      if (respData?.errors && Array.isArray(respData.errors) && respData.errors.length > 0) {
        const fieldErrors = respData.errors.map((e) => `${e.field ? e.field + ': ' : ''}${e.message}`).join(' | ');
        showNotification(`${prefix} ${fieldErrors}`, 'error');
      } else {
        const msg = respData?.error || respData?.message || error.message || 'Failed to recruit crew member.';
        showNotification(`${prefix} ${msg}`, 'error');
      }
    }
  };

  // Handler for deleting a user by ID
  const confirmDelete = async () => {
    if (!deleteId) return;
    try {
      await api.delete(`/users/${deleteId}`);
      fetchUsers();
      setDeleteId(null);
      showNotification('USER DELETED SUCCESSFULLY', 'success');
    } catch (caught) {
      const error = apiError(caught);
      console.error(error);
      const msg = error.response?.data?.message || "Delete failed";
      showNotification(`DELETE ERROR: ${msg}`, 'error');
    }
  };

  return (
    <div className="relative min-h-full space-y-6 pb-12">
      {/* Top Header Card — Cosmic Glassmorphic */}
      <div className="relative rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_45px_rgba(255,191,16,0.12)] p-6 z-10 overflow-hidden">
        {/* Specular Top Edge Highlight */}
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#FFBF10] animate-pulse" />
              <span className="text-[11px] font-orbitron font-semibold uppercase tracking-[0.2em] text-[#FFBF10]">
                ENACTUS SPACE // CREW ROSTER
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-orbitron font-bold text-white tracking-[0.16em] uppercase mt-1 drop-shadow-[0_0_20px_rgba(255,255,255,0.25)]">
              CREW ROSTER
            </h1>
            <p className="text-xs text-slate-300 mt-1 font-normal tracking-wide">
              View, search, and monitor chapter crew members across departments and sectors.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Member Count Pill */}
            <div className="px-3.5 py-1.5 rounded-full bg-[#060B19]/80 border border-[#FFBF10]/30 text-[#FFBF10] text-[11px] font-orbitron font-semibold tracking-wider flex items-center gap-2 shadow-[0_0_15px_rgba(255,191,16,0.15)]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>{filteredUsers.length} MEMBERS</span>
            </div>

            {/* Add Member Dialog (Modal) - ONLY HR can recruit */}
            {(() => {
              const isHR = !isRestrictedHR && currentUser?.role !== 'super_admin' &&
                          (isHRHead || isTeamLeader || isHRCoordinator);
              
              if (!isHR) return null; // Directors, R7 restricted legacy HR, and other non-recruiters cannot recruit
              
              return (
                <Dialog open={isOpen} onOpenChange={changeRecruitDialog}>
                  <DialogTrigger asChild>
                    <Button 
                      onClick={() => playClickSound()}
                      className="w-full sm:w-auto bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] font-orbitron font-bold text-xs uppercase tracking-[0.16em] rounded-lg h-9 px-4 shadow-[0_0_20px_rgba(255,191,16,0.25)] transition-all"
                    >
                      <UserPlus className="mr-2 h-4 w-4" />
                      RECRUIT CREW
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="rounded-2xl border border-[#FFBF10]/30 bg-[#0B132B]/95 backdrop-blur-2xl max-w-md md:max-w-2xl overflow-y-auto max-h-[95vh] text-white shadow-2xl">
                    <DialogHeader>
                      <DialogTitle className="font-orbitron font-bold text-base text-[#FFBF10] tracking-wider uppercase">
                        NEW CREW MEMBER
                      </DialogTitle>
                      <DialogDescription className="sr-only">Enter the new account details and its authorized department.</DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                      <div className="space-y-2 md:col-span-2">
                        <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">CREW MEMBER NAME</Label>
                        <Input 
                          className="rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-mono text-sm h-10 focus:border-[#FFBF10] focus:ring-1 focus:ring-[#FFBF10]/40 [color-scheme:dark]" 
                          value={formData.name} 
                          onChange={e => setFormData({...formData, name: e.target.value})} 
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">EMAIL</Label>
                        <div className="flex items-center h-10">
                          <Input 
                            placeholder="USERNAME"
                            className="rounded-l-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-mono text-sm h-10 rounded-r-none border-r-0 flex-1 focus:border-[#FFBF10] [color-scheme:dark]" 
                            value={formData.email} 
                            onChange={e => setFormData({...formData, email: e.target.value.split('@')[0]})} 
                          />
                          <div className="h-10 px-3 bg-[#FFBF10]/15 border border-[#FFBF10]/35 border-l-0 flex items-center justify-center rounded-r-lg text-xs font-orbitron text-[#FFBF10] font-semibold">
                            @enactus.com
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">PASSWORD</Label>
                        <Input 
                          className="rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-mono text-sm h-10 focus:border-[#FFBF10] focus:ring-1 focus:ring-[#FFBF10]/40 [color-scheme:dark]" 
                          type="password" 
                          value={formData.password} 
                          onChange={e => setFormData({...formData, password: e.target.value})} 
                        />
                      </div>
                      
                      <div className="space-y-2">
                        <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">ROLE</Label>
                        <Select 
                            onValueChange={v => {
                              playClickSound();
                              setFormData({...formData, role: v, position: 'Member', hrDesignation: 'Member', hrResponsibility: '', title: '', responsibleDepartments: []});
                            }}
                            defaultValue={formData.role}
                            disabled={ordinaryRecruiter}
                        >
                          <SelectTrigger className="w-full rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-orbitron text-xs h-10 focus:border-[#FFBF10]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 text-white font-orbitron text-xs shadow-2xl">
                            <SelectItem value="Member" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Member</SelectItem>
                            {!ordinaryRecruiter && (
                                <>
                                    <SelectItem value="Vice Head" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Vice Head</SelectItem>
                                    <SelectItem value="Head" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Head</SelectItem>
                                    <SelectItem value="HR" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">HR</SelectItem>
                                    {currentUser?.role === 'super_admin' && ['General President', 'Vice President'].map(role => (
                                      <SelectItem key={role} value={role} className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">{role}</SelectItem>
                                    ))}
                                </>
                            )}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">DEPARTMENT</Label>
                        <Select 
                            onValueChange={v => {
                              playClickSound();
                              setFormData({...formData, department: v, position: 'Member', hrDesignation: 'Member', hrResponsibility: '', title: '', responsibleDepartments: []});
                            }}
                            value={formData.department}
                            disabled={recruitDepartments.length <= 1}
                        >
                          <SelectTrigger className="w-full rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-orbitron text-xs h-10 focus:border-[#FFBF10]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 text-white font-orbitron text-xs shadow-2xl">
                            {recruitDepartments.map(d => (
                                 <SelectItem key={d} value={d} className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">{d}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      
                      {formData.department === 'HR' && formData.role === 'Member' && canAppointHR && (
                        <div className="space-y-2 animate-in fade-in slide-in-from-top-1">
                          <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">POSITION</Label>
                          <Select 
                              onValueChange={v => {
                                playClickSound();
                                setFormData({...formData, hrDesignation: v, position: v === 'Team Leader' ? 'Team Leader' : 'Member', hrResponsibility: '', title: '', responsibleDepartments: []});
                              }}
                              value={formData.hrDesignation}
                          >
                            <SelectTrigger className="w-full rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-orbitron text-xs h-10 focus:border-[#FFBF10]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 text-white font-orbitron text-xs shadow-2xl">
                              <SelectItem value="Member" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Member</SelectItem>
                              <SelectItem value="Coordinator" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">HR Coordinator</SelectItem>
                              <SelectItem value="Team Leader" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Team Leader</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      {/* Multi-Department Selector for Team Leaders */}
                      {canAppointHR && formData.role === 'Member' && formData.department === 'HR' && formData.position === 'Team Leader' && (
                        <div className="space-y-2 md:col-span-2 animate-in fade-in slide-in-from-top-2">
                          <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">RESPONSIBLE DEPARTMENTS</Label>
                          <div className="grid grid-cols-2 md:grid-cols-3 gap-2 p-3 bg-[#060B19]/80 border border-[#FFBF10]/20 rounded-xl">
                            {['IT','PM','PR-FR','Organization','Marketing','Multi-Media','Presentation'].map(dept => {
                              const isSelected = formData.responsibleDepartments.includes(dept);
                              
                              return (
                                <button
                                  key={dept}
                                  type="button"
                                  onClick={() => {
                                    playClickSound();
                                    const newDepts = isSelected
                                      ? formData.responsibleDepartments.filter(d => d !== dept)
                                      : [...formData.responsibleDepartments, dept];
                                    setFormData({...formData, responsibleDepartments: newDepts});
                                  }}
                                  className={`
                                    px-3 py-2 text-xs font-orbitron rounded-lg transition-all border
                                    ${isSelected 
                                      ? 'bg-[#FFBF10]/20 text-[#FFBF10] border-[#FFBF10] font-bold shadow-[0_0_10px_rgba(255,191,16,0.2)]' 
                                      : 'bg-[#060B19]/50 text-slate-400 border-slate-700/60 hover:border-[#FFBF10]/40 hover:text-white'}
                                  `}
                                >
                                  {dept}
                                </button>
                              );
                            })}
                          </div>
                          {formData.responsibleDepartments.length > 0 && (
                            <p className="text-xs text-[#FFBF10] font-orbitron">
                              ✓ Selected: {formData.responsibleDepartments.join(', ')}
                            </p>
                          )}
                        </div>
                      )}

                      {(formData.department === 'Multi-Media' || formData.department === 'Presentation') && (
                        <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                          <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">TEAM </Label>
                          <Select 
                            onValueChange={v => {
                              playClickSound();
                              setFormData({...formData, team: v});
                            }} 
                            value={formData.team}
                          >
                            <SelectTrigger className="w-full rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-orbitron text-xs h-10 focus:border-[#FFBF10]">
                              <SelectValue placeholder="No Team" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 text-white font-orbitron text-xs shadow-2xl">
                              {formData.department === 'Multi-Media' && (
                                <>
                                  <SelectItem value="Graphics" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Graphics</SelectItem>
                                  <SelectItem value="Photography" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Photography</SelectItem>
                                </>
                              )}
                              {formData.department === 'Presentation' && (
                                <>
                                  <SelectItem value="Presentation" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Presentation</SelectItem>
                                  <SelectItem value="Script Writing" className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">Script Writing</SelectItem>
                                </>
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      {canAppointHR && formData.department === 'HR' && formData.role === 'Member' && formData.hrDesignation === 'Coordinator' && (
                        <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                          <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">ASSIGN RESPONSIBILITY</Label>
                          <Select onValueChange={v => {
                            playClickSound();
                            setFormData({...formData, hrResponsibility: v});
                          }}>
                            <SelectTrigger className="w-full rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white font-orbitron text-xs h-10 focus:border-[#FFBF10]">
                              <SelectValue placeholder="Select Dept to Manage" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 text-white font-orbitron text-xs shadow-2xl">
                              {['IT','PM','PR-FR','Organization','Marketing','Multi-Media','Presentation'].map(d => (
                                <SelectItem key={d} value={d} className="focus:bg-[#FFBF10]/15 cursor-pointer py-2">{d}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      <div className="md:col-span-2 pt-2">
                        {!recruitDepartments.length && <p className="text-xs text-yellow-400 font-orbitron mb-2">No authorized recruitment department is assigned.</p>}
                        <Button 
                          onClick={() => {
                            playClickSound();
                            handleCreate();
                          }} 
                          disabled={!recruitDepartments.includes(formData.department)} 
                          className="w-full rounded-lg bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] font-orbitron font-bold text-xs uppercase tracking-[0.16em] h-11 shadow-[0_0_20px_rgba(255,191,16,0.25)] transition-all"
                        >
                          CONFIRM RECRUIT
                        </Button>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              );
            })()}

            {/* Delete Confirmation Modal */}
            <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
              <DialogContent className="rounded-2xl border border-red-500/40 bg-[#0B132B]/95 backdrop-blur-2xl max-w-sm text-center text-white shadow-2xl">
                <DialogHeader>
                  <DialogTitle className="font-orbitron text-red-400 text-lg uppercase tracking-wider font-bold animate-pulse">
                    CONFIRM REMOVAL
                  </DialogTitle>
                  <DialogDescription className="sr-only">Review the recruitment validation warning.</DialogDescription>
                </DialogHeader>
                <div className="py-4 text-slate-300 font-mono text-sm">
                  <p>REMOVE THIS CREW MEMBER?</p>
                  <p className="text-xs text-slate-400 mt-1">THIS ACTION CANNOT BE UNDONE.</p>
                </div>
                <div className="flex gap-3 justify-center mt-2">
                  <Button 
                    variant="ghost" 
                    onClick={() => {
                      playClickSound();
                      setDeleteId(null);
                    }} 
                    className="rounded-lg text-slate-400 hover:text-white font-orbitron text-xs"
                  >
                    CANCEL
                  </Button>
                  <Button 
                    variant="destructive" 
                    onClick={() => {
                      playClickSound();
                      confirmDelete();
                    }} 
                    className="rounded-lg bg-red-600 hover:bg-red-500 font-orbitron font-bold text-xs uppercase tracking-wider shadow-[0_0_15px_rgba(239,68,68,0.4)]"
                  >
                    DELETE
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>
       
      {/* FILTERS & TOOLS */}
      <div className="flex flex-col sm:flex-row gap-4">
        <Input 
          placeholder="SEARCH BY NAME..." 
          value={nameFilter}
          onChange={e => setNameFilter(e.target.value)}
          className="h-10 md:w-72 rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white placeholder:text-slate-500 font-orbitron text-xs tracking-[0.12em] focus:border-[#FFBF10] focus:ring-1 focus:ring-[#FFBF10]/40 selection:bg-[#FFBF10] selection:text-[#02040A] transition-colors [color-scheme:dark]"
        />
        {(() => {
          const canFilter = currentUser && !isRestrictedHR && (['General President', 'Vice President', 'super_admin', 'Head', 'Vice Head'].includes(currentUser.role) || isTeamLeader || isHRCoordinator);
          
          if (!canFilter) return null;
          
          let departments = currentDepartments;
          
          if (!isHRHead && isTeamLeader) {
            departments = effectiveTeamLeaderDepartments(currentUser?.responsibleDepartments).filter(department => currentDepartments.includes(department));
          } else if (isHRCoordinator) {
            departments = coordAssignedDept ? [canonicalDepartment(coordAssignedDept)] : [];
          } else if (!isHRHead && (currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department) {
            departments = [canonicalDepartment(currentUser.department)];
          }
          
          if (departments.length <= 1) return null;
          
          return (
            <Select 
              onValueChange={value => { 
                playClickSound();
                setDeptFilter(value); 
                setTeamFilter('ALL'); 
              }} 
              value={deptFilter}
            >
              <SelectTrigger className="h-10 md:w-52 rounded-lg bg-[#060B19]/90 border border-slate-700/80 hover:border-[#FFBF10]/60 text-[#FFBF10] font-orbitron text-xs tracking-wider focus-visible:ring-1 focus-visible:ring-[#FFBF10]/40 transition-colors">
                <SelectValue placeholder="FILTER DEPT" />
              </SelectTrigger>
              <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 text-slate-200 font-orbitron text-xs shadow-2xl">
                {(isHRHead || currentUser?.role === 'General President' || currentUser?.role === 'Vice President' || currentUser?.role === 'super_admin') && (
                  <SelectItem value="ALL" className="focus:bg-[#FFBF10]/15 focus:text-white cursor-pointer py-2">
                    ALL DEPTS
                  </SelectItem>
                )}
                {departments.map(d => (
                  <SelectItem key={d} value={d} className="focus:bg-[#FFBF10]/15 focus:text-white cursor-pointer py-2">
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          );
        })()}

        {/* TEAM FILTER (Sub-teams) */}
        {(() => {
          let activeDept = deptFilter !== 'ALL' ? deptFilter : null;
          
          if (deptFilter === 'ALL' && currentUser) {
            if (isHRCoordinator) {
              activeDept = coordAssignedDept;
            } else if (isTeamLeader) {
              const tlDepts = effectiveTeamLeaderDepartments(currentUser.responsibleDepartments);
              activeDept = tlDepts.length === 1 ? tlDepts[0] : null;
            } else if (['Head', 'Vice Head'].includes(currentUser.role) && currentUser.department && currentUser.department !== 'HR') {
              activeDept = currentUser.department;
            } else if (!isRestrictedHR) {
              activeDept = currentUser.department || null;
            }
          }

          if (activeDept && SUB_TEAMS[activeDept]) {
            const isITSingleTeam = activeDept === 'IT' && SUB_TEAMS.IT.length === 1;
            if (isITSingleTeam) {
              return (
                <div
                  data-testid="it-single-team-indicator"
                  aria-label="Active team: Frontend"
                  className="h-10 md:w-52 px-3 rounded-lg bg-[#060B19]/90 border border-[#FFBF10]/40 text-[#FFBF10] text-xs font-orbitron tracking-wider flex items-center justify-between select-none"
                >
                  <span className="text-[10px] text-slate-400">TEAM</span>
                  <span>{SUB_TEAMS.IT[0].toUpperCase()}</span>
                </div>
              );
            }
            return (
              <Select 
                onValueChange={val => {
                  playClickSound();
                  setTeamFilter(val);
                }} 
                value={teamFilter}
              >
                <SelectTrigger className="h-10 md:w-52 rounded-lg bg-[#060B19]/90 border border-slate-700/80 hover:border-[#FFBF10]/60 text-[#FFBF10] font-orbitron text-xs tracking-wider focus-visible:ring-1 focus-visible:ring-[#FFBF10]/40 transition-colors">
                  <SelectValue placeholder="FILTER TEAM" />
                </SelectTrigger>
                <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 text-slate-200 font-orbitron text-xs shadow-2xl">
                  <SelectItem value="ALL" className="focus:bg-[#FFBF10]/15 focus:text-white cursor-pointer py-2">
                    ALL TEAMS
                  </SelectItem>
                  {SUB_TEAMS[activeDept].map(t => (
                    <SelectItem key={t} value={t} className="focus:bg-[#FFBF10]/15 focus:text-white cursor-pointer py-2">
                      {t.toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
          }
          return null;
        })()}
      </div>

      {/* Users List Table */}
      <Card className="rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_45px_rgba(255,191,16,0.12)] relative z-10 overflow-hidden py-0 gap-0">
        {/* Specular Top Edge Highlight */}
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/40 to-transparent pointer-events-none rounded-t-2xl" />

        <CardContent className="p-0">
          <div className="overflow-x-auto">
          <Table className="min-w-[650px]">
            <TableHeader>
              <TableRow className="bg-[#060B19]/80 hover:bg-[#060B19]/80 border-b border-slate-800">
                <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5 pl-6">CREW MEMBER</TableHead>
                <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">POSITION</TableHead>
                {((currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department === 'HR') && (
                  <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">RESPONSIBLE FOR</TableHead>
                )}
                <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">SECTOR</TableHead>
                <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">HOURS</TableHead>
                <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5 text-right pr-6">ACTIONS</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.length === 0 && (
                <TableRow className="hover:bg-transparent border-b border-slate-800/60">
                  <TableCell
                    colSpan={((currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department === 'HR') ? 6 : 5}
                    className="py-12 text-center text-slate-400 font-orbitron text-xs uppercase tracking-wider"
                  >
                    NO MEMBERS FOUND
                  </TableCell>
                </TableRow>
              )}
              {filteredUsers.map((u) => (
                <TableRow key={u.id} className="hover:bg-[#FFBF10]/[0.04] border-b border-slate-800/60 font-mono text-xs transition-colors">
                  <TableCell className="text-white font-medium pl-6 text-sm">{u.name}</TableCell>

                  <TableCell>
                    {u.department === 'HR' ? (
                      u.role === 'Head' ? (
                        <Badge className="bg-red-500/10 text-red-400 border border-red-500/40 rounded-full font-orbitron text-[10px] tracking-wider uppercase font-semibold">
                          Head
                        </Badge>
                      ) : u.role === 'Vice Head' ? (
                        <Badge className="bg-orange-500/10 text-orange-400 border border-orange-500/40 rounded-full font-orbitron text-[10px] tracking-wider uppercase font-semibold">
                          Vice Head
                        </Badge>
                      ) : u.position === 'Team Leader' ? (
                        <Badge className="bg-purple-500/10 text-purple-400 border border-purple-500/40 rounded-full font-orbitron text-[10px] tracking-wider uppercase font-semibold">
                          Team Leader
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-blue-400/40 text-blue-300 rounded-full font-orbitron text-[10px] tracking-wider uppercase bg-blue-500/10 font-semibold">
                          {hrDesignation(u)}
                        </Badge>
                      )
                    ) : (
                      u.title ? (
                        <Badge variant="outline" className={`rounded-full px-2.5 py-0.5 font-orbitron text-[10px] uppercase tracking-wider font-semibold border ${
                          u.department === 'IT' ? 'border-cyan-500/40 text-cyan-300 bg-cyan-500/10' :
                          u.department === 'Multi-Media' ? 'border-purple-500/40 text-purple-300 bg-purple-500/10' :
                          u.department === 'Marketing' ? 'border-pink-500/40 text-pink-300 bg-pink-500/10' :
                          u.department === 'Presentation' ? 'border-orange-500/40 text-orange-300 bg-orange-500/10' :
                          u.department === 'PM' ? 'border-red-500/40 text-red-300 bg-red-500/10' :
                          canonicalDepartment(u.department) === 'PR-FR' ? 'border-green-500/40 text-green-300 bg-green-500/10' :
                          u.department === 'Organization' ? 'border-blue-500/40 text-blue-300 bg-blue-500/10' :
                          'border-slate-500/40 text-slate-300 bg-slate-500/10'
                        }`}>
                          {u.title}
                        </Badge>
                      ) : (
                        <span className="text-slate-400 font-orbitron text-[10px] uppercase tracking-wider">{u.role === 'Member' ? 'MEMBER' : u.role}</span>
                      )
                    )}
                  </TableCell>
                  
                  {((currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department === 'HR') && (
                    <TableCell>
                      {u.position === 'Team Leader' && u.responsibleDepartments && u.responsibleDepartments.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {hrResponsibilities(u).map((dept: string) => (
                            <Badge 
                              key={dept}
                              variant="secondary" 
                              className="rounded-full px-2 py-0.5 border border-cyan-500/40 text-cyan-300 bg-cyan-500/10 text-[9px] font-orbitron font-semibold"
                            >
                              {dept}
                            </Badge>
                          ))}
                        </div>
                      ) : u.title?.startsWith('HR Coordinator') ? (
                        <Badge variant="secondary" className="rounded-full px-2 py-0.5 border border-[#FFBF10]/40 text-[#FFBF10] bg-[#FFBF10]/10 text-[9px] font-orbitron font-semibold">
                          {hrResponsibilities(u)[0] || 'N/A'}
                        </Badge>
                      ) : (
                        <span className="text-slate-500 text-xs">-</span>
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    <Badge variant="outline" className="rounded-full px-2.5 py-0.5 border border-[#FFBF10]/35 bg-[#FFBF10]/10 text-[#FFBF10] font-orbitron text-[10px] tracking-wider font-semibold">
                      {canonicalDepartment(u.department)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-white font-mono font-semibold">
                    {u.hoursApproved === undefined ? '—' : `${formatMinutesToPseudoDecimal(u.hoursApproved)} HRS`}
                  </TableCell>
                  <TableCell className="text-right pr-6">
                    <div className="flex items-center justify-end gap-1.5">
                      {(() => {
                        if (isRestrictedHR) return null;
                        const rowHRHead = isHRLeadership(currentUser);
                        const rowTeamLeader = !rowHRHead && isEffectiveHRTeamLeader(currentUser);
                        const rowHRCoordinator = Boolean(currentUser && !rowHRHead && !rowTeamLeader && isEffectiveHRCoordinator(currentUser));
                        
                        let canWarn = false;
                        if (rowHRHead) {
                          canWarn = u.role === 'Member' && u.department === 'HR';
                        } else if (rowTeamLeader) {
                          const tlDepts = effectiveTeamLeaderDepartments(currentUser?.responsibleDepartments);
                          const isHRTarget = u.department === 'HR' || isHRCoordinatorTarget(u);
                          canWarn = tlDepts.length > 0 && u.id !== currentUser?.id && u.role === 'Member' && !isHRTarget && tlDepts.some(department => sameDepartment(department, u.department));
                        } else if (rowHRCoordinator) {
                          const coordDept = resolveCoordinatorDepartment(currentUser);
                          canWarn = Boolean(coordDept) && u.role === 'Member' && sameDepartment(u.department, coordDept);
                        }
                        
                        if (!canWarn) return null;

                        return (
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => {
                              playClickSound();
                              setWarningTarget(u);
                            }}
                            className="h-8 w-8 p-0 rounded-lg text-yellow-400 hover:text-yellow-300 hover:bg-yellow-400/10 transition-colors"
                            title="Issue Warning"
                          >
                            <AlertTriangle className="h-4 w-4" />
                          </Button>
                        );
                      })()}

                      {/* Delete Button */}
                      {!isRestrictedHR &&
                        currentUser?.role !== 'super_admin' &&
                        (!isHRHead || u.department === 'HR') &&
                        (!isHRCoordinator || (Boolean(coordAssignedDept) && sameDepartment(u.department, coordAssignedDept))) &&
                        (!isTeamLeader || (effectiveTeamLeaderDepartments(currentUser?.responsibleDepartments).some(department => sameDepartment(department, u.department)) && u.department !== 'HR' && !isHRCoordinatorTarget(u) && u.id !== currentUser?.id)) && (
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => {
                            playClickSound();
                            setDeleteId(u.id);
                          }} 
                          className="h-8 w-8 p-0 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-500/15 transition-colors"
                          title="Delete Account"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>
      
      {/* Warning Dialog */}
      <Dialog open={!!warningTarget} onOpenChange={(open) => !open && setWarningTarget(null)}>
          <DialogContent className="rounded-2xl border border-yellow-500/40 bg-[#0B132B]/95 backdrop-blur-2xl text-white shadow-2xl">
              <DialogHeader>
                  <DialogTitle className="font-orbitron font-bold text-yellow-400 flex items-center gap-2 uppercase tracking-wider">
                      <AlertTriangle className="w-5 h-5 animate-pulse" />
                      ISSUE WARNING
                  </DialogTitle>
                  <DialogDescription className="sr-only">Review existing warnings or record a new warning for this member.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                  <div className="p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-xl text-sm text-yellow-200 font-mono">
                      TARGET: <span className="font-bold">{warningTarget?.name}</span> ({warningTarget?.department})
                  </div>

                  {/* Existing Warnings List */}
                  {warningTarget?.warnings && warningTarget.warnings.length > 0 && (
                    <div className="space-y-2">
                      <Label className="font-orbitron text-[10px] text-yellow-400/80 uppercase tracking-wider">EXISTING WARNINGS</Label>
                      <div className="max-h-32 overflow-y-auto space-y-2 pr-1">
                        {warningTarget.warnings.map((w, idx: number) => (
                          <div key={idx} className="bg-[#060B19]/80 border border-yellow-500/20 p-2.5 rounded-lg flex justify-between items-start gap-2">
                            <div className="flex-1">
                              <p className="text-[11px] text-slate-200 leading-tight font-mono">{w.reason}</p>
                              <p className="text-[9px] text-slate-400 font-mono mt-1">{new Date(w.date).toLocaleDateString()}</p>
                            </div>
                            <button 
                              onClick={() => {
                                playClickSound();
                                deleteWarning(idx);
                              }}
                              className="text-red-400 hover:text-red-300 p-1 hover:bg-red-500/10 rounded transition-colors"
                              title="Delete this warning"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                      <Label className="font-orbitron text-xs text-[#FFBF10] uppercase tracking-wider">NEW WARNING REASON</Label>
                      <Input 
                        value={warningReason}
                        onChange={e => setWarningReason(e.target.value)}
                        placeholder="e.g. Inactivity, violation of rules..."
                        className="rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white placeholder:text-slate-500 font-mono text-sm h-10 focus:border-[#FFBF10] [color-scheme:dark]"
                      />
                  </div>
                  <Button 
                    onClick={() => {
                      playClickSound();
                      issueWarning();
                    }} 
                    className="w-full rounded-lg bg-yellow-500 hover:bg-yellow-400 text-[#02040A] font-orbitron font-bold text-xs uppercase tracking-[0.16em] h-11 shadow-[0_0_20px_rgba(234,179,8,0.25)] transition-all"
                  >
                      CONFIRM NEW WARNING
                  </Button>
              </div>
          </DialogContent>
      </Dialog>
    </div>
  );
}
