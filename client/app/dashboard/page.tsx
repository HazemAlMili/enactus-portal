"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import api from "@/lib/api";
import { useNotification } from "@/components/ui/notification";
import { useTaskNotifications } from "@/hooks/useTaskNotifications";
import { isPersonalNotificationEligibleUser } from "@/lib/missionClassification";
import { formatMinutesToPseudoDecimal } from "@/lib/timeUtils";
import { hrDesignation } from "@/lib/hrIdentity";
import { canonicalDepartment } from "@/lib/departments";
import { COSMIC_CLASSES } from "@/lib/cosmicTheme";

// Force dynamic rendering - disable Next.js caching
export const dynamic = "force-dynamic";

// Define User Interface
interface Warning {
  reason: string;
  date: string;
  issuer: string;
}

interface User {
  id?: string;
  name: string;
  email: string;
  department?: string;
  role: string;
  position?: "Member" | "Team Leader";
  title?: string;
  hoursApproved?: number;
  tasksCompleted?: number;
  warnings?: Warning[];
}

// Define Dashboard Component
export default function Dashboard() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  // Initialize user state as null to match SSR and prevent hydration mismatch
  const [user, setUser] = useState<User | null>(null);
  const { showNotification } = useNotification();
  const { newTasksCount, pendingTasksCount } = useTaskNotifications();

  // Effect to protect the route and fetch fresh user data
  useEffect(() => {
    let active = true;

    const initAndFetch = async () => {
      const storedUser = sessionStorage.getItem("user");
      if (!storedUser) {
        router.push("/");
        return;
      }

      try {
        if (active) setUser(JSON.parse(storedUser));
      } catch {
        // ignore invalid cached JSON; fresh API call below will populate
      }

      // Fetch fresh user data with cache-busting
      try {
        const { data } = await api.get("/auth/me");
        if (active) {
          setUser(data);
          // Update session storage with fresh data
          sessionStorage.setItem("user", JSON.stringify(data));
        }
      } catch (error) {
        console.error("❌ Failed to fetch fresh user data:", error);
      }
    };

    void initAndFetch();
    return () => {
      active = false;
    };
  }, [router]);

  // Show new personal mission notification for eligible personal assignees only (scoped per account)
  useEffect(() => {
    if (user?.id && isPersonalNotificationEligibleUser(user)) {
      const shownKey = `taskNotificationShown:${user.id}`;
      const hasShownNotification = sessionStorage.getItem(shownKey);

      if (!hasShownNotification && newTasksCount > 0) {
        showNotification(
          `🎯 You have ${newTasksCount} new mission${newTasksCount > 1 ? "s" : ""} waiting! Check the Tasks page.`,
          "info",
          8000,
        );
        sessionStorage.setItem(shownKey, "true");
      } else if (!hasShownNotification && pendingTasksCount > 0) {
        showNotification(
          `📋 You have ${pendingTasksCount} pending mission${pendingTasksCount > 1 ? "s" : ""} to complete.`,
          "warning",
          6000,
        );
        sessionStorage.setItem(shownKey, "true");
      }
    }
  }, [user, newTasksCount, pendingTasksCount, showNotification]);

  // Show loading state while checking user
  if (!user) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center">
        <p className="font-orbitron text-xs tracking-[0.24em] text-slate-300/75 uppercase">
          Loading...
        </p>
      </div>
    );
  }

  // Preserved business logic & calculations
  const isBoss = [
    "Head",
    "Vice Head",
    "General President",
    "Vice President",
    "Operation Director",
    "Creative Director",
    "super_admin",
  ].includes(user.role);
  const hoursPerLevel = 10;
  const hoursEquivalent = Math.floor((user.hoursApproved || 0) / 60);
  const rawLevel = Math.floor(hoursEquivalent / hoursPerLevel) + 1;
  const displayLevel = isBoss ? "99+" : rawLevel;
  const progress = isBoss
    ? 100
    : ((hoursEquivalent % hoursPerLevel) / hoursPerLevel) * 100;

  const departmentLabel =
    user.role === "General President"
      ? "President"
      : user.role === "Vice President"
        ? "Vice"
        : user.role === "Operation Director" ||
          user.role === "Creative Director"
          ? "Director"
          : user.role === "guest"
            ? "PORTFOLIO DEMO"
            : user.department || "NO_DEPT";

  const quotes: Record<string, string[]> = {
    IT: ["Building the future, pixel by pixel."],
    HR: ["Human potential, unlocked."],
    PM: ["Vision needs execution."],
    "PR-FR": ["Stories that shape the world."],
    Organization: ["Order creates opportunity."],
    Marketing: ["Ideas that spread, win."],
    "Multi-Media": ["Reality, reimagined."],
    Presentation: ["Impact through expression."],
  };
  const deptQuotes = quotes[canonicalDepartment(user.department || "")] || [
    "Making the world better, one action at a time.",
  ];

  const cardMotion = prefersReducedMotion
    ? {}
    : {
      initial: { opacity: 0, y: 14 },
      animate: { opacity: 1, y: 0 },
      transition: { duration: 0.35, ease: "easeOut" as const },
    };

  return (
    <div className="p-2 sm:p-4 md:p-6 space-y-8 sm:space-y-10 min-h-[82vh] flex flex-col">
      {/* Header Section: Cosmic Welcome & Identity */}
      <motion.div
        {...cardMotion}
        className="flex flex-col md:flex-row justify-between items-start md:items-center gap-5"
      >
        <div className="w-full md:w-auto">
          <p className={COSMIC_CLASSES.eyebrowGold}>
            WELCOME,
          </p>
          <h1 className={`${COSMIC_CLASSES.displayTitle} mt-2 break-words`}>
            {user.name?.toUpperCase() || "GUEST"}
          </h1>
          {user.role === "guest" && (
            <div className="mt-3 inline-flex items-center gap-2 bg-[#FFBF10]/10 border border-[#FFBF10]/45 text-[#FFBF10] px-3 py-1.5 rounded-lg text-[10px] sm:text-xs font-orbitron font-semibold tracking-[0.14em] shadow-[0_0_16px_rgba(255,191,16,0.18)]">
              ⚠️ GUEST SESSION (DATA NOT PERSISTED TO ATLAS)
            </div>
          )}
        </div>

        {/* Role and Department Badges */}
        <div className="flex flex-col items-start md:items-end gap-2.5 w-full md:w-auto">
          <span className={`${COSMIC_CLASSES.badgeGold} truncate max-w-full`}>
            {user.role === "guest" ? "TRAINING" : hrDesignation(user)}
          </span>
          <span className={`${COSMIC_CLASSES.badgeNavy} truncate max-w-full`}>
            {departmentLabel}
          </span>
        </div>
      </motion.div>

      <div className="flex-1 flex flex-col justify-center space-y-6 sm:space-y-8">
        {/* Level / Boss Status Progress Section */}
        <motion.div
          {...cardMotion}
          transition={{ duration: 0.4, delay: prefersReducedMotion ? 0 : 0.06, ease: "easeOut" }}
          className={`${COSMIC_CLASSES.card} p-6 sm:p-8`}
        >
          {/* Top Specular Edge Highlight matching Login & Reset Password */}
          <div className={COSMIC_CLASSES.cardSpecular} />

          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-2 mb-4">
            <div>
              <h3 className={COSMIC_CLASSES.cardHeadingGold}>
                {isBoss ? "COMMAND STATUS" : `LEVEL ${displayLevel}`}
              </h3>
              <p className={`${COSMIC_CLASSES.labelMuted} mt-1.5`}>
                {isBoss
                  ? "MAXIMUM CLEARANCE"
                  : `PROMOTION AT ${(Math.floor(hoursEquivalent / hoursPerLevel) + 1) * hoursPerLevel} HOURS`}
              </p>
            </div>
            <span className="font-orbitron text-sm sm:text-base font-bold tracking-[0.16em] text-white uppercase drop-shadow-[0_0_12px_rgba(255,255,255,0.25)]">
              {isBoss
                ? 100
                : formatMinutesToPseudoDecimal(user.hoursApproved || 0)}{" "}
              HRS
            </span>
          </div>

          {/* Cosmic Hours Progress Bar */}
          <div
            role="progressbar"
            aria-valuenow={Math.round(progress)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={isBoss ? "Command status clearance" : "Level progress"}
            className="h-3 w-full bg-[#02040A]/85 border border-white/15 rounded-full overflow-hidden relative"
          >
            <div
              className="h-full bg-[#FFBF10] rounded-full relative transition-all duration-1000 shadow-[0_0_16px_rgba(255,191,16,0.55)]"
              style={{ width: `${progress}%` }}
            >
              <div className="absolute inset-0 bg-gradient-to-b from-white/30 to-transparent rounded-full" />
            </div>
          </div>
        </motion.div>

        {/* Stats Grid - ONLY FOR MEMBERS */}
        {user.role === "Member" && (
          <motion.div
            {...cardMotion}
            transition={{ duration: 0.4, delay: prefersReducedMotion ? 0 : 0.12, ease: "easeOut" }}
            className="grid grid-cols-1 md:grid-cols-2 gap-6"
          >
            {/* Tasks Card */}
            <div className={`${COSMIC_CLASSES.card} p-6 hover:border-[#FFBF10]/60 transition-colors duration-200`}>
              <div className={COSMIC_CLASSES.cardSpecular} />
              <p className="font-orbitron text-xs font-bold tracking-[0.2em] text-[#FFBF10] uppercase mb-3">
                MISSIONS DONE
              </p>
              <p className="font-orbitron text-3xl sm:text-4xl font-extrabold text-white tracking-[0.1em] drop-shadow-[0_0_16px_rgba(255,255,255,0.25)]">
                {user.tasksCompleted || 0}
              </p>
              <p className="font-orbitron text-[11px] tracking-[0.16em] text-slate-300/80 uppercase mt-2">
                COMPLETED TASKS
              </p>
            </div>

            {/* Hours Card */}
            <div className={`${COSMIC_CLASSES.card} border-blue-400/35 hover:border-blue-400/60 p-6 transition-colors duration-200`}>
              <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-blue-400/70 to-transparent pointer-events-none" />
              <p className="font-orbitron text-xs font-bold tracking-[0.2em] text-blue-300 uppercase mb-3">
                TOTAL IMPACT
              </p>
              <p className="font-orbitron text-3xl sm:text-4xl font-extrabold text-white tracking-[0.1em] drop-shadow-[0_0_16px_rgba(255,255,255,0.25)]">
                {formatMinutesToPseudoDecimal(user.hoursApproved || 0)}
              </p>
              <p className="font-orbitron text-[11px] tracking-[0.16em] text-slate-300/80 uppercase mt-2">
                LIFETIME HOURS
              </p>
            </div>
          </motion.div>
        )}

        {/* Warnings Section - ONLY FOR MEMBERS */}
        {user.role === "Member" && (
          <motion.div
            {...cardMotion}
            transition={{ duration: 0.4, delay: prefersReducedMotion ? 0 : 0.16, ease: "easeOut" }}
            className="relative backdrop-blur-2xl bg-[#0B1638]/75 border border-red-500/35 shadow-[0_0_45px_rgba(15,30,74,0.85),0_0_20px_rgba(239,68,68,0.12)] rounded-2xl overflow-hidden"
          >
            <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-red-400/65 to-transparent pointer-events-none" />

            <div className="px-6 py-4 border-b border-red-500/20 flex items-center gap-2.5">
              <span className="text-red-400">⚠️</span>
              <h3 className="font-orbitron text-xs sm:text-sm font-bold tracking-[0.18em] text-red-300 uppercase">
                WARNINGS RECEIVED
              </h3>
              <span className="ml-auto bg-red-500/20 border border-red-500/45 text-red-200 font-orbitron text-xs font-bold px-2.5 py-0.5 rounded-full">
                {user.warnings?.length || 0}
              </span>
            </div>

            <div className="p-6">
              {!user.warnings || user.warnings.length === 0 ? (
                <p className="text-slate-300/75 text-xs sm:text-sm text-center py-4 font-orbitron tracking-[0.08em]">
                  No warnings received. Keep up the good work! ✅
                </p>
              ) : (
                <div className="space-y-3 max-h-64 overflow-y-auto cosmic-scrollbar">
                  {user.warnings.map((warning, index) => (
                    <div
                      key={index}
                      className="bg-red-950/40 border border-red-500/30 rounded-xl p-4 hover:bg-red-950/60 transition-colors"
                    >
                      <div className="flex justify-between items-start mb-2 gap-2">
                        <span className="font-orbitron text-xs font-bold tracking-[0.12em] text-red-300 uppercase">
                          WARNING #{user.warnings!.length - index}
                        </span>
                        <span className="font-orbitron text-xs text-slate-300/70">
                          {new Date(warning.date).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                      <p className="text-white text-sm mb-2 leading-relaxed">
                        {warning.reason}
                      </p>
                      <p className="font-orbitron text-[11px] tracking-[0.08em] text-slate-400">
                        Issued by: {warning.issuer}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* Supporting Quote */}
        <motion.div
          {...cardMotion}
          transition={{ duration: 0.4, delay: prefersReducedMotion ? 0 : 0.2, ease: "easeOut" }}
          className="mt-6 text-center max-w-2xl mx-auto px-4 flex flex-col items-center gap-4"
        >
          <div className="h-[2px] w-16 rounded-full bg-[#FFBF10]/70 shadow-[0_0_14px_rgba(255,191,16,0.55)]" />
          <p className="font-orbitron text-slate-300/75 text-xs sm:text-sm md:text-base tracking-[0.18em] italic uppercase leading-relaxed break-words">
            &quot;{deptQuotes[0]}&quot;
          </p>
        </motion.div>
      </div>
    </div>
  );
}
