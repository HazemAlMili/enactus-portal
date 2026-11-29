import { Building } from "lucide-react";
import { COSMIC_CLASSES } from "@/lib/cosmicTheme";

/**
 * Departments Loading Skeleton - Cosmic Space Design System
 */
export default function DepartmentsLoading() {
  const departments = ['IT', 'HR', 'PM'];
  const membersPerDept = 4;

  return (
    <div className="space-y-8 w-full max-w-full overflow-hidden p-1">
      {/* Header Skeleton */}
      <div className={`${COSMIC_CLASSES.card} flex flex-col md:flex-row justify-between items-start md:items-center gap-4 p-5 sm:p-6`}>
        <div className={COSMIC_CLASSES.cardSpecular} />
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0">
            <Building className="w-5 h-5 sm:w-6 sm:h-6 text-[#FFBF10]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-orbitron text-xl sm:text-2xl md:text-3xl font-extrabold tracking-[0.16em] text-white uppercase">
              SECTOR HUB
            </h2>
            <p className="font-orbitron text-[10px] sm:text-xs tracking-[0.14em] text-[#FFBF10]/80 uppercase mt-1">
              VIEW ACTIVE CREW MEMBERS AND DEPARTMENT MISSIONS
            </p>
          </div>
        </div>

        {/* Dropdown Skeleton */}
        <div className="w-full md:w-52 shrink-0">
          <div className="h-10 bg-[#060B19]/90 border border-[#FFBF10]/30 rounded-lg animate-pulse" />
        </div>
      </div>

      {/* Tab Switcher Skeleton */}
      <div className="flex gap-3 px-1">
        <div className="h-10 w-28 bg-[#0F1E4A]/80 border border-[#FFBF10]/50 rounded-lg animate-pulse" />
        <div className="h-10 w-28 bg-[#0B1638]/60 border border-white/15 rounded-lg animate-pulse" />
      </div>

      {/* Departments Skeleton */}
      <div className="space-y-8 pb-8">
        {departments.map((dept) => (
          <div key={dept} className="space-y-4">
            {/* Department Header Skeleton */}
            <div className="flex flex-wrap items-center gap-4">
              <div className={`${COSMIC_CLASSES.badgeGold} animate-pulse`}>
                {dept} SECTOR
              </div>
              <div className="h-[1px] bg-gradient-to-r from-[#FFBF10]/40 via-blue-400/20 to-transparent flex-1 min-w-[50px]" />
            </div>

            {/* Members Grid Skeleton */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[...Array(membersPerDept)].map((_, idx) => (
                <div
                  key={idx}
                  className="relative backdrop-blur-2xl bg-[#0B1638]/70 border border-[#FFBF10]/20 rounded-2xl p-5 flex items-center gap-4 overflow-hidden"
                >
                  <div className="w-1 h-12 bg-[#FFBF10]/30 rounded-full animate-pulse" />
                  <div className="flex-1 space-y-2.5 min-w-0">
                    <div className="h-4 w-32 bg-white/15 rounded-md animate-pulse" />
                    <div className="h-3 w-20 bg-white/10 rounded-md animate-pulse" />
                  </div>
                  <div className="flex flex-col items-center pl-4 border-l border-white/10 min-w-[80px] gap-1.5">
                    <span className="text-[9px] text-slate-400 font-orbitron tracking-[0.16em] uppercase">HOURS</span>
                    <div className="h-6 w-10 bg-[#FFBF10]/20 rounded-md animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Loading message */}
      <div className="text-center">
        <p className="text-slate-300/60 font-orbitron text-xs tracking-[0.2em] uppercase animate-pulse">
          LOADING SECTOR DATA...
        </p>
      </div>
    </div>
  );
}
