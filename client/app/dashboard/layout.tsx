"use client";

// Import hooks for state management and side effects
import { useEffect, useState } from 'react';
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
import { playClickSound, startSpaceAmbient, setAmbientMode } from '@/lib/sounds';
import { cn } from '@/lib/utils';
import api from '@/lib/api';
import type { User } from '@/types';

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
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);

  // Effect to check authentication status on component mount
  useEffect(() => {
    let active = true;
    const loadUser = async () => {
      const storedUser = sessionStorage.getItem('user');
      if (storedUser) {
        try {
          const cachedUser = JSON.parse(storedUser);
          if (cachedUser?.id) {
            if (active) { setUser(cachedUser); setLoading(false); }
            return;
          }
        } catch { /* Rebuild an invalid cache from the authenticated API. */ }
      }
      try {
        const { data } = await api.get('/auth/me');
        if (active) {
          sessionStorage.setItem('user', JSON.stringify(data));
          setUser(data);
        }
      } catch {
        if (active) router.push('/');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadUser();
    return () => { active = false; };
  }, [router]);

  // Ensure the Interstellar ambient theme plays continuously in portal mode.
  // SPA navigation from login: ambient already running → setAmbientMode morphs it to deep portal presence.
  // Direct /dashboard reload: ambient not yet running → start it in portal mode on first user gesture.
  useEffect(() => {
    // If ambient is already active (SPA flow from login), morph to portal mode immediately.
    setAmbientMode('portal');

    // For direct reloads where ambient hasn't started yet, listen for first trusted user gesture.
    const gestureEvents = ['pointerdown', 'keydown', 'touchstart'] as const;
    const onFirstGesture = () => {
      void startSpaceAmbient('portal');
      gestureEvents.forEach((e) => window.removeEventListener(e, onFirstGesture));
    };
    gestureEvents.forEach((e) =>
      window.addEventListener(e, onFirstGesture, { once: true, passive: true })
    );

    return () => {
      gestureEvents.forEach((e) => window.removeEventListener(e, onFirstGesture));
      // Do NOT stop ambient on layout unmount — Sidebar QUIT handler owns stopSpaceAmbient.
    };
  }, []);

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

      {!loading && user && (
        <>
          <WelcomeScreen />

          {/* Mobile/Tablet Header / Sidebar Trigger */}
          <div className="md:hidden p-4 border-b flex items-center justify-between transition-colors duration-300 relative z-20 backdrop-blur-2xl bg-[#0B1638]/80 border-[#FFBF10]/25 shadow-[0_4px_24px_rgba(2,4,10,0.65)]">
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
          <div className={cn("hidden md:flex", isCosmicRoute && "relative z-20")}>
            <Sidebar user={user} />
          </div>

          {/* Main content area: Flex-1 to take remaining width, scrollable y-axis */}
          <main
            className={cn(
              "flex-1 overflow-y-auto p-4 md:p-8",
              isCosmicRoute && "relative z-10 cosmic-scrollbar"
            )}
          >
            {children}
          </main>
        </>
      )}
    </div>
  );
}
