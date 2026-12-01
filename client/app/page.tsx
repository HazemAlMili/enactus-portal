"use client";

import { useEffect } from "react";
import LoginForm from "@/components/auth/LoginForm";
import { useNotification } from "@/components/ui/notification";
// import UnderDevelopment from "@/components/layout/UnderDevelopment";

// Define the Home page component (the root route '/')
export default function Home() {
  const { clearNotifications } = useNotification();

  useEffect(() => {
    // 🧹 DEEP CLEAN: Clear ALL existing session, demo, or prior-account toast state on login page
    // This prevents state leakage and ensures a fresh start for every login
    sessionStorage.clear();
    localStorage.clear();
    clearNotifications();

    console.log("🧹 Browser storage deep-cleaned for fresh login");
  }, [clearNotifications]);

  return (
    // Render the main content area
    <main>
      {/* <UnderDevelopment /> */}
      {/* Display the Dev Message */}
      <LoginForm />
      {/* Display the Login Form */}
    </main>
  );
}
