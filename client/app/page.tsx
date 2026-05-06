"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
// Import the LoginForm component to display on the landing page
import LoginForm from '@/components/auth/LoginForm';

// Define the Home page component (the root route '/')
export default function Home() {
  const router = useRouter();
  
  useEffect(() => {
    // 🧹 DEEP CLEAN: Clear ALL existing session or demo data when on login page
    // This prevents state leakage and ensures a fresh start for every login
    sessionStorage.clear();
    localStorage.clear();
    
    console.log('🧹 Browser storage deep-cleaned for fresh login');
  }, []);
  
  return (
    // Render the main content area
    <main className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-md w-full text-center space-y-8 bg-white dark:bg-gray-800 p-10 rounded-xl shadow-lg border border-gray-100 dark:border-gray-700">
        <div>
          <h2 className="mt-6 text-3xl font-extrabold text-gray-900 dark:text-white flex items-center justify-center gap-3">
            <span role="img" aria-label="construction" className="text-4xl">🚧</span>
            Under Development
          </h2>
          <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
            The Enactus Portal is currently under construction and temporarily unavailable. Please check back later.
          </p>
        </div>
      </div>
    </main>
  );
}
