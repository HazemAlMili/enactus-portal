"use client";

// Import hooks and API
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";
import { verifyObserverSession, type VerifiedObserverSession } from "@/lib/observerSession";
import type { User } from "@/types";
import { useRouter } from "next/navigation";
import { playClick, playSuccess, playError } from "@/lib/sounds";
import { motion } from "framer-motion";
// Import UI components
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff } from "lucide-react";
// Import background
import CloudBackground from "@/components/layout/CloudBackground";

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
  const [observerSession, setObserverSession] = useState<VerifiedObserverSession | null>(null);
  const router = useRouter();
  const canContinueSession = observerSession?.email === email.trim().toLowerCase();

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    void verifyObserverSession(supabase.auth, async () => (
      await (await import("@/lib/api")).default.get<User>("/auth/me")
    ).data).then(session => { if (active) setObserverSession(session); });
    return () => { active = false; };
  }, []);

  // Validate email domain
  const validateEmail = (email: string) => {
    if (!email) {
      setEmailError("Email is required");
      return false;
    }
    if (!email.endsWith("@enactus.com")) {
      setEmailError("Invalid email address");
      return false;
    }
    setEmailError("");
    return true;
  };

  // Validate password strength
  const validatePassword = (password: string) => {
    if (!password) {
      setPasswordError("Password is required");
      return false;
    }
    if (password.length < 6) {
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
    const isPasswordValid = canContinueSession || validatePassword(cleanPassword);

    if (!isEmailValid || !isPasswordValid) return;



    playClick();
    setIsLoading(true);

    try {
      const supabase = createClient();

      let profile: User;
      if (canContinueSession && observerSession) {
        // Recheck on submit: an expired, switched or demoted session must fail closed.
        const verified = await verifyObserverSession(supabase.auth, async () => (
          await (await import("@/lib/api")).default.get<User>("/auth/me")
        ).data, { id: observerSession.id, email: cleanEmail });
        if (!verified) {
          setObserverSession(null);
          setPassword("");
          setError("Session is no longer available. Enter your password to sign in.");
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
        const response = await (await import("@/lib/api")).default.get<User>("/auth/me");
        profile = response.data;
      }

      // Store profile in sessionStorage for dashboard layout backward-compat
      sessionStorage.setItem("user", JSON.stringify(profile));
      sessionStorage.removeItem("isDemo");
      localStorage.removeItem("demo_users");
      localStorage.removeItem("demo_tasks");
      localStorage.removeItem("demo_hours");

      playSuccess();
      setTimeout(() => router.push("/dashboard"), 1500);
    } catch (err) {
      playError();
      const error = err as {
        message?: string;
        response?: { data?: { message?: string } };
      };
      setError(
        error.message || error.response?.data?.message || "Login failed",
      );
      setIsLoading(false);
    }
  };

  // Portfolio Demo Login
  const handleGuestLogin = async () => {
    playClick();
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

      playSuccess();
      router.push("/dashboard");
    } catch {
      playError();
      setError("Guest login failed. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Cloud Background - matching dashboard */}
      <CloudBackground />

      <div className="relative flex items-center justify-center min-h-screen p-2 sm:p-4">
        {/* Main Login Card - matching portal theme */}
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.15 }}
          className="w-full max-w-md"
        >
          <div className="bg-card/95 backdrop-blur-sm border-2 border-primary rounded-lg shadow-2xl shadow-purple-900/50 overflow-hidden pixel-corners">
            {/* Single Column Layout (Removed Mascot) */}
            <div className="flex justify-center items-center w-full">
              {/* Login Form Container */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.05, duration: 0.15 }}
                className="p-4 sm:p-6 md:p-8 w-full"
              >
                <div className="max-w-md mx-auto">
                  {/* Header */}
                  <div className="mb-6">
                    <h1 className="text-lg sm:text-xl md:text-2xl pixel-font bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent mb-1">
                      ENACTUS PORTAL
                    </h1>
                    <p className="text-muted-foreground text-[10px] sm:text-xs font-mono">
                      Enter your credentials to access the portal
                    </p>
                  </div>

                  {/* Form */}
                  <form onSubmit={handleLogin} className="space-y-4">
                    {/* Email Input */}
                    <div className="space-y-2">
                      <Label
                        htmlFor="email"
                        className="pixel-font text-xs text-primary"
                      >
                        EMAIL ADDRESS
                      </Label>
                      <div className="relative h-12 flex items-center">
                        <Input
                          id="email"
                          type="email"
                          placeholder="name@enactus.com"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            setEmailError("");
                            setError("");
                          }}
                          onBlur={() => {
                            validateEmail(email);
                          }}
                          required
                          className={`absolute inset-0 bg-background/50 border-2 border-primary/50 focus:border-primary text-foreground h-12 transition-colors duration-200 focus-visible:ring-0 focus-visible:outline-none shadow-none ${
                            emailError
                              ? "border-red-500 focus:border-red-500"
                              : ""
                          }`}
                        />
                      </div>
                      {emailError && (
                        <motion.p
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="text-red-400 text-xs pixel-font"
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
                          className="pixel-font text-xs text-primary"
                        >
                          PASSWORD
                        </Label>
                        <div className="relative h-12 flex items-center">
                          <Input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              setPasswordError("");
                              setError("");
                            }}
                            onBlur={() => {
                              validatePassword(password);
                            }}
                            required
                            className={`absolute inset-0 bg-background/50 border-2 border-primary/50 focus:border-primary text-foreground h-12 pr-12 transition-colors duration-200 focus-visible:ring-0 focus-visible:outline-none shadow-none ${
                              passwordError
                                ? "border-red-500 focus:border-red-500"
                                : ""
                            }`}
                          />
                          {/* Eye Toggle Button */}
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-10 h-10 text-muted-foreground hover:text-primary transition-colors z-10"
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
                            className="text-red-400 text-xs pixel-font"
                          >
                            {passwordError}
                          </motion.p>
                        )}
                      </div>
                    )}

                    {canContinueSession && (
                      <p role="status" className="text-primary text-xs pixel-font">
                        VERIFIED SESSION — CONTINUE WITHOUT RE-ENTERING YOUR PASSWORD
                      </p>
                    )}

                    {/* Error Message Display */}
                    {error && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-red-900/20 border border-red-500/50 pixel-corners p-3"
                      >
                        <p className="text-red-400 text-sm pixel-font text-center">
                          {error}
                        </p>
                      </motion.div>
                    )}

                    {/* Submit Button */}
                    <Button
                      type="submit"
                      disabled={isLoading}
                      className="w-full h-12 bg-gradient-to-r from-secondary to-accent hover:from-yellow-500 hover:to-purple-600 text-secondary-foreground font-bold pixel-font text-sm tracking-widest pixel-corners disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300 relative overflow-hidden"
                    >
                      {isLoading ? (
                        <span className="flex items-center justify-center gap-2">
                          <span className="text-xs">ACCESSING</span>
                        </span>
                      ) : (
                        <span className="flex items-center justify-center gap-2">
                          <span className="flex items-center justify-center">
                            LOGIN
                          </span>
                        </span>
                      )}

                      {/* Pixel Loading Bar Effect */}
                      {isLoading && (
                        <span className="absolute bottom-0 left-0 h-1 bg-yellow-400 animate-pixel-load" />
                      )}
                    </Button>
                  </form>

                  {/* Guest Login */}
                  <div className="mt-6 pt-5 border-t border-primary/20">
                    <button
                      type="button"
                      onClick={handleGuestLogin}
                      disabled={isLoading}
                      className="w-full text-xs pixel-font text-muted-foreground hover:text-secondary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isLoading ? "CONNECTING..." : "TRY DEMO MODE"}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </motion.div>
      </div>
    </>
  );
}
