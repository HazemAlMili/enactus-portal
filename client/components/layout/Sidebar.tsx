"use client";

import { useId, useState } from 'react';
// Import Next.js navigation components
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
// Import utility for class merging
import { cn } from '@/lib/utils';
// Import UI components and icons
import { Button } from '@/components/ui/button';
import { LayoutDashboard, Clock, CheckSquare, Trophy, Users, LogOut, Building, User, ShieldAlert } from 'lucide-react';
// Import task notifications hook
import { clearTaskNotificationStorage, useTaskNotifications } from '@/hooks/useTaskNotifications';
import { isPersonalNotificationEligibleUser } from '@/lib/missionClassification';
import { useNotification } from '@/components/ui/notification';
// Import sound effects
import { playClickSound, playSpaceLogoutSound, stopSpaceAmbient } from '@/lib/sounds';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';
import { createClient } from '@/lib/supabase';
import { isEffectiveHRCoordinator, isEffectiveHRTeamLeader, isRestrictedLegacyHR, isRetiredDirector } from '@/lib/hrIdentity';
import type { User as PortalUser } from '@/types';

// Define Sidebar Component
export function Sidebar({ user, className, onNavigate }: { user: PortalUser, className?: string, onNavigate?: () => void }) {
  // Get current path... (hooks)
  const pathname = usePathname();
  const router = useRouter();
  const prismId = useId();
  const gradMainId = `${prismId}-main`;
  const gradFoldId = `${prismId}-fold`;
  const gradWingId = `${prismId}-wing`;

  // Get task notifications for members
  const { pendingTasksCount, hasNewTasks } = useTaskNotifications();
  const { clearNotifications } = useNotification();

  const retiredDirector = isRetiredDirector(user);

  // Define static navigation links (retired Directors retain only universal Overview/Identity/Leaderboard)
  const links: Array<{ href: string; label: string; icon: typeof LayoutDashboard; showBadge?: boolean }> = [
    { href: '/dashboard', label: 'Mission Control', icon: LayoutDashboard },
    ...(!retiredDirector ? [{ href: '/dashboard/tasks', label: 'Mission Ops', icon: CheckSquare, showBadge: true }] : []),
    { href: '/dashboard/profile', label: 'Crew Profile', icon: User },
    { href: '/dashboard/leaderboard', label: 'Crew Rankings', icon: Trophy },
  ];

  // Management Links for Active Leaders (Head, Vice Head, GP, VP, Coordinators, Team Leaders)
  const isHRCoordinator = !isEffectiveHRTeamLeader(user) && isEffectiveHRCoordinator(user);
  const isRestrictedHR = isRestrictedLegacyHR(user);
  const isTeamLeader = isEffectiveHRTeamLeader(user);
  const isGuest = user?.role === 'guest';

  if (user && !retiredDirector && !isRestrictedHR && (['Head', 'Vice Head', 'General President', 'Vice President', 'super_admin'].includes(user.role) || isHRCoordinator || isTeamLeader || isGuest)) {
    links.push({ href: '/dashboard/hours', label: 'Mission Hours', icon: Clock });
    links.push({ href: '/dashboard/users', label: 'Crew Teams', icon: Users });
    links.push({ href: '/dashboard/departments', label: 'Guild Hall', icon: Building });
  }

  // Warnings Insights (HR/Admin/Heads)
  if (user && !retiredDirector && !isRestrictedHR && ['General President', 'Vice President', 'super_admin', 'Head', 'Vice Head'].includes(user.role)) {
    links.push({ href: '/dashboard/admin/warnings', label: 'System Alerts', icon: ShieldAlert });
  }



  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Handle Logout Logic
  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);

    try {
      playSpaceLogoutSound();
      stopSpaceAmbient();
    } catch {
      // Audio errors must never prevent sign out
    }

    // Snappy 340ms non-blocking audio window so the short 0.38s cinema departure sound completes cleanly before page redirect
    await new Promise((resolve) => setTimeout(resolve, 340));

    // Sign out from Supabase (clears the session cookie)
    const supabase = createClient();
    await supabase.auth.signOut();

    // Clear session storage and any active in-memory toast notifications before redirect
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    clearTaskNotificationStorage();
    clearNotifications();
    sessionStorage.removeItem('hasShownWelcome'); // Clear welcome flag for next login
    // Replace history entry (prevents back/forward navigation to dashboard)
    router.replace('/');
  };

  // Show personal mission badge only for accounts eligible for personal mission notifications
  const canReceivePersonalMissionBadge = isPersonalNotificationEligibleUser(user);

  return (
    // Fixed width side navigation container - responsive based on screen size
    <div
      className={cn(
        "flex flex-col h-screen w-64 transition-colors duration-300",
        COSMIC_CLASSES.sidebar,
        !className?.includes('flex') && "hidden md:flex",
        className
      )}
    >
      {/* Brand Logo Section */}
      <div className="p-6 pb-5 border-b border-[#FFBF10]/15">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 shrink-0 flex items-center justify-center">
            <svg
              viewBox="22 18 170 152"
              aria-hidden="true"
              className="w-9 h-9 shrink-0 drop-shadow-[0_0_14px_rgba(255,191,16,0.35)]"
            >
              <defs>
                <linearGradient id={gradMainId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFE074" />
                  <stop offset="50%" stopColor="#FFBF10" />
                  <stop offset="100%" stopColor="#D97706" />
                </linearGradient>
                <linearGradient id={gradFoldId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#D97706" />
                  <stop offset="100%" stopColor="#92400E" />
                </linearGradient>
                <linearGradient id={gradWingId} x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#FFBF10" />
                  <stop offset="100%" stopColor="#B45309" />
                </linearGradient>
              </defs>

              {/* Gold Origami Frame Outline */}
              <path
                d="M 88 24 L 184 118 L 146 118 L 88 164 L 30 110 L 88 110 Z"
                fill="none"
                stroke="#FFE082"
                strokeWidth="3.5"
                strokeLinejoin="round"
                opacity="0.95"
              />

              {/* Lower-Left Folded Wing */}
              <polygon
                points="40,113 85,113 85,155"
                fill={`url(#${gradWingId})`}
              />

              {/* Main Tall Upper-Right Prism */}
              <polygon
                points="91,34 148,115 91,152"
                fill={`url(#${gradMainId})`}
              />

              {/* Right-Edge Inner Facet Fold */}
              <polygon
                points="132,92 174,115 138,115"
                fill={`url(#${gradMainId})`}
              />
              <polygon
                points="91,152 148,115 129,99"
                fill={`url(#${gradFoldId})`}
                opacity="0.88"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="font-orbitron text-xl font-extrabold tracking-[0.22em] text-white uppercase drop-shadow-[0_0_18px_rgba(255,255,255,0.3)] leading-none">
              ENACTUS
            </h1>
            <p className="font-orbitron text-[10px] font-bold tracking-[0.28em] text-[#FFBF10] uppercase mt-1.5 drop-shadow-[0_0_8px_rgba(255,191,16,0.45)]">
              SPACE
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-4 overflow-y-auto space-y-1.5 cosmic-scrollbar">
        {links.map((link) => {
          const Icon = link.icon;
          const showNotification = link.showBadge && canReceivePersonalMissionBadge && pendingTasksCount > 0;
          const isNew = link.showBadge && canReceivePersonalMissionBadge && hasNewTasks;
          const isActive = pathname === link.href;

          return (
            <Link
              key={link.href}
              href={link.href}
              prefetch={false}
              onClick={() => playClickSound()}
              onNavigate={onNavigate}
              className={cn(
                "group flex items-center w-full justify-start h-11 px-3.5 text-[13px] font-orbitron font-semibold tracking-[0.11em] uppercase mb-1.5 relative transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus-visible:outline-none",
                isActive
                  ? COSMIC_CLASSES.navActive
                  : COSMIC_CLASSES.navInactive
              )}
            >
              <Icon
                className={cn(
                  "mr-3 h-4 w-4 shrink-0 transition-colors",
                  isActive
                    ? "text-[#FFBF10] drop-shadow-[0_0_8px_rgba(255,191,16,0.65)]"
                    : "text-slate-400 group-hover:text-[#FFBF10]"
                )}
              />
              <span className="truncate">{link.label}</span>

              {/* Notification Badge */}
              {showNotification && (
                <span
                  className={cn(
                    "ml-auto rounded-full text-[10px] font-bold px-2 py-0.5 min-w-[22px] text-center",
                    isNew
                      ? "bg-red-500 text-white animate-pulse shadow-[0_0_10px_rgba(239,68,68,0.65)]"
                      : "bg-[#FFBF10] text-[#02040A]"
                  )}
                >
                  {pendingTasksCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Footer / Logout Section */}
      <div className="p-4 border-t border-[#FFBF10]/15">
        <Button
          type="button"
          variant="ghost"
          disabled={isLoggingOut}
          className={cn(COSMIC_CLASSES.buttonDanger, isLoggingOut && "opacity-60 cursor-not-allowed")}
          onClick={handleLogout}
        >
          <LogOut className="mr-2 h-4 w-4" />
          {isLoggingOut ? 'Exiting...' : 'Quit'}
        </Button>
      </div>
    </div>
  );
}
