"use client";

// Import hooks and API
import { useState, useEffect } from 'react';
import { apiError } from '@/lib/apiError';
import { departments as currentDepartments, sameDepartment } from '@/lib/departments';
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
import api from '@/lib/api';
import type { User, HourLog } from '@/types';
import { useRouter } from 'next/navigation';
import { useNotification } from '@/components/ui/notification';
import { parseHRInputToMinutes, formatMinutesToPseudoDecimal, formatMinutesToDisplay } from '@/lib/timeUtils';
// Import UI components
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Trash2, RefreshCcw } from 'lucide-react';
import { playClickSound, playSpaceLoginSound, playErrorSound } from '@/lib/sounds';

// Force dynamic rendering - disable Next.js caching
export const dynamic = 'force-dynamic';

// Define HoursPage Component
export default function HoursPage() {
  const router = useRouter();
  const { showNotification, showConfirm } = useNotification();
  // State for hours list
  const [hours, setHours] = useState<HourLog[]>([]);
  // State for form inputs
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  // State for user info (to determine roles)
  const [user, setUser] = useState<User | null>(null);
  // State for department filter (History)
  const [selectedDept, setSelectedDept] = useState<string>('All');
  
  // State for assigning hours (Leaders)
  const [assignableUsers, setAssignableUsers] = useState<User[]>([]);
  const [targetUserId, setTargetUserId] = useState<string>('');
  
  // State for search (Autocomplete)
  const [searchQuery, setSearchQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  
  // State for deduct mode (HR only)
  const [isDeduct, setIsDeduct] = useState(false);
  // State for recalculation loading
  const [isRecalculating, setIsRecalculating] = useState(false);

  // Filter users based on search query
  const filteredUsers = assignableUsers.filter(u => 
    u.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleUserSelect = (u: User) => {
    setTargetUserId(u.id);
    setSearchQuery(u.name);
    setShowResults(false);
  };

  // Effect on mount: load user and fetch hours
  useEffect(() => {
    const u = JSON.parse(sessionStorage.getItem('user') || '{}');
    setUser(u);
    
    // Restrict Access: Only active authorized leaders/HR/observers (never retired Directors)
    const isTeamLeader = isEffectiveHRTeamLeader(u);
    const isHRCoordinator = !isTeamLeader && isEffectiveHRCoordinator(u);
    const isRestrictedHR = isRestrictedLegacyHR(u);
    const isGuest = u.role === 'guest';

    if (isRetiredDirector(u) || (!['Head', 'Vice Head', 'General President', 'Vice President', 'super_admin'].includes(u.role) && !isHRCoordinator && !isTeamLeader && !isRestrictedHR && !isGuest)) {
       router.push('/dashboard');
       return;
    }

    fetchHours();
    
    // If authorized to grant hours, fetch assignable members (never for Hours observers or R7 restricted legacy HR)
    const isObserver = ['General President', 'Vice President', 'super_admin'].includes(u.role);
    const hasTLNonHRScope = isTeamLeader &&
      effectiveTeamLeaderDepartments(u.responsibleDepartments).some((dept) => currentDepartments.includes(dept));
    if (!isObserver && !isRestrictedHR && (isHRLeadership(u) || ['Head', 'Vice Head'].includes(u.role) || (isHRCoordinator && !isTeamLeader) || hasTLNonHRScope)) {
       fetchAssignableUsers(u);
    }
  }, [router]);

  const fetchAssignableUsers = async (actor: User) => {
    try {
      const { data } = await api.get('/users');
      // Filter strictly for eligible Members (plus legacy role='HR' HR-dept Coordinators for HR leadership oversight);
      // restrict current & confirmed legacy Coordinators to their assigned department;
      // exclude HR Members / HR Coordinators / self from Team Leader grant pickers.
      const actorIsHRLeader = isHRLeadership(actor);
      const actorIsTL = isEffectiveHRTeamLeader(actor);
      const actorIsCoord = !actorIsTL && isEffectiveHRCoordinator(actor);
      const coordDept = actorIsCoord ? resolveCoordinatorDepartment(actor) : null;
      setAssignableUsers(data.filter((u: User) => {
        const eligibleTarget = u.role === 'Member' || (actorIsHRLeader && u.department === 'HR' && u.role === 'HR');
        if (!eligibleTarget) return false;
        if (actorIsHRLeader && u.department !== 'HR') return false;
        if (actorIsTL && (u.department === 'HR' || isHRCoordinatorTarget(u) || u.id === actor.id)) return false;
        if (actorIsCoord && (!coordDept || !sameDepartment(u.department, coordDept))) return false;
        return true;
      }));
    } catch (error) {
       console.error(error);
    }
  };

  // Fetch hours logs from backend
  const fetchHours = async (dept?: string) => {
    try {
      // Construct URL with query param if dept is provided
      const url = dept && dept !== 'All' ? `/hours?department=${dept}` : '/hours';
      const { data } = await api.get(url);
      
      console.log('📊 Raw hours data from backend:', data);
      console.log('📊 Total hours received:', data.length);
      
      // Filter list to Members, Guests, and legacy HR Coordinator profiles (backend enforces actor scope)
      const filtered = data.filter((log: HourLog) => log.user?.role === 'Member' || log.user?.role === 'guest' || log.user?.role === 'HR');
      console.log('📊 Filtered hours (Members/Guests):', filtered);
      console.log('📊 Filtered count:', filtered.length);
      
      setHours(filtered);
    } catch (error) {
      console.error('❌ Error fetching hours:', error);
    }
  };

  // Handle Filter Change
  const handleFilterChange = (value: string) => {
    setSelectedDept(value);
    fetchHours(value);
  };

  // Handler to submit new hours (or deduct if isDeduct)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Client-side guards before hitting the server
    // Parse pseudo-decimal input: "55.4" → 3340 total minutes
    const totalMinutes = parseHRInputToMinutes(amount);

    if (totalMinutes <= 0) {
      playErrorSound();
      showNotification('Please enter a valid time (e.g. 1.30 = 1h 30m).', 'error');
      return;
    }
    if (!description || description.trim().length < 3) {
      playErrorSound();
      showNotification('Please enter a description (at least 3 characters).', 'error');
      return;
    }
    if (isHoursObserver) {
      playErrorSound();
      showNotification('This account has observation-only access in Hours.', 'error');
      return;
    }
    if (isTeamLeader && (!targetUserId || targetUserId === user?.id)) {
      playErrorSound();
      showNotification('Team Leaders cannot log hours for themselves.', 'error');
      return;
    }
    if (canGrant && !targetUserId) {
      playErrorSound();
      showNotification('Please select a member first.', 'error');
      return;
    }

    try {
      // POST to /hours — send total minutes (integer)
      const payload = { 
        amount: isDeduct ? -totalMinutes : totalMinutes, 
        description: description.trim(), 
        targetUserId: targetUserId || undefined 
      };
      
      await api.post('/hours', payload);
      playSpaceLoginSound();
      // Reset form fields
      setAmount('');
      setDescription('');
      setTargetUserId(''); // Reset selection
      setSearchQuery(''); // Reset search query
      setIsDeduct(false); // Reset deduct mode
      // Refresh list
      fetchHours(selectedDept);
    } catch (caught) {
      playErrorSound();
      const error = apiError(caught);
      // Log the full server response to see exactly which field failed
      console.error('Hours submit error:', error);
      console.error('Server response:', JSON.stringify(error.response?.data, null, 2));
      const respData = error.response?.data;
      if (respData?.errors && Array.isArray(respData.errors)) {
        const msg = respData.errors.map((e) => `${e.field ? e.field + ': ' : ''}${e.message}`).join(' | ');
        showNotification(`Error: ${msg}`, 'error');
      } else {
        showNotification(`Error: ${respData?.message || 'Failed to submit hours.'}`, 'error');
      }
    }
  };

  // 🗑️ DELETE LOG
  const handleDelete = async (id: string) => {
    showConfirm({
      title: 'DELETE LOG',
      message: 'Are you sure you want to delete this log? This will update the crew member\'s total hours permanently.',
      confirmText: 'YES, DELETE',
      cancelText: 'ABORT',
      onConfirm: async () => {
        try {
          await api.delete(`/hours/${id}`);
          playClickSound();
          fetchHours(selectedDept);
          showNotification('Log deleted successfully', 'success');
        } catch (error) {
           playErrorSound();
           console.error(error);
           showNotification('Failed to delete log', 'error');
        }
      }
    });
  };

  // 🔄 RECALCULATE TOTALS
  const handleRecalculate = async () => {
    if (!targetUserId) {
      playErrorSound();
      showNotification('Please select a crew member to recalculate first.', 'error');
      return;
    }
    
    setIsRecalculating(true);
    try {
      const { data } = await api.post('/hours/recalculate/sync', { userId: targetUserId });
      playSpaceLoginSound();
      showNotification(`Recalculation complete! Total: ${formatMinutesToPseudoDecimal(data.totalHours)} hrs | ${data.tasksCompleted} missions`, 'success');
      
      // 🧬 If we recalculated OURSELVES, update local session storage immediately
      if (user && targetUserId === user.id) {
          const updatedUser = { 
            ...user, 
            hoursApproved: data.totalHours, 
            tasksCompleted: data.tasksCompleted, 
            points: data.totalPoints 
          };
          sessionStorage.setItem('user', JSON.stringify(updatedUser));
          // We can't easily force-refresh the Navbar/Sidebar from here, 
          // but clicking back to Dashboard will fetch fresh anyway.
      }

      fetchHours(selectedDept);
    } catch (error) {
       playErrorSound();
       console.error(error);
       showNotification('Recalculation failed', 'error');
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      // PUT request to update status to 'Approved'
      await api.put(`/hours/${id}`, 
        { status: 'Approved' }
      );
      playSpaceLoginSound();
      fetchHours(selectedDept);
    } catch (error) {
      playErrorSound();
      console.error(error);
    }
  };

  const isHoursObserver = Boolean(user && ['General President', 'Vice President', 'super_admin'].includes(user.role));
  const isTeamLeader = isEffectiveHRTeamLeader(user);
  const isHRCoordinator = Boolean(user && !isTeamLeader && isEffectiveHRCoordinator(user));
  const isRestrictedHR = isRestrictedLegacyHR(user);
  const tlEffectiveDepartments = isTeamLeader
    ? effectiveTeamLeaderDepartments(user?.responsibleDepartments).filter((department) => currentDepartments.includes(department))
    : [];
  const canGrant = Boolean(
    user &&
    !isHoursObserver &&
    !isRestrictedHR &&
    (
      isHRLeadership(user) ||
      (isTeamLeader && tlEffectiveDepartments.length > 0) ||
      (isHRCoordinator && Boolean(resolveCoordinatorDepartment(user)))
    )
  );
  const canRecalculate = Boolean(
    user &&
    !isHoursObserver &&
    !isTeamLeader &&
    !isHRCoordinator &&
    !isRestrictedHR &&
    isHRLeadership(user)
  );
  const isMember = Boolean(user && !isTeamLeader && !isRestrictedHR && (user.role === 'Member' || user.role === 'guest'));

  // Show form if canGrant (authorized HR leadership, TL with non-HR depts, or confirmed Coordinator) OR isMember (non-TL Self-Log).
  // Observers (GP/VP/super_admin), R7 restricted legacy HR, non-HR Heads/Directors, and empty TLs do NOT see the form.
  const shouldShowForm = canGrant || isMember;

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
                ENACTUS PORTAL // MISSION HOURS
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-orbitron font-bold text-white tracking-[0.16em] uppercase mt-1 drop-shadow-[0_0_20px_rgba(255,255,255,0.25)]">
              MISSION HOURS LOG
            </h1>
            <p className="text-xs text-slate-300 mt-1 font-normal tracking-wide">
              Record, monitor, and verify chapter volunteer and mission hours.
            </p>
          </div>

          {/* Quick Summary Pill / Status Indicator */}
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <div className="px-3.5 py-1.5 rounded-full bg-[#060B19]/80 border border-[#FFBF10]/30 text-[#FFBF10] text-[11px] font-orbitron font-semibold tracking-wider flex items-center gap-2 shadow-[0_0_15px_rgba(255,191,16,0.15)]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>{hours.length} SESSIONS LOGGED</span>
            </div>
          </div>
        </div>
      </div>
      
      {/* Submission Form Card */}
      {shouldShowForm && (
      <Card className="rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_45px_rgba(255,191,16,0.12)] relative z-20 overflow-visible py-5 gap-0">
        {/* Specular Top Edge Highlight */}
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/40 to-transparent pointer-events-none rounded-t-2xl" />

        <CardHeader className="border-b border-[#FFBF10]/20 pb-3 px-6">
          <CardTitle className="text-[#FFBF10] font-orbitron text-sm font-bold tracking-[0.16em] uppercase flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FFBF10]" />
            {canGrant ? 'ASSIGN MISSION HOURS' : 'LOG NEW SESSION'}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5 px-6">
          <form onSubmit={handleSubmit} className="flex flex-col lg:flex-row flex-wrap gap-4 lg:items-end">
            
            {/* User Search for HR (Autocomplete Input) */}
            {canGrant && (
              <div className="w-full lg:w-64 space-y-2 relative">
                <div className="flex justify-between items-center">
                  <label className="text-[11px] text-[#FFBF10] font-orbitron font-semibold tracking-[0.14em] uppercase">
                    CREW SEARCH
                  </label>
                  {/* Recalculate Button for HR/Board */}
                  {canRecalculate && targetUserId && (
                    <Button
                      type="button"
                      onClick={() => {
                        playClickSound();
                        handleRecalculate();
                      }}
                      disabled={isRecalculating}
                      variant="ghost" 
                      size="sm"
                      className="h-6 px-2.5 text-[10px] font-orbitron font-semibold tracking-wider text-[#FFBF10] hover:text-[#FFD043] hover:bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-md gap-1.5 transition-all"
                      title="Fix total hours by re-summing all approved logs"
                    >
                      <RefreshCcw className={`w-3 h-3 ${isRecalculating ? 'animate-spin' : ''}`} />
                      {isRecalculating ? 'SYNCING...' : 'RECALC TOTAL'}
                    </Button>
                  )}
                </div>
                <div className="relative">
                  <Input 
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setShowResults(true);
                      setTargetUserId(''); // Clear selection if typing new search
                    }}
                    onFocus={() => setShowResults(true)}
                    placeholder="TYPE NAME..."
                    className="h-10 rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white placeholder:text-slate-500 font-mono text-sm w-full focus:border-[#FFBF10] focus:ring-1 focus:ring-[#FFBF10]/40 selection:bg-[#FFBF10] selection:text-[#02040A] transition-colors [color-scheme:dark]"
                  />
                  {/* Results List */}
                  {showResults && searchQuery && (
                    <div className="absolute top-full left-0 z-50 w-full max-h-48 overflow-y-auto rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 mt-1 shadow-2xl divide-y divide-slate-800/80">
                       {filteredUsers.length > 0 ? (
                         filteredUsers.map(u => (
                           <div 
                             key={u.id} 
                             className="p-2.5 hover:bg-[#FFBF10]/15 cursor-pointer text-sm font-mono text-white transition-colors flex items-center justify-between"
                             onClick={() => {
                               playClickSound();
                               handleUserSelect(u);
                             }}
                           >
                             <span className="font-medium text-slate-100">{u.name}</span>
                             <span className="text-xs text-[#FFBF10]/80 font-orbitron uppercase tracking-wider">({u.role})</span>
                           </div>
                         ))
                       ) : (
                         <div className="p-3 text-xs text-slate-400 font-orbitron text-center uppercase tracking-wider">
                           NO CREW MEMBERS FOUND
                         </div>
                       )}
                    </div>
                  )}
                  {/* Overlay to close results when clicking outside */}
                  {showResults && <div className="fixed inset-0 z-40" onClick={() => setShowResults(false)}></div>}
                </div>
              </div>
            )}

            {/* Mission Description */}
            <div className="flex-1 w-full space-y-2">
              <label className="text-[11px] text-[#FFBF10] font-orbitron font-semibold tracking-[0.14em] uppercase">
                MISSION DESCRIPTION
              </label>
              <Input 
                value={description} 
                onChange={(e) => setDescription(e.target.value)} 
                placeholder="WHAT WAS ACCOMPLISHED?" 
                className="h-10 rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white placeholder:text-slate-500 text-sm focus:border-[#FFBF10] focus:ring-1 focus:ring-[#FFBF10]/40 selection:bg-[#FFBF10] selection:text-[#02040A] transition-colors [color-scheme:dark]"
              />
            </div>

            {/* HH.MM */}
            <div className="w-36 space-y-2">
              <label className="text-[11px] text-[#FFBF10] font-orbitron font-semibold tracking-[0.14em] uppercase">
                HH.MM
              </label>
              <Input 
                type="text" 
                inputMode="decimal"
                value={amount} 
                onChange={(e) => {
                  // Allow only digits and a single dot
                  const v = e.target.value;
                  if (/^\d*\.?\d{0,2}$/.test(v) || v === '') setAmount(v);
                }} 
                placeholder="1.30" 
                className="h-10 rounded-lg bg-[#060B19]/90 border border-slate-700/80 text-white placeholder:text-slate-500 font-mono text-sm focus:border-[#FFBF10] focus:ring-1 focus:ring-[#FFBF10]/40 selection:bg-[#FFBF10] selection:text-[#02040A] transition-colors [color-scheme:dark]"
              />
              <p className="text-[10px] text-slate-400 font-mono">e.g. 1.30 = 1h 30m</p>
            </div>

            {/* Deduct toggle and submit — side by side */}
            <div className="flex gap-2 items-end">
              {canGrant && (
                <div className="flex flex-col gap-2 items-center justify-center shrink-0">
                  <label className="text-[11px] text-[#FFBF10] font-orbitron font-semibold tracking-[0.14em] uppercase">
                    {isDeduct ? 'DEDUCT' : 'ADD'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setIsDeduct(!isDeduct);
                    }}
                    className="relative w-16 h-10 rounded-lg bg-[#060B19]/90 border border-slate-700/80 hover:border-[#FFBF10]/50 cursor-pointer outline-none transition-colors p-1"
                    title={isDeduct ? 'Switch to Add mode' : 'Switch to Deduct mode'}
                  >
                    <div className={`absolute top-1/2 -translate-y-1/2 w-7 h-7 rounded-md transition-all duration-300 flex items-center justify-center font-orbitron text-[9px] font-bold ${
                      isDeduct 
                        ? 'left-8 bg-red-500 text-white shadow-[0_0_12px_rgba(239,68,68,0.6)]' 
                        : 'left-1 bg-emerald-500 text-[#02040A] shadow-[0_0_12px_rgba(16,185,129,0.6)]'
                    }`}>
                      {isDeduct ? '-' : '+'}
                    </div>
                  </button>
                </div>
              )}
              <Button 
                type="submit" 
                disabled={!!canGrant && !targetUserId}
                className={`flex-1 sm:flex-none h-10 px-6 rounded-lg font-orbitron font-bold text-xs uppercase tracking-[0.16em] transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                  canGrant && isDeduct
                    ? 'bg-red-600 hover:bg-red-500 text-white shadow-[0_0_22px_rgba(239,68,68,0.35)] active:scale-[0.99]'
                    : 'bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] shadow-[0_0_22px_rgba(255,191,16,0.28)] active:scale-[0.99]'
                }`}
              >
                {canGrant ? (isDeduct ? 'DEDUCT HOURS' : 'GRANT HOURS') : 'LOG HOURS'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      )}

      {/* List of Hours Logs — Cosmic Glassmorphic Card */}
      <Card className="rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_45px_rgba(255,191,16,0.12)] relative z-10 overflow-hidden py-5 gap-0">
        {/* Specular Top Edge Highlight */}
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/40 to-transparent pointer-events-none rounded-t-2xl" />

        <CardHeader className="border-b border-[#FFBF10]/20 pb-3 px-6 flex flex-row justify-between items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FFBF10]" />
            <CardTitle className="text-white font-orbitron font-bold text-sm tracking-[0.16em] uppercase">
              SESSION HISTORY
            </CardTitle>
          </div>
          
          {/* Department Filter for GP / VP / Team Leaders */}
          {(() => {
            const filterTL = isEffectiveHRTeamLeader(user);
            const isCoord = Boolean(user && !filterTL && isEffectiveHRCoordinator(user));
            const restricted = isRestrictedLegacyHR(user);
            const canFilter = !restricted && !isCoord && (user?.role === 'General President' || user?.role === 'Vice President' || filterTL);
            
            if (!canFilter) return null;
            
            // Filter departments based on role
            let departments = currentDepartments;
            
            if (filterTL) {
              departments = effectiveTeamLeaderDepartments(user?.responsibleDepartments).filter(department => currentDepartments.includes(department));
            }
            
            return (
              <div className="w-52">
                <Select value={selectedDept} onValueChange={(val) => {
                  playClickSound();
                  handleFilterChange(val);
                }}>
                  <SelectTrigger className="w-full rounded-lg border border-slate-700/80 bg-[#060B19]/90 hover:border-[#FFBF10]/60 text-xs font-orbitron text-[#FFBF10] h-9 focus-visible:ring-1 focus-visible:ring-[#FFBF10]/40 transition-colors">
                    <SelectValue placeholder="FILTER SECTOR" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl bg-[#0B132B]/95 backdrop-blur-xl border border-[#FFBF10]/30 shadow-2xl text-slate-200 font-orbitron text-xs">
                    {/* Only show "ALL SECTORS" for users who can see all responsible departments */}
                    {(user?.role === 'General President' || user?.role === 'Vice President' || filterTL) && (
                      <SelectItem value="All" className="focus:bg-[#FFBF10]/15 focus:text-white cursor-pointer py-2">
                        ALL SECTORS
                      </SelectItem>
                    )}
                    {departments.map(d => (
                      <SelectItem key={d} value={d} className="focus:bg-[#FFBF10]/15 focus:text-white cursor-pointer py-2">
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          })()}
          
          {/* Static Badge for Heads indicating they are viewing their Sector */}
          {(user?.role === 'Head' || user?.role === 'Vice Head') && (
            <Badge variant="outline" className="rounded-full border border-[#FFBF10]/40 bg-[#FFBF10]/10 text-[#FFBF10] text-xs font-orbitron tracking-wider px-3.5 py-1">
              SECTOR: {user.department || 'MULTIPLE'}
            </Badge>
          )}

        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table className="min-w-[650px]">
              <TableHeader>
                <TableRow className="bg-[#060B19]/80 hover:bg-[#060B19]/80 border-b border-slate-800">
                  <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5 pl-6">DATE</TableHead>
                  <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">CREW MEMBER</TableHead>
                  <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">ACTIVITY</TableHead>
                  <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">TIME</TableHead>
                  <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5">STATUS</TableHead>
                  {/* Show Action column for HR (Validate / Delete) */}
                  {canGrant && (
                    <TableHead className="text-[#FFBF10] font-orbitron text-[11px] uppercase tracking-[0.14em] py-3.5 text-right pr-6">ACTIONS</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {hours.length === 0 ? (
                  <TableRow className="hover:bg-transparent border-b border-slate-800/60">
                    <TableCell colSpan={canGrant ? 6 : 5} className="text-center py-12 text-slate-400 font-orbitron text-xs uppercase tracking-wider">
                      NO SESSION LOGS RECORDED
                    </TableCell>
                  </TableRow>
                ) : (
                  hours.map((log) => (
                    <TableRow key={log.id} className="hover:bg-[#FFBF10]/[0.04] border-b border-slate-800/60 font-mono text-xs transition-colors">
                      <TableCell className="text-slate-300 font-mono pl-6">
                        {log.createdAt ? new Date(log.createdAt).toLocaleDateString() : '—'}
                      </TableCell>
                      <TableCell className="text-white font-medium">
                        {log.user?.name || '—'}
                      </TableCell>
                      <TableCell className="text-slate-300 max-w-xs truncate">
                        {log.description}
                      </TableCell>
                      <TableCell className={log.amount < 0 ? 'text-red-400 font-bold font-mono' : 'text-[#FFBF10] font-semibold font-mono'}>
                        {formatMinutesToDisplay(log.amount)}
                        <span className="text-slate-500 text-[10px] ml-1.5 font-normal">({formatMinutesToPseudoDecimal(log.amount)})</span>
                      </TableCell>
                      <TableCell>
                        <Badge 
                          variant="outline" 
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-orbitron uppercase tracking-wider font-semibold border ${
                            log.status === 'Approved' 
                              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.15)]' 
                              : log.status === 'Pending'
                              ? 'bg-[#FFBF10]/10 border-[#FFBF10]/40 text-[#FFBF10] shadow-[0_0_10px_rgba(255,191,16,0.15)]'
                              : 'bg-red-500/10 border-red-500/40 text-red-400'
                          }`}
                        >
                          {log.status.toUpperCase()}
                        </Badge>
                      </TableCell>
                      {/* Action Buttons for HR only */}
                      {canGrant && (
                        <TableCell className="text-right pr-6">
                          <div className="flex justify-end items-center gap-2">
                            {log.status === 'Pending' && (
                              <Button 
                                size="sm" 
                                onClick={() => {
                                  playClickSound();
                                  handleApprove(log.id);
                                }} 
                                className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-md h-7 px-3 text-[10px] font-orbitron uppercase tracking-wider font-bold shadow-[0_0_12px_rgba(16,185,129,0.3)] transition-all"
                              >
                                VALIDATE
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                playClickSound();
                                handleDelete(log.id);
                              }}
                              className="h-7 w-7 p-0 rounded-md text-red-400 hover:text-red-300 hover:bg-red-500/15 transition-colors"
                              title="Delete log and update crew member total"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
