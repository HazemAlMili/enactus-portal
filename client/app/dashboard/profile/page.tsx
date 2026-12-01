"use client";

import { useEffect, useState } from 'react';
import { apiError } from '@/lib/apiError';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { User, Shield, Briefcase, Mail, Trophy, Lock, KeyRound, CheckCircle, AlertCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Image from 'next/image';
import api from '@/lib/api';
import { formatMinutesToPseudoDecimal } from '@/lib/timeUtils';
import { hrDesignation, hrResponsibilities, isEffectiveHRCoordinator, isEffectiveHRTeamLeader, isRestrictedLegacyHR } from '@/lib/hrIdentity';
import { canonicalDepartment } from '@/lib/departments';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';

// Force dynamic rendering - disable Next.js caching
export const dynamic = 'force-dynamic';

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  position?: 'Member' | 'Team Leader';
  title?: string;
  responsibleDepartments?: string[];
  level: number;
  tasksCompleted: number;
  hoursApproved: number;
  avatar?: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showNotification, setShowNotification] = useState(false);
  const [notification, setNotification] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setNotification({ type, text });
    setShowNotification(true);
  };

  useEffect(() => {
    let active = true;
    let redirectTimer: ReturnType<typeof setTimeout> | null = null;

    const fetchProfile = async () => {
      try {
        // Fetch fresh user data from /api/auth/me
        const res = await api.get('/auth/me');
        if (!active) return;
        setProfile(res.data);
        setError(null);
      } catch (caught) {
        if (!active) return;
        const err = apiError(caught);
        console.error("❌ Failed to fetch profile:", err);
        const errorMessage = err.response?.data?.message || err.message || 'Failed to load profile';
        setError(errorMessage);
        if (err.response?.status === 401 || err.response?.status === 403) {
          sessionStorage.clear();
          redirectTimer = setTimeout(() => { router.push('/'); }, 2000);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchProfile();

    return () => {
      active = false;
      if (redirectTimer !== null) {
        clearTimeout(redirectTimer);
      }
    };
  }, [router]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Limit to 4MB to reflect reasonable Base64 payload for MongoDB (16MB doc limit)
    if (file.size > 4 * 1024 * 1024) {
      showMessage('error', 'Image too large. Max 4MB.');
      return;
    }

    setUploading(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const base64 = reader.result as string;
        console.log('📤 Uploading avatar, size:', base64.length, 'chars');

        const res = await api.put('/users/avatar', { avatar: base64 });
        console.log('✅ Avatar uploaded successfully');

        setProfile(res.data);

        // Update sessionStorage with new avatar
        const storedUser = JSON.parse(sessionStorage.getItem('user') || '{}');
        storedUser.avatar = res.data.avatar;
        sessionStorage.setItem('user', JSON.stringify(storedUser));

        showMessage('success', 'Avatar updated successfully!');
      } catch (caught) {
        const err = apiError(caught);
        console.error("❌ Upload failed:", err);
        console.error("Error response:", err.response?.data);

        const errorMsg = err.response?.data?.message || err.message || 'Upload failed';
        showMessage('error', `Upload failed: ${errorMsg}`);
      } finally {
        setUploading(false);
      }
    };
    reader.onerror = () => {
      console.error('❌ Failed to read file');
      showMessage('error', 'Failed to read image file');
      setUploading(false);
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteAvatar = async () => {
    setShowDeleteConfirm(false); // Close confirmation dialog

    setUploading(true);
    try {
      // Send null avatar to delete it
      const res = await api.put('/users/avatar', { avatar: null });
      console.log('✅ Avatar deleted successfully');

      setProfile(res.data);

      // Update sessionStorage
      const storedUser = JSON.parse(sessionStorage.getItem('user') || '{}');
      storedUser.avatar = null;
      sessionStorage.setItem('user', JSON.stringify(storedUser));

      showMessage('success', 'Avatar deleted successfully!');
    } catch (caught) {
      const err = apiError(caught);
      console.error("❌ Delete failed:", err);
      const errorMsg = err.response?.data?.message || err.message || 'Delete failed';
      showMessage('error', `Delete failed: ${errorMsg}`);
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="font-orbitron text-xs sm:text-sm tracking-[0.22em] text-[#FFBF10] uppercase animate-pulse">
          LOADING IDENTITY RECORD...
        </div>
      </div>
    );
  }

  // Show error state instead of blank screen!
  if (error || !profile) {
    return (
      <div className="flex h-[80vh] items-center justify-center p-4">
        <Card className="relative backdrop-blur-2xl bg-[#0B1638]/85 border border-red-500/45 shadow-[0_0_45px_rgba(239,68,68,0.2)] rounded-2xl max-w-md w-full overflow-hidden py-0">
          <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-red-400/70 to-transparent pointer-events-none" />
          <CardHeader className="pt-6 pb-3 border-b border-red-500/20">
            <CardTitle className="font-orbitron text-base tracking-[0.14em] text-red-400 uppercase">
              ERROR: ACCESS DENIED
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 pt-5 pb-6">
            <p className="text-slate-200 font-orbitron text-xs sm:text-sm leading-relaxed">
              {error || 'Profile data not available'}
            </p>
            <div className="p-3.5 bg-red-950/40 border border-red-500/30 rounded-xl space-y-1">
              <p className="text-[11px] font-orbitron text-slate-400">
                Debug Info:
              </p>
              <p className="text-xs font-orbitron text-slate-200">
                • Token: {sessionStorage.getItem('user') ? 'Session: Present' : 'Session: Missing'}
              </p>
              <p className="text-xs font-orbitron text-slate-200">
                • User Storage: {sessionStorage.getItem('user') ? 'Present' : 'Missing'}
              </p>
              <p className="text-xs font-orbitron text-slate-200">
                • Profile Data: {profile ? 'Loaded' : 'Not Loaded'}
              </p>
            </div>
            <p className="text-xs text-slate-400 font-orbitron">
              Redirecting to login in 2 seconds...
            </p>
            <button
              onClick={() => router.push('/')}
              className="w-full rounded-lg bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] px-4 py-2.5 font-orbitron font-bold tracking-[0.14em] text-xs uppercase transition-all shadow-[0_0_20px_rgba(255,191,16,0.3)]"
            >
              GO TO LOGIN NOW
            </button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Determine Role Type
  const isBoss = ['Head', 'Vice Head', 'General President', 'Vice President', 'Operation Director', 'Creative Director', 'super_admin'].includes(profile.role);

  // Calculate Level Progress
  // Members: Fast leveling (10 Hours per level). Bosses: Maxed out.
  const hoursPerLevel = 10;
  const hoursEquivalent = Math.floor((profile.hoursApproved || 0) / 60);
  const rawLevel = Math.floor(hoursEquivalent / hoursPerLevel) + 1;

  const displayLevel = isBoss ? "99+" : rawLevel;
  const levelTitle = isBoss ? "COMMAND STATUS" : `CLEARANCE LEVEL ${displayLevel}`;

  // Progress Bar: Bosses always 100%, Members calculated based on 10 Hours cycle
  const currentLevelProgress = isBoss ? 100 : (hoursEquivalent % hoursPerLevel) / hoursPerLevel * 100;

  // Hours Display: Bosses show 100+, Members show pseudo-decimal
  const displayHours = profile.hoursApproved;

  // Dynamic Role Colors translated to Cosmic Palette
  const roleColor = ['Head', 'Vice Head', 'General President', 'Vice President'].includes(profile.role)
    ? 'text-[#FFBF10] border-[#FFBF10]/60'
    : ['Operation Director', 'Creative Director'].includes(profile.role)
      ? 'text-blue-300 border-blue-400/60'
      : profile.role === 'HR'
        ? 'text-amber-300 border-amber-400/60'
        : 'text-blue-300 border-blue-400/50';

  return (
    <>
      <div className="max-w-6xl mx-auto space-y-6 p-2 sm:p-4 md:p-6">

        {/* Page Title */}
        <div className="flex items-center gap-3.5 border-b border-[#FFBF10]/20 pb-5">
          <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0 shadow-[0_0_16px_rgba(255,191,16,0.15)]">
            <User className="w-5 h-5 sm:w-6 sm:h-6 text-[#FFBF10]" />
          </div>
          <div className="min-w-0">
            <h1 className="font-orbitron text-xl sm:text-2xl font-extrabold tracking-[0.16em] text-white uppercase drop-shadow-[0_0_18px_rgba(255,255,255,0.28)] truncate">
              CREW PROFILE
            </h1>
            <p className="font-orbitron text-[10px] sm:text-xs tracking-[0.18em] text-slate-300/75 uppercase mt-1 truncate">
              PERSONNEL FILE #{profile.id.slice(-6).toUpperCase()}
            </p>
          </div>
        </div>

        {/* MAIN IDENTITY BANNER */}
        <Card className={`${COSMIC_CLASSES.card} py-0`}>
          {/* Top Specular Edge Highlight */}
          <div className={COSMIC_CLASSES.cardSpecular} />
          {/* Background Atmospheric Glow */}
          <div className="absolute top-0 right-0 p-32 bg-[#FFBF10]/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />

          <CardContent className="p-6 md:p-8 flex flex-col md:flex-row gap-8 items-center md:items-start text-center md:text-left z-10 relative">

            {/* Avatar Section with Actions */}
            <div className="shrink-0 relative flex flex-col items-center gap-3">
              <input
                type="file"
                id="avatar-upload"
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
                disabled={uploading || profile.role === 'super_admin'}
              />

              <div className={`w-32 h-32 bg-[#02040A]/85 rounded-2xl flex items-center justify-center border-2 ${roleColor} relative overflow-hidden shadow-[0_0_24px_rgba(255,191,16,0.16)]`}>
                {profile.avatar ? (
                  <Image unoptimized width={128} height={128} src={profile.avatar} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <User className={`w-16 h-16 ${roleColor.split(' ')[0]}`} />
                )}
                {uploading && (
                  <div className="absolute inset-0 bg-[#02040A]/85 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-6 h-6 border-2 border-[#FFBF10]/30 border-t-[#FFBF10] rounded-full animate-spin" />
                      <span className="text-[10px] font-orbitron tracking-[0.14em] text-white uppercase">UPLOADING...</span>
                    </div>
                  </div>
                )}
              </div>

              <Badge className={`rounded-full font-orbitron text-[10px] font-bold tracking-[0.14em] px-3.5 py-1 bg-[#02040A]/85 border ${roleColor} uppercase`}>
                {hrDesignation(profile)}
              </Badge>

              {profile.role !== 'super_admin' && (
                <div className="flex gap-2">
                  <button
                    onClick={() => document.getElementById('avatar-upload')?.click()}
                    disabled={uploading}
                    className="group rounded-lg bg-[#FFBF10]/10 hover:bg-[#FFBF10]/20 border border-[#FFBF10]/35 hover:border-[#FFBF10]/65 p-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none"
                    title="Change avatar"
                  >
                    <svg className="w-4 h-4 text-[#FFBF10] group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                  </button>
                  {profile.avatar && (
                    <button
                      onClick={() => setShowDeleteConfirm(true)}
                      disabled={uploading}
                      className="group rounded-lg bg-red-950/50 hover:bg-red-900/65 border border-red-500/40 hover:border-red-400/70 p-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-visible:ring-1 focus-visible:ring-red-400 focus-visible:outline-none"
                      title="Delete avatar"
                    >
                      <svg className="w-4 h-4 text-red-400 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Info Section */}
            <div className="flex-1 space-y-5 w-full min-w-0">
              <div className="space-y-2.5">
                <h2 className="font-orbitron text-2xl sm:text-3xl font-extrabold text-white tracking-[0.1em] uppercase break-words drop-shadow-[0_0_20px_rgba(255,255,255,0.25)]">
                  {profile.name}
                </h2>
                <div className="flex flex-wrap gap-x-5 gap-y-2 justify-center md:justify-start text-xs font-orbitron text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-[#FFBF10] shrink-0" />
                    <span>{profile.department} DEPT</span>
                  </div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Mail className="w-3.5 h-3.5 text-[#FFBF10] shrink-0" />
                    <span className="break-all">{profile.email}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-emerald-300">
                    <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>ACTIVE STATUS</span>
                  </div>
                </div>

                {(isEffectiveHRTeamLeader(profile) || isEffectiveHRCoordinator(profile)) && !isRestrictedLegacyHR(profile) && hrResponsibilities(profile).length > 0 && (
                  <div className="text-xs font-orbitron text-[#FFBF10] border border-[#FFBF10]/30 bg-[#FFBF10]/5 p-3 rounded-xl mt-2">
                    {profile.title && <p className="mb-1">{profile.title}</p>}
                    <p>RESPONSIBLE FOR: {hrResponsibilities(profile).join(', ')}</p>
                  </div>
                )}

                {/* Department Quote */}
                <div className="mt-4 pt-4 border-t border-white/10">
                  <p className="text-[#FFBF10]/85 font-orbitron text-xs tracking-[0.08em] italic">
                    &quot;{
                      {
                        'IT': "Building the future, pixel by pixel.",
                        'HR': "Human potential, unlocked.",
                        'PM': "Vision needs execution.",
                        'PR-FR': "Stories that shape the world.",
                        'Organization': "Order creates opportunity.",
                        'Marketing': "Ideas that spread, win.",
                        'Multi-Media': "Reality, reimagined.",
                        'Presentation': "Impact through expression."
                      }[canonicalDepartment(profile.department)] || "We make change happen."
                    }&quot;
                  </p>
                </div>
              </div>

              {/* HOURS Progress Section */}
              <div className="bg-[#02040A]/65 p-4 sm:p-5 rounded-xl border border-white/10 space-y-2.5 shadow-[inset_0_1px_4px_rgba(0,0,0,0.6)]">
                <div className="flex justify-between items-end gap-2">
                  <span className="text-xs sm:text-sm font-bold text-[#FFBF10] font-orbitron tracking-[0.14em] uppercase">
                    {levelTitle}
                  </span>
                  <span className="text-[10px] sm:text-xs font-orbitron text-slate-300 tracking-[0.1em]">
                    {isBoss ? "MAX CLEARANCE" : `${formatMinutesToPseudoDecimal(displayHours || 0)} / ${Math.ceil((hoursEquivalent + 0.01) / hoursPerLevel) * hoursPerLevel} HRS`}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={Math.round(currentLevelProgress)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={levelTitle}
                  className={COSMIC_CLASSES.progressTrack}
                >
                  <div
                    className="h-full bg-[#FFBF10] rounded-full relative transition-all duration-1000 shadow-[0_0_16px_rgba(255,191,16,0.55)]"
                    style={{ width: `${currentLevelProgress}%` }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-b from-white/30 to-transparent rounded-full" />
                  </div>
                </div>
                <p className="text-[10px] text-slate-400 font-orbitron tracking-[0.12em] text-right uppercase">
                  {isBoss ? "COMMAND STATUS ACTIVE" : `${(hoursPerLevel - (hoursEquivalent % hoursPerLevel))} HOURS UNTIL PROMOTION`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* SECURITY ACTIONS */}
        <Card className={`${COSMIC_CLASSES.card} py-0`}>
          <div className={COSMIC_CLASSES.cardSpecular} />
          <CardHeader className="border-b border-white/10 pt-5 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0">
                <Shield className="w-5 h-5 text-[#FFBF10]" />
              </div>
              <CardTitle className="font-orbitron font-extrabold tracking-[0.16em] text-white text-sm sm:text-base uppercase">
                SECURITY
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            <div className="space-y-3">
              {/* Password Row - Responsive */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 sm:p-4 bg-[#02040A]/65 rounded-xl border border-white/10 hover:border-[#FFBF10]/35 transition-colors group">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/25 rounded-lg group-hover:bg-[#FFBF10]/20 transition-colors shrink-0">
                    <KeyRound className="w-4 h-4 sm:w-5 sm:h-5 text-[#FFBF10]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-orbitron font-bold tracking-[0.12em] text-white uppercase">
                      PASSWORD
                    </p>
                    <p className="text-[10px] sm:text-xs text-slate-400 font-orbitron mt-0.5 truncate">
                      Last changed: Not available
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => router.push('/dashboard/change-password')}
                  className="rounded-lg bg-[#FFBF10] hover:bg-[#FFD043] active:scale-[0.99] text-[#02040A] px-5 py-2.5 font-orbitron font-extrabold tracking-[0.14em] text-xs uppercase transition-all shadow-[0_0_20px_rgba(255,191,16,0.3)] hover:shadow-[0_0_28px_rgba(255,191,16,0.5)] w-full sm:w-auto shrink-0 focus-visible:ring-2 focus-visible:ring-[#FFBF10]"
                >
                  CHANGE
                </button>
              </div>

              {/* Account Secured Notice - Responsive */}
              <div className="p-3.5 bg-emerald-950/35 border border-emerald-500/35 rounded-xl">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] sm:text-xs font-orbitron font-bold tracking-[0.14em] text-emerald-300 uppercase">
                      ACCOUNT SECURED
                    </p>
                    <p className="text-[10px] sm:text-xs text-slate-300/80 font-orbitron mt-1 break-words">
                      Your account is protected with encrypted credentials
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* STATS HUD - MEMBERS ONLY */}
        {profile.role === 'Member' && (
          <div className="grid grid-cols-1 gap-4">
            <StatCard
              icon={Trophy}
              label="MISSIONS COMPLETED"
              value={profile.tasksCompleted}
            />
          </div>
        )}

      </div>

      {/* Custom Notification Popup Overlay */}
      {showNotification && notification && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className={`relative backdrop-blur-2xl bg-[#0B1638]/95 border rounded-2xl shadow-[0_0_55px_rgba(2,4,10,0.95)] max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-200 ${
            notification.type === 'success' ? 'border-emerald-400/50' : 'border-red-500/50'
          }`}>
            <div className={`absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent ${
              notification.type === 'success' ? 'via-emerald-400/70' : 'via-red-400/70'
            } to-transparent pointer-events-none`} />

            {/* Header */}
            <div className={`p-4 border-b border-white/10 ${
              notification.type === 'success' ? 'bg-emerald-500/10' : 'bg-red-500/10'
            }`}>
              <h3 className="text-base sm:text-lg font-orbitron font-bold text-white tracking-[0.16em] uppercase">
                {notification.type === 'success' ? 'SUCCESS' : 'ERROR'}
              </h3>
            </div>

            {/* Body */}
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className={`p-3 rounded-full ${
                  notification.type === 'success' ? 'bg-emerald-500/20' : 'bg-red-500/20'
                }`}>
                  {notification.type === 'success' ? (
                    <CheckCircle className="w-7 h-7 text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-7 h-7 text-red-400" />
                  )}
                </div>
                <div className="flex-1 pt-1.5">
                  <p className={`text-sm font-orbitron tracking-[0.06em] ${
                    notification.type === 'success' ? 'text-emerald-300' : 'text-red-300'
                  }`}>
                    {notification.text}
                  </p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-white/10 flex justify-end">
              <button
                onClick={() => setShowNotification(false)}
                className="rounded-lg bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] px-6 py-2 font-orbitron font-bold tracking-[0.14em] text-xs uppercase transition-all shadow-[0_0_18px_rgba(255,191,16,0.3)]"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative backdrop-blur-2xl bg-[#0B1638]/95 border border-red-500/50 rounded-2xl shadow-[0_0_55px_rgba(239,68,68,0.25)] max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-red-400/70 to-transparent pointer-events-none" />

            {/* Header */}
            <div className="p-4 border-b border-red-500/20 bg-red-500/10">
              <h3 className="text-base sm:text-lg font-orbitron font-bold text-white tracking-[0.14em] uppercase">
                ⚠️ CONFIRM DELETE
              </h3>
            </div>

            {/* Body */}
            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className="p-3 rounded-full bg-red-500/20">
                  <AlertCircle className="w-7 h-7 text-red-400" />
                </div>
                <div className="flex-1 pt-1">
                  <p className="text-sm font-orbitron text-red-300 leading-relaxed">
                    Are you sure you want to delete your avatar?
                  </p>
                  <p className="text-xs text-slate-400 mt-2 font-orbitron">
                    This action cannot be undone.
                  </p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-red-500/20 flex justify-end gap-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded-lg bg-white/5 hover:bg-white/10 border border-white/20 text-slate-200 px-5 py-2 font-orbitron font-bold tracking-[0.12em] text-xs uppercase transition-all"
              >
                CANCEL
              </button>
              <button
                onClick={handleDeleteAvatar}
                className="rounded-lg bg-red-600 hover:bg-red-500 text-white px-5 py-2 font-orbitron font-bold tracking-[0.12em] text-xs uppercase transition-all shadow-[0_0_18px_rgba(239,68,68,0.3)]"
              >
                DELETE
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: LucideIcon, label: string, value: string | number }) {
  return (
    <Card className={`${COSMIC_CLASSES.card} py-0 cursor-default hover:border-[#FFBF10]/55 transition-colors`}>
      <div className={COSMIC_CLASSES.cardSpecular} />
      <CardContent className="p-5 flex flex-col items-center text-center gap-2.5">
        <div className="p-2.5 rounded-full bg-[#FFBF10]/10 border border-[#FFBF10]/30 text-[#FFBF10]">
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <div className="text-2xl font-orbitron font-extrabold text-white tracking-[0.1em]">{value}</div>
          <div className="text-[10px] font-orbitron font-bold text-slate-300/80 tracking-[0.18em] uppercase mt-1">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}
