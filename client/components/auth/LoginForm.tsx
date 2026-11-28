"use client";

// Import hooks and API
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import {
  verifyObserverSession,
  type VerifiedObserverSession,
} from "@/lib/observerSession";
import type { User } from "@/types";
import { useRouter } from "next/navigation";
import {
  playClick,
  playError,
  playSpaceLoginSound,
  startSpaceAmbient,
  setAmbientMode,
} from "@/lib/sounds";
import { motion } from "framer-motion";
// Import UI components
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff } from "lucide-react";
// Import Space background
import SpaceBackground from "@/components/layout/SpaceBackground";

// Define LoginForm Component
export default function LoginForm() {
  // State for form inputs and error messages
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [observerSession, setObserverSession] =
    useState<VerifiedObserverSession | null>(null);
  const router = useRouter();
  const canContinueSession =
    observerSession?.email === email.trim().toLowerCase();

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    void verifyObserverSession(
      supabase.auth,
      async () =>
        (await (await import("@/lib/api")).default.get<User>("/auth/me")).data
    ).then((session) => {
      if (active) setObserverSession(session);
    });
    return () => {
      active = false;
    };
  }, []);

  // Initialize audible space ambient pad on first trusted user gesture; fade out on unmount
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
      events.forEach((evt) => window.removeEventListener(evt, handleFirstGesture));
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
      // Do NOT stop ambient on unmount — it continues seamlessly into the dashboard
    };
  }, []);

  // Validate email domain
  const validateEmail = (val: string) => {
    if (!val) {
      setEmailError("Email is required");
      return false;
    }
    if (!val.endsWith("@enactus.com")) {
      setEmailError("Invalid email address (must end with @enactus.com)");
      return false;
    }
    setEmailError("");
    return true;
  };

  // Validate password strength
  const validatePassword = (val: string) => {
    if (!val) {
      setPasswordError("Password is required");
      return false;
    }
    if (val.length < 6) {
      setPasswordError("Password must be at least 6 characters");
      return false;
    }
    setPasswordError("");
    return true;
  };

  // Handle Login Form Submission
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password;

    const isEmailValid = validateEmail(cleanEmail);
    const isPasswordValid =
      canContinueSession || validatePassword(cleanPassword);

    if (!isEmailValid || !isPasswordValid) {
      playError();
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();

      let profile: User;
      if (canContinueSession && observerSession) {
        // Recheck on submit: an expired, switched or demoted session must fail closed.
        const verified = await verifyObserverSession(
          supabase.auth,
          async () =>
            (await (await import("@/lib/api")).default.get<User>("/auth/me")).data,
          { id: observerSession.id, email: cleanEmail }
        );
        if (!verified) {
          setObserverSession(null);
          setPassword("");
          setError(
            "Session is no longer available. Enter your password to sign in."
          );
          setIsLoading(false);
          return;
        }
        profile = verified.profile;
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });
        if (authError) throw authError;
        const response = await (
          await import("@/lib/api")
        ).default.get<User>("/auth/me");
        profile = response.data;
      }

      // Store profile in sessionStorage for dashboard layout backward-compat
      sessionStorage.setItem("user", JSON.stringify(profile));
      sessionStorage.removeItem("isDemo");
      localStorage.removeItem("demo_users");
      localStorage.removeItem("demo_tasks");
      localStorage.removeItem("demo_hours");

      playSpaceLoginSound();
      setAmbientMode('portal');
      setTimeout(() => router.push("/dashboard"), 1200);
    } catch (err) {
      playError();
      const errObj = err as {
        message?: string;
        response?: { data?: { message?: string } };
      };
      setError(
        errObj.message || errObj.response?.data?.message || "Login failed"
      );
      setIsLoading(false);
    }
  };

  // Portfolio Demo Login
  const handleGuestLogin = async () => {
    setIsLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: "visitor@enactus.com",
        password: "visitor2025",
      });

      if (authError) throw authError;

      const { data: profile } = await (
        await import("@/lib/api")
      ).default.get("/auth/me");
      sessionStorage.setItem("user", JSON.stringify(profile));
      sessionStorage.removeItem("isDemo");
      localStorage.removeItem("demo_users");
      localStorage.removeItem("demo_tasks");
      localStorage.removeItem("demo_hours");

      playSpaceLoginSound();
      setAmbientMode('portal');
      setTimeout(() => router.push("/dashboard"), 800);
    } catch {
      playError();
      setError("Guest login failed. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Three.js Space Background */}
      <SpaceBackground />

      <div className="relative z-10 flex items-center justify-center min-h-screen p-4 sm:p-6">
        {/* Main Glassmorphic Login Card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="w-full max-w-md"
        >
          <div className="relative backdrop-blur-2xl bg-[#0B1638]/70 border border-[#FFBF10]/35 shadow-[0_0_60px_rgba(15,30,74,0.95),0_0_25px_rgba(255,191,16,0.18)] rounded-2xl overflow-hidden p-6 sm:p-8 md:p-10">
            {/* Top Specular Edge Highlight for Ultra-Craft Glassmorphism */}
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/70 to-transparent pointer-events-none" />

            {/* Header Section */}
            <div className="text-center mb-8">
              <h1 className="text-3xl sm:text-4xl font-extrabold tracking-[0.25em] text-white uppercase drop-shadow-[0_0_24px_rgba(255,255,255,0.35)]">
                ENACTUS
              </h1>
              <p className="text-[10px] sm:text-xs tracking-[0.22em] text-[#FFBF10] font-bold uppercase mt-2 drop-shadow-[0_0_10px_rgba(255,191,16,0.5)]">
                CHAPTER MANAGEMENT PORTAL
              </p>
              <p className="text-xs text-gray-300 mt-2 font-normal tracking-wide">
                Enter your credentials to access the portal
              </p>
            </div>

            {/* Form */}
            <form onSubmit={handleLogin} className="space-y-5">
              {/* Email Input */}
              <div className="space-y-2">
                <Label
                  htmlFor="email"
                  className="text-xs font-bold tracking-wider text-gray-200 uppercase"
                >
                  EMAIL ADDRESS
                </Label>
                <div className="relative">
                  <Input
                    id="email"
                    type="email"
                    placeholder="name@enactus.com"
                    value={email}
                    onFocus={() => playClick()}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailError("");
                      setError("");
                    }}
                    onBlur={() => {
                      validateEmail(email);
                    }}
                    required
                    className={`h-12 bg-[#02040A]/80 border border-white/20 focus:border-[#FFBF10] text-white placeholder:text-gray-500 rounded-lg text-sm selection:bg-[#FFBF10] selection:text-[#050914] caret-[#FFBF10] transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus:shadow-[0_0_15px_rgba(255,191,16,0.25)] focus-visible:outline-none ${
                      emailError ? "border-red-500 focus:border-red-500" : ""
                    }`}
                  />
                </div>
                {emailError && (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-red-400 text-xs font-medium"
                  >
                    {emailError}
                  </motion.p>
                )}
              </div>

              {/* Password Input */}
              {!canContinueSession && (
                <div className="space-y-2">
                  <Label
                    htmlFor="password"
                    className="text-xs font-bold tracking-wider text-gray-200 uppercase"
                  >
                    PASSWORD
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••"
                      value={password}
                      onFocus={() => playClick()}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setPasswordError("");
                        setError("");
                      }}
                      onBlur={() => {
                        validatePassword(password);
                      }}
                      required
                      className={`h-12 bg-[#02040A]/80 border border-white/20 focus:border-[#FFBF10] text-white placeholder:text-gray-500 rounded-lg pr-12 text-sm selection:bg-[#FFBF10] selection:text-[#050914] caret-[#FFBF10] transition-all duration-200 focus-visible:ring-1 focus-visible:ring-[#FFBF10] focus:shadow-[0_0_15px_rgba(255,191,16,0.25)] focus-visible:outline-none ${
                        passwordError
                          ? "border-red-500 focus:border-red-500"
                          : ""
                      }`}
                    />
                    {/* Password Toggle */}
                    <button
                      type="button"
                      onClick={() => {
                        playClick();
                        setShowPassword(!showPassword);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-8 h-8 text-gray-400 hover:text-[#FFBF10] transition-colors"
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showPassword ? (
                        <EyeOff className="h-5 w-5" />
                      ) : (
                        <Eye className="h-5 w-5" />
                      )}
                    </button>
                  </div>
                  {passwordError && (
                    <motion.p
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-red-400 text-xs font-medium"
                    >
                      {passwordError}
                    </motion.p>
                  )}
                </div>
              )}

              {canContinueSession && (
                <div className="bg-[#FFBF10]/10 border border-[#FFBF10]/40 rounded-lg p-3">
                  <p
                    role="status"
                    className="text-[#FFBF10] text-xs font-medium tracking-wide text-center"
                  >
                    VERIFIED SESSION — CONTINUE WITHOUT RE-ENTERING YOUR PASSWORD
                  </p>
                </div>
              )}

              {/* Error Message Alert */}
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

              {/* Primary Sign In Button */}
              <Button
                type="submit"
                disabled={isLoading}
                className="w-full h-12 bg-[#FFBF10] hover:bg-[#FFBF10]/95 active:scale-[0.99] text-[#050914] font-extrabold tracking-[0.18em] text-sm rounded-lg transition-all duration-200 shadow-[0_0_25px_rgba(255,191,16,0.4)] hover:shadow-[0_0_35px_rgba(255,191,16,0.6)] disabled:opacity-50 disabled:cursor-not-allowed uppercase"
              >
                {isLoading ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-[#050914] border-t-transparent rounded-full animate-spin" />
                    <span>ACCESSING...</span>
                  </span>
                ) : (
                  <span>SIGN IN</span>
                )}
              </Button>
            </form>

            {/* Visitor / Demo Entry Button */}
            <div className="mt-4">
              <Button
                type="button"
                onClick={handleGuestLogin}
                disabled={isLoading}
                variant="outline"
                className="w-full h-11 border border-[#FFBF10]/60 bg-[#FFBF10]/5 hover:bg-[#FFBF10]/15 hover:shadow-[0_0_20px_rgba(255,191,16,0.3)] active:scale-[0.99] text-[#FFBF10] font-bold tracking-wider text-xs rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed uppercase"
              >
                {isLoading ? "CONNECTING..." : "VISITOR / DEMO ENTRY"}
              </Button>
            </div>

            {/* Forgot Password Link */}
            <div className="mt-5 text-center">
              <Link
                href="/reset-password"
                onClick={() => playClick()}
                className="text-xs text-gray-400 hover:text-[#FFBF10] transition-colors underline underline-offset-4 tracking-wide"
              >
                Forgot Password?
              </Link>
            </div>
          </div>
        </motion.div>
      </div>
    </>
  );
}
