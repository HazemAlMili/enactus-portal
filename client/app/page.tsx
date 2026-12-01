"use client";

import { useEffect } from "react";
import LoginForm from "@/components/auth/LoginForm";
import { useNotification } from "@/components/ui/notification";
import { AUDIO_PREFS_STORAGE_KEY } from "@/lib/sounds";
// import UnderDevelopment from "@/components/layout/UnderDevelopment";

// Define the Home page component (the root route '/')
export default function Home() {
  const { clearNotifications } = useNotification();

  useEffect(() => {
    // 🧹 DEEP CLEAN: Clear ALL existing session, demo, or prior-account toast state on login page
    // Preserve non-sensitive audio mute/volume preference so user settings survive logout/revisits
    sessionStorage.clear();
    let preservedAudioPrefs: string | null = null;
    try {
      preservedAudioPrefs = localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    localStorage.clear();
    if (preservedAudioPrefs !== null) {
      try {
        localStorage.setItem(AUDIO_PREFS_STORAGE_KEY, preservedAudioPrefs);
      } catch {
        // Ignore storage quota or access errors
      }
    }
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
