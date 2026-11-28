"use client";

// Import Next.js navigation components
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
// Import utility for class merging
import { cn } from '@/lib/utils';
// Import UI components and icons
import { Button } from '@/components/ui/button';
import { LayoutDashboard, Clock, CheckSquare, Trophy, Users, LogOut, Building, User, ShieldAlert } from 'lucide-react';
// Import task notifications hook
import { useTaskNotifications } from '@/hooks/useTaskNotifications';
// Import sound effects
import { playClickSound } from '@/lib/sounds';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';
import { createClient } from '@/lib/supabase';
import { isEffectiveHRCoordinator, isEffectiveHRTeamLeader, isRestrictedLegacyHR, isRetiredDirector } from '@/lib/hrIdentity';
import type { User as PortalUser } from '@/types';

// Define Sidebar Component
export function Sidebar({ user, className, onNavigate }: { user: PortalUser, className?: string, onNavigate?: () => void }) {
  // Get current path... (hooks)
  const pathname = usePathname();
  const router = useRouter();

  // Get task notifications for members
  const { pendingTasksCount, hasNewTasks } = useTaskNotifications();

  const retiredDirector = isRetiredDirector(user);

  // Define static navigation links (retired Directors retain only universal Overview/Identity/Leaderboard)
  const links: Array<{ href: string; label: string; icon: typeof LayoutDashboard; showBadge?: boolean }> = [
    { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
    ...(!retiredDirector ? [{ href: '/dashboard/tasks', label: 'Tasks', icon: CheckSquare, showBadge: true }] : []),
    { href: '/dashboard/profile', label: 'Identity', icon: User },
    { href: '/dashboard/leaderboard', label: 'Leaderboard', icon: Trophy },
  ];

  // Management Links for Active Leaders (Head, Vice Head, GP, VP, Coordinators, Team Leaders)
  const isHRCoordinator = !isEffectiveHRTeamLeader(user) && isEffectiveHRCoordinator(user);
  const isRestrictedHR = isRestrictedLegacyHR(user);
  const isTeamLeader = isEffectiveHRTeamLeader(user);
  const isGuest = user?.role === 'guest';

  if (user && !retiredDirector && !isRestrictedHR && (['Head', 'Vice Head', 'General President', 'Vice President', 'super_admin'].includes(user.role) || isHRCoordinator || isTeamLeader || isGuest)) {
    links.push({ href: '/dashboard/hours', label: 'Hours', icon: Clock });
    links.push({ href: '/dashboard/users', label: 'Squad', icon: Users });
    links.push({ href: '/dashboard/departments', label: 'Departments', icon: Building });
  }

  // Warnings Insights (HR/Admin/Heads)
  if (user && !retiredDirector && !isRestrictedHR && ['General President', 'Vice President', 'super_admin', 'Head', 'Vice Head'].includes(user.role)) {
    links.push({ href: '/dashboard/admin/warnings', label: 'Warnings', icon: ShieldAlert });
  }



  // Handle Logout Logic
  const handleLogout = async () => {
    // Sign out from Supabase (clears the session cookie)
    const supabase = createClient();
    await supabase.auth.signOut();

    // Clear session storage
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    sessionStorage.removeItem('lastTaskCheck'); // Also clear task check timestamp
    sessionStorage.removeItem('taskNotificationShown'); // Clear notification flag
    sessionStorage.removeItem('hasShownWelcome'); // Clear welcome flag for next login
    // Replace history entry (prevents back/forward navigation to dashboard)
    router.replace('/');
  };

  // Check if user is a member (for showing task badge)
  const isMember = user?.role === 'Member';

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
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="w-6 h-6 shrink-0 drop-shadow-[0_0_10px_rgba(255,191,16,0.55)]"
          >
            <polygon points="12,2 22,19 12,14" fill="#FFBF10" />
            <polygon points="12,2 12,14 2,19" fill="#D97706" />
            <polygon points="2,19 12,14 12,22" fill="#FFE074" />
          </svg>
          <div>
            <h1 className="font-orbitron text-xl font-extrabold tracking-[0.22em] text-white uppercase drop-shadow-[0_0_18px_rgba(255,255,255,0.3)] leading-none">
              ENACTUS
            </h1>
            <p className="font-orbitron text-[9px] font-bold tracking-[0.22em] text-[#FFBF10] uppercase mt-1.5 drop-shadow-[0_0_8px_rgba(255,191,16,0.45)]">
              CHAPTER PORTAL
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-4 overflow-y-auto space-y-1.5 cosmic-scrollbar">
        {links.map((link) => {
          const Icon = link.icon;
          const showNotification = link.showBadge && isMember && pendingTasksCount > 0;
          const isNew = link.showBadge && isMember && hasNewTasks;
          const isActive = pathname === link.href;

          return (
            <Link
              key={link.href}
              href={link.href}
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
          className={COSMIC_CLASSES.buttonDanger}
          onClick={() => {
            playClickSound();
            handleLogout();
          }}
        >
          <LogOut className="mr-2 h-4 w-4" />
          Quit
        </Button>
      </div>
    </div>
  );
}
