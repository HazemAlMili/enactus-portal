"use client";

// Import hooks for state management and side effects
import { useEffect, useState } from 'react';
// Import useRouter for navigation (redirect handling)
import { useRouter } from 'next/navigation';
// Import the Sidebar layout component
import { Sidebar } from '@/components/layout/Sidebar';
import { Sheet, SheetContent, SheetTrigger, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { VisuallyHidden } from '@/components/ui/visually-hidden';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import WelcomeScreen from '@/components/layout/WelcomeScreen';
import api from '@/lib/api';
import type { User } from '@/types';

// Define the Dashboard Layout that wraps all dashboard sub-pages
export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Initialize router for redirection
  const router = useRouter();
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

  // If still loading, render nothing (or a loading spinner could be added here)
  if (loading || !user) return null;

  return (
    // Main layout container: Full screen height, background color, hidden overflow
    <div className="flex h-screen overflow-hidden flex-col md:flex-row">
      <WelcomeScreen />
      
      {/* Mobile/Tablet Header / Sidebar Trigger */}
      <div className="md:hidden p-4 border-b border-primary/20 flex items-center justify-between bg-card">
         <div className="font-bold text-lg text-primary pixel-font">ENACTUS PORTAL</div>
         <Sheet open={mobileNavigationOpen} onOpenChange={setMobileNavigationOpen}>
           <SheetTrigger asChild>
             <Button variant="ghost" size="icon" className="pixel-corners" aria-label="Open navigation">
               <Menu className="h-6 w-6" />
             </Button>
           </SheetTrigger>
           <SheetContent side="right" className="p-0 border-l border-primary/50 w-64 bg-card">
             <VisuallyHidden>
               <SheetTitle>Navigation Menu</SheetTitle>
               <SheetDescription>Navigate between the portal pages available to your account.</SheetDescription>
             </VisuallyHidden>
             <Sidebar user={user} className="flex w-full h-full border-none" onNavigate={() => setMobileNavigationOpen(false)} />
           </SheetContent>
         </Sheet>
      </div>

      {/* Desktop Sidebar navigation component - Hidden on Mobile/Tablet */}
      <div className="hidden md:flex">
        <Sidebar user={user} />
      </div>
      
      {/* Main content area: Flex-1 to take remaining width, scrollable y-axis */}
      <main className="flex-1 overflow-y-auto p-4 md:p-8">
        {children}
      </main>
    </div>
  );
}
