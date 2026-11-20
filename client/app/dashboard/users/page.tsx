"use client";

// Import hooks and API
import { useState, useEffect, useMemo, useRef } from 'react';
import { apiError } from '@/lib/apiError';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import type { User } from '@/types';
import { formatMinutesToPseudoDecimal } from '@/lib/timeUtils';
import { hrDesignation, hrResponsibilities } from '@/lib/hrIdentity';
import { departments as currentDepartments, operationDepartments, canonicalDepartment, sameDepartment } from '@/lib/departments';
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


// Force dynamic rendering - disable Next.js caching
export const dynamic = 'force-dynamic';

// Mirror existing recruitment department predicates, independently of roster reads.
function recruitmentDepartments(user: User | null): string[] {
  const all = currentDepartments;
  const nonHR = all.filter(department => department !== 'HR');
  if (user?.role === 'super_admin') return [];
  if (user?.department !== 'HR') return [];
  if (['Head', 'Vice Head'].includes(user.role)) return ['HR'];
  const responsibilities = [...new Set((user.responsibleDepartments || []).map(canonicalDepartment))];
  const titleDepartment = user.title?.split(' - ')[1] ? canonicalDepartment(user.title.split(' - ')[1]) : undefined;
  if (user.role === 'Member' && user.title?.startsWith('HR Coordinator')) {
    const scope = user.position === 'Team Leader' && responsibilities.length
      ? responsibilities : titleDepartment ? [titleDepartment] : responsibilities;
    return scope.length && scope.every(department => nonHR.includes(department)) ? scope : [];
  }
  if (user.position === 'Team Leader' && responsibilities.length) {
    return responsibilities.filter(department => nonHR.includes(department));
  }
  if (user.role === 'HR') {
    return user.title?.startsWith('HR Coordinator') && titleDepartment
      ? nonHR.filter(department => department === titleDepartment) : nonHR;
  }
  return [];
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
    const storedUser = sessionStorage.getItem('user');
    if (storedUser) {
        const u = JSON.parse(storedUser);
        const isHRCoordinator = u.role === 'Member' && u.department === 'HR' && u.title?.startsWith('HR Coordinator');
        const isTeamLeader = u.role === 'Member' && u.department === 'HR' && u.position === 'Team Leader';
        const isDirector = u.role === 'Operation Director' || u.role === 'Creative Director';
        const isGuest = u.role === 'guest';
        
        if (!['Head', 'Vice Head', 'HR', 'General President', 'Vice President', 'super_admin'].includes(u.role) && !isHRCoordinator && !isTeamLeader && !isDirector && !isGuest) {
            router.push('/dashboard');
            return;
        }
    } else {
        router.push('/');
        return;
    }

    api.get<User>('/auth/me').then(res => {
      void fetchUsers();
      const freshUserData = res.data;
      setCurrentUser(freshUserData);
      
      // 🔄 UPDATE SESSION STORAGE with fresh data (includes responsibleDepartments)
      sessionStorage.setItem('user', JSON.stringify(freshUserData));
      
      // Set default department filter for Directors
      if (freshUserData.role === 'Operation Director') {
        setDeptFilter('PR-FR'); // Default to first assigned department
      } else if (freshUserData.role === 'Creative Director') {
        setDeptFilter('Marketing'); // Default to first assigned department
      }
    }).catch(console.error);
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
  const isTeamLeader = currentUser?.department === 'HR' && currentUser?.position === 'Team Leader';
  const isHRHead = currentUser?.role === 'Head' && currentUser?.department === 'HR';
  const canAppointHR = currentUser?.department === 'HR' && ['Head', 'Vice Head'].includes(currentUser?.role || '');
  const ordinaryRecruiter = currentUser?.role !== 'super_admin' && currentUser?.department === 'HR' &&
    (['Head', 'Vice Head', 'HR'].includes(currentUser?.role || '') || currentUser?.position === 'Team Leader' ||
      (currentUser?.role === 'Member' && currentUser?.title?.startsWith('HR Coordinator')));
  const isDirector = currentUser?.role === 'Operation Director' || currentUser?.role === 'Creative Director';
  const isHRCoordinator = currentUser?.role === 'Member' && currentUser?.department === 'HR' && currentUser?.title?.startsWith('HR Coordinator');
  const recruitDepartments = recruitmentDepartments(currentUser);

  const filteredUsers = useMemo(() => {
    return users
      .filter(u => {
        if (u.role !== 'Member' || u.isHighboard === true) return false;
        const matchName = u.name.toLowerCase().includes(nameFilter.toLowerCase());
        const matchDept = deptFilter === 'ALL' || sameDepartment(u.department, deptFilter);
        const matchTeam = teamFilter === 'ALL' || u.team === teamFilter;
        return matchName && matchDept && matchTeam;
      })
      .sort((a, b) => (b.hoursApproved || 0) - (a.hoursApproved || 0));
  }, [users, nameFilter, deptFilter, teamFilter]);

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
      const fullEmail = `${formData.email.trim().toLowerCase()}@enactus.com`;
      const payload = {
        name: formData.name, email: fullEmail, password: formData.password,
        role: formData.role, department: formData.department, team: formData.team,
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
      if (formData.team === 'Frontend') payload.title = 'Frontend Developer';
      if (formData.team === 'Graphics') payload.title = 'Graphic Designer';
      if (formData.team === 'Photography') payload.title = 'Photographer';
      if (formData.team === 'Script Writing') payload.title = 'Script Writer';
      if (formData.team === 'Presentation' && formData.department === 'Presentation') payload.title = 'Presenter';

      // Board/Head/Vice provisioning is external; HR Head/Vice appoint Member specialties.
      // Validate Team Leaders have at least one responsible department
      if (formData.role === 'Member' && formData.department === 'HR' && formData.position === 'Team Leader' && (!formData.responsibleDepartments || formData.responsibleDepartments.length === 0)) {
         showAlert("TEAM LEADERS MUST BE ASSIGNED AT LEAST ONE DEPARTMENT.", 'warning');
         return;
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
        const msg = respData?.error || respData?.message || error.message || 'Failed to recruit player.';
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
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-card p-6 border-l-4 border-l-accent pixel-corners">
        <h2 className="text-2xl text-white pixel-font text-glow">SQUAD ROSTER</h2>
        
        {/* Add Member Dialog (Modal) - ONLY HR can recruit */}
        {(() => {
          const isHR = currentUser?.role !== 'super_admin' && currentUser?.department === 'HR' &&
                      (currentUser?.role === 'Head' || 
                       currentUser?.role === 'Vice Head' || 
                       currentUser?.role === 'HR' ||
                       (currentUser?.role === 'Member' && (currentUser?.title?.startsWith('HR Coordinator') || currentUser?.position === 'Team Leader')));
          
          if (!isHR) return null; // Directors and other roles cannot recruit
          
          return (
        <Dialog open={isOpen} onOpenChange={changeRecruitDialog}>
          <DialogTrigger asChild>
            <Button className="w-full md:w-auto bg-secondary text-secondary-foreground hover:bg-yellow-500 pixel-corners pixel-font">
              <UserPlus className="mr-2 h-4 w-4" />
              RECRUIT PLAYER
            </Button>
          </DialogTrigger>
          <DialogContent className="pixel-corners border-2 border-primary bg-card max-w-md md:max-w-2xl overflow-y-auto max-h-[95vh]">
        <DialogHeader>
          <DialogTitle className="pixel-font text-primary">NEW PLAYER ENTRY</DialogTitle>
          <DialogDescription className="sr-only">Enter the new account details and its authorized department.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
          <div className="space-y-2 md:col-span-2">
            <Label className="pixel-font text-xs">PLAYER NAME</Label>
            <Input className="pixel-corners bg-background/50 border-primary h-9" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
          </div>
          <div className="space-y-2">
            <Label className="pixel-font text-xs">EMAIL</Label>
            <div className="flex items-center h-9">
              <Input 
                placeholder="USERNAME"
                className="pixel-corners bg-background/50 border-primary h-9 rounded-r-none border-r-0 flex-1" 
                value={formData.email} 
                onChange={e => setFormData({...formData, email: e.target.value.split('@')[0]})} 
              />
              <div className="h-9 px-3 bg-primary/20 border-2 border-primary border-l-0 flex items-center justify-center pixel-corners rounded-l-none text-[15px] font-mono text-primary font-bold">
                @enactus.com
              </div>
            </div>
          </div>
          <div className="space-y-2">
            <Label className="pixel-font text-xs">PASSWORD</Label>
            <Input className="pixel-corners bg-background/50 border-primary h-9" type="password" value={formData.password} onChange={e => setFormData({...formData, password: e.target.value})} />
          </div>
          
          <div className="space-y-2">
            <Label className="pixel-font text-xs">CLASS (ROLE)</Label>
            <Select 
                onValueChange={v => setFormData({...formData, role: v, position: 'Member', hrDesignation: 'Member', hrResponsibility: '', title: '', responsibleDepartments: []})}
                defaultValue={formData.role}
                disabled={ordinaryRecruiter}
            >
              <SelectTrigger className="pixel-corners border-primary bg-background/50 h-9"><SelectValue /></SelectTrigger>
              <SelectContent className="pixel-corners border-primary bg-card">
                <SelectItem value="Member">Member</SelectItem>
                {!ordinaryRecruiter && (
                    <>
                        <SelectItem value="Vice Head">Vice Head</SelectItem>
                        <SelectItem value="Head">Head</SelectItem>
                        <SelectItem value="HR">HR</SelectItem>
                        {currentUser?.role === 'super_admin' && ['General President', 'Vice President', 'Operation Director', 'Creative Director'].map(role => <SelectItem key={role} value={role}>{role}</SelectItem>)}
                    </>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label className="pixel-font text-xs">DEPARTMENT</Label>
            <Select 
                onValueChange={v => setFormData({...formData, department: v, position: 'Member', hrDesignation: 'Member', hrResponsibility: '', title: '', responsibleDepartments: []})}
                value={formData.department}
                disabled={recruitDepartments.length <= 1}
            >
              <SelectTrigger className="pixel-corners border-primary bg-background/50 h-9"><SelectValue /></SelectTrigger>
              <SelectContent className="pixel-corners border-primary bg-card">
                {recruitDepartments.map(d => (
                     <SelectItem key={d} value={d}>{d}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          {formData.department === 'HR' && formData.role === 'Member' && canAppointHR && (
            <div className="space-y-2 animate-in fade-in slide-in-from-top-1">
              <Label className="pixel-font text-xs text-secondary">POSITION</Label>
              <Select 
                  onValueChange={v => setFormData({...formData, hrDesignation: v, position: v === 'Team Leader' ? 'Team Leader' : 'Member', hrResponsibility: '', title: '', responsibleDepartments: []})}
                  value={formData.hrDesignation}
              >
                <SelectTrigger className="pixel-corners border-secondary bg-background/50 h-9"><SelectValue /></SelectTrigger>
                <SelectContent className="pixel-corners border-secondary bg-card">
                  <SelectItem value="Member">Member</SelectItem>
                  <SelectItem value="Coordinator">HR Coordinator</SelectItem>
                  <SelectItem value="Team Leader">Team Leader</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Multi-Department Selector for Team Leaders */}
          {canAppointHR && formData.role === 'Member' && formData.department === 'HR' && formData.position === 'Team Leader' && (
            <div className="space-y-2 md:col-span-2 animate-in fade-in slide-in-from-top-2">
              <Label className="pixel-font text-xs text-yellow-400">RESPONSIBLE DEPARTMENTS</Label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2 p-3 bg-yellow-500/5 border border-yellow-500/20 pixel-corners rounded">
                {['IT','PM','PR-FR','Organization','Marketing','Multi-Media','Presentation'].map(dept => {
                  const isSelected = formData.responsibleDepartments.includes(dept);
                  
                  // Define colors for each department
                  let activeClass = 'bg-cyan-500 text-white border-cyan-400';
                  let inactiveClass = 'bg-background/50 text-gray-400 border-cyan-500/30 hover:border-cyan-500/50 hover:text-cyan-300';

                  switch(dept) {
                      case 'PM': 
                          activeClass = 'bg-red-600 text-white border-red-500'; 
                          inactiveClass = 'bg-background/50 text-gray-400 border-red-500/30 hover:border-red-500/50 hover:text-red-400';
                          break;
                      case 'PR-FR':
                          activeClass = 'bg-green-600 text-white border-green-500'; 
                          inactiveClass = 'bg-background/50 text-gray-400 border-green-500/30 hover:border-green-500/50 hover:text-green-400';
                          break;
                      case 'Organization': 
                          activeClass = 'bg-blue-600 text-white border-blue-500'; 
                          inactiveClass = 'bg-background/50 text-gray-400 border-blue-500/30 hover:border-blue-500/50 hover:text-blue-400';
                          break;
                      case 'Marketing': 
                          activeClass = 'bg-pink-600 text-white border-pink-500'; 
                          inactiveClass = 'bg-background/50 text-gray-400 border-pink-500/30 hover:border-pink-500/50 hover:text-pink-400';
                          break;
                      case 'Multi-Media': 
                          activeClass = 'bg-purple-600 text-white border-purple-500'; 
                          inactiveClass = 'bg-background/50 text-gray-400 border-purple-500/30 hover:border-purple-500/50 hover:text-purple-400';
                          break;
                      case 'Presentation': 
                          activeClass = 'bg-orange-600 text-white border-orange-500'; 
                          inactiveClass = 'bg-background/50 text-gray-400 border-orange-500/30 hover:border-orange-500/50 hover:text-orange-400';
                          break;
                  }

                  return (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => {
                        const newDepts = isSelected
                          ? formData.responsibleDepartments.filter(d => d !== dept)
                          : [...formData.responsibleDepartments, dept];
                        setFormData({...formData, responsibleDepartments: newDepts});
                      }}
                      className={`
                        px-3 py-2 text-xs font-mono pixel-corners transition-all border
                        ${isSelected ? activeClass + ' font-bold' : inactiveClass}
                      `}
                    >
                      {dept}
                    </button>
                    );
                })}
              </div>
              {formData.responsibleDepartments.length > 0 && (
                <p className="text-xs text-cyan-400 font-mono">
                  ✓ Selected: {formData.responsibleDepartments.join(', ')}
                </p>
              )}
            </div>
          )}

           {(formData.department === 'IT' || formData.department === 'Multi-Media' || formData.department === 'Presentation') && (
             <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
               <Label className="pixel-font text-xs text-purple-400">TEAM </Label>
               <Select onValueChange={v => setFormData({...formData, team: v})} value={formData.team}>
                 <SelectTrigger className="pixel-corners border-purple-500 bg-background/50 h-9"><SelectValue placeholder="No Team" /></SelectTrigger>
                 <SelectContent className="pixel-corners border-purple-500 bg-card">
                   {formData.department === 'IT' && (
                     <>
                       <SelectItem value="Frontend">Frontend</SelectItem>
                     </>
                   )}
                   {formData.department === 'Multi-Media' && (
                     <>
                       <SelectItem value="Graphics">Graphics</SelectItem>
                       <SelectItem value="Photography">Photography</SelectItem>
                     </>
                   )}
                   {formData.department === 'Presentation' && (
                     <>
                       <SelectItem value="Presentation">Presentation</SelectItem>
                       <SelectItem value="Script Writing">Script Writing</SelectItem>
                     </>
                   )}
                 </SelectContent>
               </Select>
             </div>
           )}

           {canAppointHR && formData.department === 'HR' && formData.role === 'Member' && formData.hrDesignation === 'Coordinator' && (
              <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                <Label className="pixel-font text-xs text-yellow-400">ASSIGN RESPONSIBILITY</Label>
                <Select onValueChange={v => setFormData({...formData, hrResponsibility: v})}>
                  <SelectTrigger className="pixel-corners border-yellow-500 bg-background/50 h-9"><SelectValue placeholder="Select Dept to Manage" /></SelectTrigger>
                  <SelectContent className="pixel-corners border-yellow-500 bg-card">
                    {['IT','PM','PR-FR','Organization','Marketing','Multi-Media','Presentation'].map(d => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
           )}

          <div className="md:col-span-2 pt-2">
            {!recruitDepartments.length && <p className="text-xs text-yellow-400 mb-2">No authorized recruitment department is assigned.</p>}
            <Button onClick={handleCreate} disabled={!recruitDepartments.includes(formData.department)} className="w-full pixel-corners pixel-font py-6">CONFIRM RECRUIT</Button>
          </div>
        </div>
      </DialogContent>
        </Dialog>
          );
        })()}

        {/* Delete Confirmation Modal */}
        <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
          <DialogContent className="pixel-corners border-2 border-destructive bg-card max-w-sm text-center">
            <DialogHeader>
              <DialogTitle className="pixel-font text-destructive text-xl animate-pulse">WARNING!</DialogTitle>
              <DialogDescription className="sr-only">Review the recruitment validation warning.</DialogDescription>
            </DialogHeader>
            <div className="py-4 text-white/80 font-mono text-sm">
              <p>DELETE THIS PLAYER?</p>
              <p className="text-xs text-white/50 mt-1">THIS ACTION CANNOT BE UNDONE.</p>
            </div>
            <div className="flex gap-4 justify-center mt-2">
               <Button variant="ghost" onClick={() => setDeleteId(null)} className="pixel-corners text-white/60">CANCEL</Button>
               <Button variant="destructive" onClick={confirmDelete} className="pixel-corners pixel-font">DESTROY</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

       
      {/* FILTERS & TOOLS */}
      <div className="flex flex-col md:flex-row gap-4">
          <Input 
              placeholder="SEARCH BY NAME..." 
              value={nameFilter}
              onChange={e => setNameFilter(e.target.value)}
              className="md:w-64 pixel-corners bg-background/50 border-primary/50"
          />
          {(() => {
            const canFilter = currentUser && (['HR', 'General President', 'Vice President', 'super_admin', 'Head', 'Vice Head'].includes(currentUser.role) || isDirector || isTeamLeader || isHRCoordinator);
            
            if (!canFilter) return null;
            
            // Filter departments based on role
            let departments = currentDepartments;
            
            if (currentUser?.role === 'Operation Director') {
              departments = operationDepartments;
            } else if (currentUser?.role === 'Creative Director') {
              departments = ['Marketing', 'Multi-Media', 'Presentation', 'Organization'];
            } else if (!isHRHead && isTeamLeader && currentUser?.responsibleDepartments) {
              departments = [...new Set(currentUser.responsibleDepartments.map(canonicalDepartment))].filter(department => currentDepartments.includes(department));
            } else if (isHRCoordinator) {
              const parts = currentUser.title ? currentUser.title.split(' - ') : [];
              const dept = parts.length > 1 ? parts[1].trim() : null;
              if (dept) departments = [canonicalDepartment(dept)];
            } else if (!isHRHead && (currentUser?.role === 'Head' || currentUser?.role === 'Vice Head' || (currentUser?.role === 'HR' && currentUser?.department !== 'HR')) && currentUser?.department) {
              // Direct Heads and department-specific HR Roles
              departments = [canonicalDepartment(currentUser.department)];
            }
            
            // Hide the department selector if they only have ONE department available
            if (departments.length <= 1) return null;
            
            return (
              <Select onValueChange={value => { setDeptFilter(value); setTeamFilter('ALL'); }} value={deptFilter}>
                 <SelectTrigger className="md:w-48 pixel-corners bg-background/50 border-primary/50">
                     <SelectValue placeholder="FILTER DEPT" />
                 </SelectTrigger>
                 <SelectContent className="pixel-corners bg-card border-primary">
                     {/* Only show "ALL DEPTS" for users who can see all departments */}
                     {(isHRHead || currentUser?.role === 'HR' || currentUser?.role === 'General President' || currentUser?.role === 'Vice President' || currentUser?.role === 'super_admin') && (
                       <SelectItem value="ALL">ALL DEPTS</SelectItem>
                     )}
                     {departments.map(d => (
                         <SelectItem key={d} value={d}>{d}</SelectItem>
                     ))}
                 </SelectContent>
               </Select>
            );
          })()}

          {/* TEAM FILTER (Sub-teams) */}
          {(() => {
            // Determine active department: Select filter OR default based on responsibilities
            let activeDept = deptFilter !== 'ALL' ? deptFilter : null;
            
            if (deptFilter === 'ALL' && currentUser) {
              if (isHRCoordinator) {
                const parts = currentUser.title ? currentUser.title.split(' - ') : [];
                activeDept = parts.length > 1 ? parts[1].trim() : null;
              } else if (isTeamLeader && currentUser.responsibleDepartments?.length === 1) {
                activeDept = currentUser.responsibleDepartments[0];
              } else if (['Head', 'Vice Head', 'HR'].includes(currentUser.role) && currentUser.department && currentUser.department !== 'HR') {
                activeDept = currentUser.department;
              } else {
                activeDept = currentUser.department || null;
              }
            }

            if (activeDept && SUB_TEAMS[activeDept]) {
              return (
                <Select onValueChange={setTeamFilter} value={teamFilter}>
                  <SelectTrigger className="md:w-48 pixel-corners bg-background/50 border-accent/50 text-accent">
                    <SelectValue placeholder="FILTER TEAM" />
                  </SelectTrigger>
                  <SelectContent className="pixel-corners bg-card border-accent">
                    <SelectItem value="ALL">ALL TEAMS</SelectItem>
                    {SUB_TEAMS[activeDept].map(t => (
                      <SelectItem key={t} value={t}>{t.toUpperCase()}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              );
            }
            return null;
          })()}
      </div>

      {/* Users List Table */}
      <Card className="bg-card border-2 border-primary pixel-corners">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
          <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-primary/20">
                <TableHead className="text-primary pixel-font text-xs">PLAYER NAME</TableHead>

                <TableHead className="text-primary pixel-font text-xs">POSITION</TableHead>
                {/* Show 'Responsible For' column only for HR Head/Vice Head */}
                {((currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department === 'HR') && (
                  <TableHead className="text-primary pixel-font text-xs">RESPONSIBLE FOR</TableHead>
                )}
                <TableHead className="text-primary pixel-font text-xs">GUILD</TableHead>
                <TableHead className="text-primary pixel-font text-xs">HOURS</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={((currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department === 'HR') ? 5 : 4}
                    className="py-8 text-center text-muted-foreground font-mono text-sm"
                  >
                    NO MEMBERS FOUND
                  </TableCell>
                </TableRow>
              )}
              {/* Map through users array */}
              {filteredUsers.map((u) => (
                <TableRow key={u.id} className="hover:bg-primary/10 border-b border-primary/10">
                  <TableCell className="text-white font-medium pixel-font text-sm">{u.name}</TableCell>

                  <TableCell>
                    {u.department === 'HR' ? (
                      u.role === 'Head' ? (
                        <Badge className="bg-red-500/10 text-red-400 border-red-500/50 pixel-corners font-mono text-[10px] uppercase">
                          Head
                        </Badge>
                      ) : u.role === 'Vice Head' ? (
                        <Badge className="bg-orange-500/10 text-orange-400 border-orange-500/50 pixel-corners font-mono text-[10px] uppercase">
                          Vice Head
                        </Badge>
                      ) : u.position === 'Team Leader' ? (
                        <Badge className="bg-purple-500/10 text-purple-400 border-purple-500/50 pixel-corners font-mono text-[10px] uppercase">
                          Team Leader
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-blue-500/50 text-blue-400 pixel-corners font-mono text-[10px] uppercase bg-blue-500/5">
                          {hrDesignation(u)}
                        </Badge>
                      )
                    ) : (
                      u.title ? (
                        <Badge variant="outline" className={`pixel-corners font-mono text-[10px] uppercase ${
                          u.department === 'IT' ? 'border-cyan-500/50 text-cyan-400 bg-cyan-500/5' :
                          u.department === 'Multi-Media' ? 'border-purple-500/50 text-purple-400 bg-purple-500/5' :
                          u.department === 'Marketing' ? 'border-pink-500/50 text-pink-400 bg-pink-500/5' :
                          u.department === 'Presentation' ? 'border-orange-500/50 text-orange-400 bg-orange-500/5' :
                          u.department === 'PM' ? 'border-red-500/50 text-red-400 bg-red-500/5' :
                          canonicalDepartment(u.department) === 'PR-FR' ? 'border-green-500/50 text-green-400 bg-green-500/5' :
                          u.department === 'Organization' ? 'border-blue-500/50 text-blue-400 bg-blue-500/5' :
                          'border-gray-500/50 text-gray-400 bg-gray-500/5'
                        }`}>
                          {u.title}
                        </Badge>
                      ) : (
                        <span className="text-gray-500 font-mono text-[10px] uppercase">{u.role === 'Member' ? 'MEMBER' : u.role}</span>
                      )
                    )}
                  </TableCell>
                  {/* Show responsible department for HR Coordinators (HR Head/Vice Head view only) */}
                  {((currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department === 'HR') && (
                    <TableCell>
                      {u.position === 'Team Leader' && u.responsibleDepartments && u.responsibleDepartments.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {hrResponsibilities(u).map((dept: string) => (
                            <Badge 
                              key={dept}
                              variant="secondary" 
                              className="pixel-corners border-cyan-500 text-cyan-400 bg-cyan-500/10 text-[9px]"
                            >
                              {dept}
                            </Badge>
                          ))}
                        </div>
                      ) : u.title?.startsWith('HR Coordinator') ? (
                        <Badge variant="secondary" className="pixel-corners border-yellow-500 text-yellow-400 bg-yellow-500/10">
                          {hrResponsibilities(u)[0] || 'N/A'}
                        </Badge>
                      ) : (
                        <span className="text-gray-500 text-xs">-</span>
                      )}
                    </TableCell>
                  )}
                  <TableCell><Badge variant="outline" className="pixel-corners border-accent text-accent">{canonicalDepartment(u.department)}</Badge></TableCell>
                  <TableCell className="text-white pixel-font">{u.hoursApproved === undefined ? '—' : `${formatMinutesToPseudoDecimal(u.hoursApproved)} HRS`}</TableCell>
                  <TableCell className="text-right flex items-center justify-end gap-2">
                    {/* Warning Button - HR department only */}
                    {/* HR Head/Vice Head: Can only warn HR members */}
                    {/* HR Coordinator: Can only warn their assigned dept members */}
                    {(() => {
                      const isHRHead = (currentUser?.role === 'Head' || currentUser?.role === 'Vice Head') && currentUser?.department === 'HR';
                      const isHRCoordinator = currentUser?.role === 'Member' && currentUser?.department === 'HR' && currentUser?.title?.startsWith('HR Coordinator');
                      const isTeamLeader = currentUser?.role === 'Member' && currentUser?.department === 'HR' && currentUser?.position === 'Team Leader';
                      
                      // HR Head/Vice Head: Show button only for HR members
                      if (isHRHead) {
                        return u.role === 'Member' && u.department === 'HR' && (
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => setWarningTarget(u)}
                            className="text-yellow-500 hover:text-yellow-400 hover:bg-yellow-500/10 pixel-corners"
                            title="Issue Warning"
                          >
                            <AlertTriangle className="h-4 w-4" />
                          </Button>
                        );
                      }
                      
                      // HR Coordinator: Show button for their assigned dept members
                      if (isHRCoordinator) {
                        const coordDept = currentUser?.title?.split(' - ')[1];
                        return u.role === 'Member' && sameDepartment(u.department, coordDept) && (
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => setWarningTarget(u)}
                            className="text-yellow-500 hover:text-yellow-400 hover:bg-yellow-500/10 pixel-corners"
                            title="Issue Warning"
                          >
                            <AlertTriangle className="h-4 w-4" />
                          </Button>
                        );
                      }

                      // Team Leader: Show button for members in their responsible departments
                      if (isTeamLeader && currentUser?.responsibleDepartments && currentUser.responsibleDepartments.length > 0) {
                        return u.role === 'Member' && currentUser.responsibleDepartments.some(department => sameDepartment(department, u.department)) && (
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => setWarningTarget(u)}
                            className="text-yellow-500 hover:text-yellow-400 hover:bg-yellow-500/10 pixel-corners"
                            title="Issue Warning"
                          >
                            <AlertTriangle className="h-4 w-4" />
                          </Button>
                        );
                      }
                      
                      // General HR role (if any other HR logic needed)
                      if (currentUser?.role === 'HR' && u.role === 'Member') {
                        return (
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={() => setWarningTarget(u)}
                            className="text-yellow-500 hover:text-yellow-400 hover:bg-yellow-500/10 pixel-corners"
                            title="Issue Warning"
                          >
                            <AlertTriangle className="h-4 w-4" />
                          </Button>
                        );
                      }
                      
                      return null;
                    })()}

                    {/* Delete Button */}
                    {currentUser?.role !== 'super_admin' && (!isHRHead || u.department === 'HR') && <Button variant="ghost" size="sm" onClick={() => setDeleteId(u.id)} className="text-destructive hover:text-white hover:bg-destructive pixel-corners">
                      <Trash2 className="h-4 w-4" />
                    </Button>}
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
          <DialogContent className="pixel-corners border-2 border-yellow-500 bg-card">
              <DialogHeader>
                  <DialogTitle className="pixel-font text-yellow-500 flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 animate-pulse" />
                      ISSUE WARNING
                  </DialogTitle>
                  <DialogDescription className="sr-only">Review existing warnings or record a new warning for this member.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                  <div className="p-3 bg-yellow-500/10 border border-yellow-500/30 pixel-corners text-sm text-yellow-200 font-mono">
                      TARGET: <span className="font-bold">{warningTarget?.name}</span> ({warningTarget?.department})
                  </div>

                  {/* Existing Warnings List */}
                  {warningTarget?.warnings && warningTarget.warnings.length > 0 && (
                    <div className="space-y-2">
                      <Label className="pixel-font text-[10px] text-yellow-500/70">EXISTING WARNINGS</Label>
                      <div className="max-h-32 overflow-y-auto space-y-2 pr-1">
                        {warningTarget.warnings.map((w, idx: number) => (
                          <div key={idx} className="bg-black/40 border border-yellow-500/20 p-2 pixel-corners flex justify-between items-start gap-2">
                            <div className="flex-1">
                              <p className="text-[10px] text-white/90 leading-tight font-mono">{w.reason}</p>
                              <p className="text-[8px] text-white/40 font-mono mt-1">{new Date(w.date).toLocaleDateString()}</p>
                            </div>
                            <button 
                              onClick={() => deleteWarning(idx)}
                              className="text-red-500 hover:text-red-400 p-1 hover:bg-red-500/10 pixel-corners transition-colors"
                              title="Delete this warning"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                      <Label className="pixel-font text-xs">NEW WARNING REASON</Label>
                      <Input 
                        value={warningReason}
                        onChange={e => setWarningReason(e.target.value)}
                        placeholder="e.g. Inactivity, violation of rules..."
                        className="pixel-corners bg-background/50 border-white/20"
                      />
                  </div>
                  <Button onClick={issueWarning} className="w-full bg-yellow-600 hover:bg-yellow-500 text-black pixel-corners pixel-font font-bold">
                      CONFIRM NEW WARNING
                  </Button>
              </div>
          </DialogContent>
      </Dialog>
    </div>
  );
}
