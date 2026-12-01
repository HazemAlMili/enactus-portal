"use client";

// Import hooks for state management and side effects
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
// Import useRouter & usePathname for navigation and route-scoped theme isolation
import { useRouter, usePathname } from 'next/navigation';
// Import the Sidebar layout component
import { Sidebar } from '@/components/layout/Sidebar';
import { Sheet, SheetContent, SheetTrigger, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import WelcomeScreen from '@/components/layout/WelcomeScreen';
import SpaceBackground from '@/components/layout/SpaceBackground';
import { playClickSound, ensureSpaceAmbient } from '@/lib/sounds';
import { cn } from '@/lib/utils';
import api from '@/lib/api';
import { apiError } from '@/lib/apiError';
import type { User } from '@/types';

const emptySubscribe = () => () => {};
const hasShownWelcomeSnapshot = () => sessionStorage.getItem('hasShownWelcome') !== null;

// Define the Dashboard Layout that wraps all dashboard sub-pages
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Initialize router and current pathname
  const router = useRouter();
  const pathname = usePathname();
  const isCosmicRoute = pathname === '/dashboard' || pathname === '/dashboard/tasks' || pathname === '/dashboard/profile' || pathname === '/dashboard/change-password' || pathname === '/dashboard/leaderboard' || pathname === '/dashboard/hours' || pathname === '/dashboard/users' || pathname === '/dashboard/departments' || pathname === '/dashboard/admin/warnings' || pathname === '/dashboard/warnings';

  // State to hold the current logged-in user
  const [user, setUser] = useState<User | null>(null);
  // State definition for loading status to prevent flickering
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [reloadAttempt, setReloadAttempt] = useState(0);
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);

  const hasShownWelcome = useSyncExternalStore(
    emptySubscribe,
    hasShownWelcomeSnapshot,
    () => true
  );
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const isWelcomeBlockingShell = isCosmicRoute && !hasShownWelcome && !welcomeDismissed;
  const handleWelcomeComplete = useCallback(() => {
    setWelcomeDismissed(true);
  }, []);

  // Effect to check authentication status on component mount
  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const loadUser = async (attempt = 0) => {
      if (attempt === 0) {
        const storedUser = sessionStorage.getItem('user');
        if (storedUser) {
          try {
            const cachedUser = JSON.parse(storedUser) as User;
            if (cachedUser?.id) {
              if (active) {
                setUser(cachedUser);
                setSessionError(null);
                setLoading(false);
              }
              return;
            }
          } catch { /* Rebuild an invalid cache from the authenticated API. */ }
        }
      }
      try {
        const { data } = await api.get<User>('/auth/me');
        if (active) {
          sessionStorage.setItem('user', JSON.stringify(data));
          setUser(data);
          setSessionError(null);
          setLoading(false);
        }
      } catch (caught) {
        if (!active) return;
        const err = apiError(caught);
        const status = err.response?.status;
        // Only redirect to login on explicit auth rejection; retry once on transient network/5xx faults
        if (status === 401 || status === 403) {
          setLoading(false);
          router.push('/');
          return;
        }
        if (attempt === 0) {
          retryTimer = setTimeout(() => {
            if (active) void loadUser(1);
          }, 600);
          return;
        }
        setSessionError(err.message || 'Unable to verify session. Please retry.');
        setLoading(false);
      }
    };

    void loadUser(0);
    return () => {
      active = false;
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
      }
    };
  }, [router, reloadAttempt]);

  // Ensure the Interstellar ambient theme plays continuously in portal mode.
  // SPA navigation from login: ambient already running → smoothly morphs to deep portal presence.
  // Direct /dashboard reload: starts immediately if browser allows autoplay, or on first interaction.
  useEffect(() => ensureSpaceAmbient('portal'), []);

  // Preserve exact original non-render behavior for non-Cosmic routes while loading
  if (!isCosmicRoute && (loading || !user)) return null;

  return (
    // Main layout container: Full screen height, background color, hidden overflow
    <div
      className={cn(
        "flex h-screen overflow-hidden flex-col md:flex-row",
        isCosmicRoute && "relative bg-[#02040A]"
      )}
    >
      {/* Reuse exact Login Page Three.js Cosmic Starfield on Cosmic dashboard routes */}
      {isCosmicRoute && <SpaceBackground />}

      {isCosmicRoute && loading && !user && (
        <div
          role="status"
          aria-live="polite"
          className="relative z-20 flex flex-1 items-center justify-center p-6"
        >
          <div className="rounded-xl border border-[#FFBF10]/30 bg-[#0B1638]/75 px-6 py-4 backdrop-blur-xl text-center">
            <p className="font-orbitron text-xs font-bold tracking-[0.24em] text-[#FFBF10] uppercase animate-pulse">
              Establishing Space Link...
            </p>
          </div>
        </div>
      )}

      {isCosmicRoute && !loading && !user && sessionError && (
        <div className="relative z-20 flex flex-1 items-center justify-center p-6">
          <div className="max-w-sm rounded-xl border border-[#FFBF10]/35 bg-[#0B1638]/85 p-6 backdrop-blur-xl text-center space-y-4">
            <p className="font-orbitron text-xs font-bold tracking-[0.2em] text-[#FFBF10] uppercase">
              Connection Interrupted
            </p>
            <p className="text-sm text-slate-300">{sessionError}</p>
            <Button
              type="button"
              onClick={() => {
                setLoading(true);
                setSessionError(null);
                setReloadAttempt((n) => n + 1);
              }}
              className="bg-[#FFBF10] text-[#02040A] hover:bg-[#FFD043] font-orbitron text-xs font-bold tracking-wider uppercase"
            >
              Retry
            </Button>
          </div>
        </div>
      )}

      {!loading && user && (
        <>
          <WelcomeScreen
            useSharedBackground={isCosmicRoute}
            onComplete={handleWelcomeComplete}
          />

          {/* Mobile/Tablet Header / Sidebar Trigger */}
          <div
            className={cn(
              "md:hidden p-4 border-b flex items-center justify-between transition-all duration-500 relative z-20 backdrop-blur-2xl bg-[#0B1638]/80 border-[#FFBF10]/25 shadow-[0_4px_24px_rgba(2,4,10,0.65)]",
              isWelcomeBlockingShell && "opacity-0 pointer-events-none"
            )}
          >
            <div className="flex items-center gap-2">
              <span className="font-orbitron font-extrabold text-base tracking-[0.22em] text-white uppercase drop-shadow-[0_0_14px_rgba(255,255,255,0.3)]">
                ENACTUS
              </span>
              <span className="font-orbitron font-bold text-[10px] tracking-[0.28em] text-[#FFBF10] uppercase">
                SPACE
              </span>
            </div>

            <Sheet open={mobileNavigationOpen} onOpenChange={setMobileNavigationOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => playClickSound()}
                  className="rounded-lg border border-[#FFBF10]/30 bg-[#02040A]/60 text-[#FFBF10] hover:bg-[#FFBF10]/15 hover:border-[#FFBF10]/60 transition-all"
                  aria-label="Open navigation"
                >
                  <Menu className="h-6 w-6" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                className="p-0 w-64 border-l border-[#FFBF10]/30 bg-[#0B1638]/95 backdrop-blur-2xl text-white"
              >
                <VisuallyHidden>
                  <SheetTitle>Navigation Menu</SheetTitle>
                  <SheetDescription>Navigate between the portal pages available to your account.</SheetDescription>
                </VisuallyHidden>
                <Sidebar user={user} className="flex w-full h-full border-none" onNavigate={() => setMobileNavigationOpen(false)} />
              </SheetContent>
            </Sheet>
          </div>

          {/* Desktop Sidebar navigation component - Hidden on Mobile/Tablet */}
          <div
            className={cn(
              "hidden md:flex transition-opacity duration-500",
              isCosmicRoute && "relative z-20",
              isWelcomeBlockingShell && "opacity-0 pointer-events-none"
            )}
          >
            <Sidebar user={user} />
          </div>

          {/* Main content area: Flex-1 to take remaining width, scrollable y-axis */}
          <main
            className={cn(
              "flex-1 overflow-y-auto p-4 md:p-8 transition-opacity duration-500",
              isCosmicRoute && "relative z-10 cosmic-scrollbar",
              isWelcomeBlockingShell && "opacity-0 pointer-events-none"
            )}
          >
            {children}
          </main>
        </>
      )}
    </div>
  );
}
