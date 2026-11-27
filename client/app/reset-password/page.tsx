"use client";
// client/app/reset-password/page.tsx
// Handles Supabase password reset links sent to migrated users.

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";
import SpaceBackground from "@/components/layout/SpaceBackground";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  playClickSound,
  playErrorSound,
  playSpaceLoginSound,
  startSpaceAmbient,
  stopSpaceAmbient,
} from "@/lib/sounds";

const invalidRecoveryLink =
  "This recovery link is invalid or expired. Request a new link.";

type ResetAuth = {
  initialize(): Promise<{ error: unknown }>;
  getSession(): Promise<{ data: { session: unknown }; error: unknown }>;
  setSession(tokens: {
    access_token: string;
    refresh_token: string;
  }): Promise<{
    data: { session: unknown };
    error: unknown;
  }>;
};

async function establishResetSession(
  auth: ResetAuth,
  callback: URL
): Promise<boolean> {
  const fragment = new URLSearchParams(callback.hash.slice(1));
  const hasCallback = [
    "access_token",
    "refresh_token",
    "type",
    "error",
    "error_description",
  ].some((key) => fragment.has(key));
  if (
    callback.searchParams.has("error") ||
    callback.searchParams.has("error_description")
  ) {
    throw new Error(invalidRecoveryLink);
  }
  if (hasCallback) {
    const access = fragment.get("access_token");
    const refresh = fragment.get("refresh_token");
    if (
      fragment.get("type") !== "recovery" ||
      !access ||
      !refresh ||
      fragment.has("error") ||
      fragment.has("error_description")
    ) {
      throw new Error(invalidRecoveryLink);
    }
    // The SSR client uses PKCE globally; explicitly import verified recovery fragments.
    const imported = await auth.setSession({
      access_token: access,
      refresh_token: refresh,
    });
    if (imported.error || !imported.data.session) {
      throw new Error(invalidRecoveryLink);
    }
    return true;
  }

  const initialized = await auth.initialize();
  if (initialized.error) throw new Error(invalidRecoveryLink);
  const current = await auth.getSession();
  if (current.error || !current.data.session) {
    throw new Error(invalidRecoveryLink);
  }
  return false;
}

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [status, setStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [error, setError] = useState("");
  const router = useRouter();

  // Initialize cosmic ambient theme on first gesture; stop cleanly on unmount
  useEffect(() => {
    let active = true;
    const events: Array<keyof WindowEventMap> = [
      "pointerdown",
      "click",
      "keydown",
      "touchstart",
      "focusin",
    ];

    const removeListeners = () => {
      events.forEach((evt) =>
        window.removeEventListener(evt, handleFirstGesture)
      );
    };

    const handleFirstGesture = () => {
      if (!active) return;
      void startSpaceAmbient().then((running) => {
        if (running) {
          removeListeners();
        }
      });
    };

    events.forEach((evt) =>
      window.addEventListener(evt, handleFirstGesture, { passive: true })
    );

    return () => {
      active = false;
      removeListeners();
      stopSpaceAmbient();
    };
  }, []);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      playErrorSound();
      setError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      playErrorSound();
      setError("Passwords do not match");
      return;
    }

    setStatus("loading");
    try {
      const callback = new URL(window.location.href);
      const supabase = createClient();
      const importedFragment = await establishResetSession(
        supabase.auth,
        callback
      );
      if (importedFragment) {
        window.history.replaceState(
          window.history.state,
          "",
          callback.pathname + callback.search
        );
      }
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });
      if (updateError) {
        playErrorSound();
        setError(updateError.message);
        setStatus("error");
        return;
      }
      playSpaceLoginSound();
      setStatus("success");
      setTimeout(() => router.push("/dashboard"), 2000);
    } catch (cause) {
      playErrorSound();
      setError(
        cause instanceof Error && cause.message === invalidRecoveryLink
          ? invalidRecoveryLink
          : "Unable to reset your password. Please try again."
      );
      setStatus("error");
    }
  };

  return (
    <>
      {/* Cosmic Starfield Space Background */}
      <SpaceBackground />

      <div className="relative z-10 flex items-center justify-center min-h-screen p-4 sm:p-6">
        {/* Main Frosted Dark-Navy Glassmorphic Card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="w-full max-w-[430px]"
        >
          <div className="relative backdrop-blur-xl bg-[#0B132B]/80 border border-[#FFBF10]/30 shadow-[0_0_45px_rgba(255,191,16,0.12),0_0_60px_rgba(15,30,74,0.95)] rounded-2xl overflow-hidden p-6 sm:p-8 md:p-10">
            {/* Top Specular Edge Highlight */}
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/70 to-transparent pointer-events-none" />

            {/* Header Section matching main Enactus login card */}
            <div className="text-center mb-8">
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-[0.25em] text-white uppercase drop-shadow-[0_0_24px_rgba(255,255,255,0.35)]">
                ENACTUS
              </h1>
              <p className="text-[10px] sm:text-xs tracking-[0.22em] text-[#FFBF10] font-bold uppercase mt-2 drop-shadow-[0_0_10px_rgba(255,191,16,0.5)]">
                SET NEW PASSWORD
              </p>
              <p className="text-xs text-slate-300 mt-2 font-normal tracking-wide">
                Your account was migrated. Set a new password to continue.
              </p>
            </div>

            <form onSubmit={handleReset} className="space-y-5">
              {/* New Password Field */}
              <div className="space-y-2">
                <Label
                  htmlFor="new-password"
                  className="text-[11px] font-semibold tracking-[0.14em] uppercase text-slate-200"
                >
                  NEW PASSWORD
                </Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onFocus={() => playClickSound()}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError("");
                    }}
                    required
                    minLength={8}
                    placeholder="Min. 8 characters"
                    className="h-12 bg-[#060B19]/90 border border-slate-700/80 focus:border-[#FFBF10] text-white placeholder:text-slate-500 rounded-lg pr-12 text-sm selection:bg-[#FFBF10] selection:text-[#02040A] caret-[#FFBF10] transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10]/40 focus:shadow-[0_0_15px_rgba(255,191,16,0.22)] focus-visible:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setShowPassword((prev) => !prev);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 text-gray-400 hover:text-[#FFBF10] transition-colors"
                    aria-label={
                      showPassword ? "Hide new password" : "Show new password"
                    }
                  >
                    {showPassword ? (
                      <EyeOff className="h-5 w-5" />
                    ) : (
                      <Eye className="h-5 w-5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Confirm Password Field */}
              <div className="space-y-2">
                <Label
                  htmlFor="confirm-password"
                  className="text-[11px] font-semibold tracking-[0.14em] uppercase text-slate-200"
                >
                  CONFIRM PASSWORD
                </Label>
                <div className="relative">
                  <Input
                    id="confirm-password"
                    type={showConfirm ? "text" : "password"}
                    value={confirm}
                    onFocus={() => playClickSound()}
                    onChange={(e) => {
                      setConfirm(e.target.value);
                      setError("");
                    }}
                    required
                    placeholder="Repeat password"
                    className="h-12 bg-[#060B19]/90 border border-slate-700/80 focus:border-[#FFBF10] text-white placeholder:text-slate-500 rounded-lg pr-12 text-sm selection:bg-[#FFBF10] selection:text-[#02040A] caret-[#FFBF10] transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10]/40 focus:shadow-[0_0_15px_rgba(255,191,16,0.22)] focus-visible:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      playClickSound();
                      setShowConfirm((prev) => !prev);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 text-gray-400 hover:text-[#FFBF10] transition-colors"
                    aria-label={
                      showConfirm
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                  >
                    {showConfirm ? (
                      <EyeOff className="h-5 w-5" />
                    ) : (
                      <Eye className="h-5 w-5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Validation / Recovery Error Alert */}
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-red-950/75 border border-red-500/50 rounded-lg p-3"
                >
                  <p className="text-red-300 text-xs text-center font-medium">
                    {error}
                  </p>
                </motion.div>
              )}

              {/* Success Confirmation Banner */}
              {status === "success" && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-emerald-950/70 border border-emerald-500/45 rounded-lg p-3"
                >
                  <p className="text-emerald-300 text-xs text-center font-semibold tracking-wider uppercase">
                    Password updated! Redirecting...
                  </p>
                </motion.div>
              )}

              {/* Primary Solid Enactus Gold CTA */}
              <Button
                type="submit"
                disabled={status === "loading"}
                className="w-full h-12 bg-[#FFBF10] hover:bg-[#FFD043] active:scale-[0.99] text-[#02040A] font-bold tracking-[0.18em] text-sm rounded-lg transition-all duration-200 shadow-[0_0_22px_rgba(255,191,16,0.28)] hover:shadow-[0_0_32px_rgba(255,191,16,0.48)] disabled:opacity-50 disabled:cursor-not-allowed uppercase"
              >
                {status === "loading" ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-[#02040A] border-t-transparent rounded-full animate-spin" />
                    <span>SAVING...</span>
                  </span>
                ) : (
                  <span>SET PASSWORD</span>
                )}
              </Button>
            </form>

            {/* Secondary Back to Sign In Action */}
            <div className="mt-4">
              <Link
                href="/"
                onClick={() => playClickSound()}
                className="flex items-center justify-center w-full h-11 border border-[#FFBF10]/40 bg-[#FFBF10]/5 hover:bg-[#FFBF10]/10 hover:shadow-[0_0_20px_rgba(255,191,16,0.25)] active:scale-[0.99] text-[#FFBF10] font-bold tracking-wider text-xs rounded-lg transition-all duration-200 uppercase"
              >
                BACK TO SIGN IN
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </>
  );
}
