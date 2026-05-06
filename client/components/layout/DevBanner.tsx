"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "dev-banner-dismissed";

export default function DevBanner() {
  const [dismissed, setDismissed] = useState<boolean>(false);

  useEffect(() => {
    const initBanner = () => {
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          const v = window.localStorage.getItem(STORAGE_KEY);
          setDismissed(v === "true");
        }
      } catch {
        // ignore
      }
    };
    initBanner();
  }, []);

  if (dismissed) return null;

  const handleClose = () => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, "true");
      }
    } catch {
      // ignore
    }
    setDismissed(true);
  };

  return (
    <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-center bg-yellow-400 text-black py-2 px-4 shadow-md">
      <div className="max-w-6xl w-full flex items-center justify-center">
        <p className="text-sm sm:text-base font-medium">
          🚧 This portal is under development — some features may be incomplete.
        </p>
        <button
          onClick={handleClose}
          aria-label="Dismiss development banner"
          className="ml-4 rounded bg-black/10 px-3 py-1 text-sm hover:bg-black/20"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
