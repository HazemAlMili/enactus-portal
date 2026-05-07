"use client";

import { useEffect } from "react";
import LoginForm from "@/components/auth/LoginForm";
// import UnderDevelopment from "@/components/layout/UnderDevelopment";

// Define the Home page component (the root route '/')
export default function Home() {
  useEffect(() => {
    // 🧹 DEEP CLEAN: Clear ALL existing session or demo data when on login page
    // This prevents state leakage and ensures a fresh start for every login
    sessionStorage.clear();
    localStorage.clear();

    console.log("🧹 Browser storage deep-cleaned for fresh login");
  }, []);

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
