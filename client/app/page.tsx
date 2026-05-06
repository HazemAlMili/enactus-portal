"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
// Import the LoginForm component to display on the landing page
import LoginForm from '@/components/auth/LoginForm';
import UnderDevelopment from '@/components/layout/UnderDevelopment';

// Define the Home page component (the root route '/')
export default function Home() {
  const router = useRouter();
  
  // Set to false to hide the maintenance screen and show the login form
  const UNDER_DEVELOPMENT = true;
  
  useEffect(() => {
    // 🧹 DEEP CLEAN: Clear ALL existing session or demo data when on login page
    // This prevents state leakage and ensures a fresh start for every login
    sessionStorage.clear();
    localStorage.clear();
    
    console.log('🧹 Browser storage deep-cleaned for fresh login');
  }, []);
  
  if (UNDER_DEVELOPMENT) {
    return <UnderDevelopment />;
  }

  return (
    // Render the main content area
    <main>
      {/* Display the Login Form */}
      <LoginForm />
    </main>
  );
}
