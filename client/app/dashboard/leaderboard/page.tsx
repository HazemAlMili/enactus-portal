"use client";

import { useState, useEffect, memo } from "react";
import { useRouter } from "next/navigation";
import api from "@/lib/api";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Trophy } from "lucide-react";
import { formatMinutesToPseudoDecimal } from "@/lib/timeUtils";
import { COSMIC_CLASSES } from "@/lib/cosmicTheme";

export const dynamic = "force-dynamic";

// Define types for leaderboard data
interface LeaderboardUser {
  id: string;
  name: string;
  department?: string;
  hoursApproved?: number;
}

// ⚡ Optimized row - React.memo prevents re-renders
const LeaderboardRow = memo(
  ({ user, index }: { user: LeaderboardUser; index: number }) => (
    <TableRow className="border-b border-white/10 hover:bg-[#152C6E]/35 transition-colors">
      {/* Rank - Ultra-compact for mobile */}
      <TableCell className="font-bold text-white font-orbitron text-[10px] sm:text-xs w-[54px] sm:w-[64px] md:w-[10%] px-2 sm:px-3 md:px-5 py-3.5">
        {index < 3 ? (
          <div
            className={`flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-lg font-orbitron font-extrabold text-[10px] sm:text-xs ${
              index === 0
                ? "bg-[#FFBF10] text-[#02040A] shadow-[0_0_16px_rgba(255,191,16,0.55)]"
                : index === 1
                  ? "bg-slate-300 text-[#02040A] shadow-[0_0_12px_rgba(203,213,225,0.35)]"
                  : "bg-amber-600/90 text-white border border-amber-400/40"
            }`}
          >
            {index + 1}
          </div>
        ) : (
          <span className="text-slate-400 font-orbitron text-[10px] sm:text-xs tracking-wider">
            #{index + 1}
          </span>
        )}
      </TableCell>
      {/* Player - Truncate on mobile for better fit */}
      <TableCell className="text-white font-orbitron font-semibold tracking-[0.06em] text-[11px] sm:text-xs md:text-sm w-[40%] sm:w-[45%] md:w-[50%] px-2 sm:px-3 md:px-5 py-3.5">
        <span className="block truncate" title={user.name}>
          {user.name}
        </span>
      </TableCell>
      {/* Guild - Compact badge, centered */}
      <TableCell className="w-[25%] sm:w-[25%] md:w-[25%] px-2 sm:px-3 md:px-5 py-3.5 text-center">
        <span className="inline-block px-2.5 py-1 rounded-full bg-[#02040A]/75 border border-blue-400/40 text-blue-200 font-orbitron font-semibold tracking-[0.12em] text-[9px] sm:text-[10px] uppercase truncate max-w-full shadow-[0_0_12px_rgba(59,130,246,0.14)]">
          {user.department || "N/A"}
        </span>
      </TableCell>
      {/* Hours - Right aligned, compact */}
      <TableCell className="text-right font-orbitron tabular-nums text-[#FFBF10] text-[11px] sm:text-xs md:text-sm font-bold tracking-[0.08em] w-[20%] sm:w-[15%] md:w-[15%] px-2 sm:px-3 md:px-5 py-3.5">
        {formatMinutesToPseudoDecimal(user.hoursApproved || 0)}
      </TableCell>
    </TableRow>
  ),
);
LeaderboardRow.displayName = "LeaderboardRow";

export default function LeaderboardPage() {
  const [users, setUsers] = useState<LeaderboardUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userRank, setUserRank] = useState<number | null>(null);
  const router = useRouter();

  useEffect(() => {
    const userStr = sessionStorage.getItem("user");
    if (!userStr) {
      router.push("/");
      return;
    }

    let mounted = true;

    const fetchLeaderboard = async () => {
      try {
        const { data } = await api.get(`/users/leaderboard`);

        if (mounted) {
          // Backward compatibility check in case old cache is returned
          if (Array.isArray(data)) {
            setUsers(data);
          } else {
            setUsers(data.topUsers || []);
            setUserRank(data.currentUserRank);
          }
          setError(null);
        }
      } catch (error) {
        console.error("Failed to fetch leaderboard:", error);
        if (mounted) {
          setError("Failed to load crew rankings.");
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchLeaderboard();

    return () => {
      mounted = false;
    };
  }, [router]);

  // Error state
  if (error) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto p-2 sm:p-4 md:p-6">
        <div className="relative backdrop-blur-2xl bg-[#0B1638]/80 border border-red-500/40 rounded-2xl overflow-hidden flex items-center gap-3.5 p-5 sm:p-6 shadow-[0_0_40px_rgba(239,68,68,0.16)]">
          <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-red-400/70 to-transparent pointer-events-none" />
          <div className="p-2.5 bg-red-500/10 border border-red-500/30 rounded-xl shrink-0">
            <Trophy className="h-5 w-5 sm:h-6 sm:w-6 text-red-400" />
          </div>
          <h2 className="font-orbitron text-xl sm:text-2xl font-extrabold tracking-[0.16em] text-white uppercase">
            ERROR
          </h2>
        </div>
        <Card className="relative backdrop-blur-2xl bg-[#0B1638]/75 border border-red-500/40 rounded-2xl overflow-hidden py-0">
          <CardContent className="p-8 text-center">
            <p className="text-red-300 font-orbitron text-xs sm:text-sm mb-5 tracking-[0.1em]">{error}</p>
            <button
              onClick={() => {
                setError(null);
                setLoading(true);
                api
                  .get("/users/leaderboard")
                  .then(({ data }) => {
                    if (Array.isArray(data)) {
                      setUsers(data);
                      setUserRank(null);
                    } else {
                      setUsers(data.topUsers || []);
                      setUserRank(data.currentUserRank);
                    }
                  })
                  .catch((err) => {
                    const error = err as Error;
                    setError(error.message);
                  })
                  .finally(() => setLoading(false));
              }}
              className="rounded-lg bg-[#FFBF10] hover:bg-[#FFD043] text-[#02040A] px-6 py-2.5 font-orbitron font-extrabold tracking-[0.14em] text-xs uppercase transition-all shadow-[0_0_20px_rgba(255,191,16,0.3)]"
            >
              RETRY
            </button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Empty state
  if (!loading && users.length === 0) {
    return (
      <div className="space-y-6 max-w-6xl mx-auto p-2 sm:p-4 md:p-6">
        <div className={`${COSMIC_CLASSES.card} flex items-center gap-3.5 p-5 sm:p-6`}>
          <div className={COSMIC_CLASSES.cardSpecular} />
          <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0">
            <Trophy className="h-5 w-5 sm:h-6 sm:w-6 text-[#FFBF10]" />
          </div>
          <h2 className="font-orbitron text-xl sm:text-2xl font-extrabold tracking-[0.16em] text-white uppercase">
            CREW RANKINGS
          </h2>
        </div>
        <Card className={`${COSMIC_CLASSES.card} py-0`}>
          <div className={COSMIC_CLASSES.cardSpecular} />
          <CardContent className="p-10 text-center">
            <p className="text-slate-300/70 font-orbitron text-xs sm:text-sm tracking-[0.16em] uppercase">
              NO DATA
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Main content
  return (
    <div className="space-y-6 max-w-6xl mx-auto p-2 sm:p-4 md:p-6">
      {/* Header */}
      <div className={`${COSMIC_CLASSES.card} flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4 sm:p-6`}>
        <div className={COSMIC_CLASSES.cardSpecular} />
        <div className="p-2.5 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-xl shrink-0 shadow-[0_0_16px_rgba(255,191,16,0.16)]">
          <Trophy className="h-5 w-5 sm:h-6 sm:w-6 text-[#FFBF10]" />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center w-full gap-2 sm:gap-0">
          <h2 className="font-orbitron text-xl sm:text-2xl md:text-3xl font-extrabold tracking-[0.16em] text-white uppercase drop-shadow-[0_0_18px_rgba(255,255,255,0.28)] leading-tight">
            CREW RANKINGS
          </h2>
          <div className="sm:ml-auto inline-flex items-center px-3.5 py-1.5 rounded-lg bg-[#02040A]/75 border border-[#FFBF10]/35 text-xs sm:text-sm font-orbitron font-bold tracking-[0.16em] text-[#FFBF10] uppercase w-fit shadow-[0_0_15px_rgba(255,191,16,0.14)]">
            {userRank !== null ? `YOUR RANK: ${userRank}` : `TOP 5`}
          </div>
        </div>
      </div>

      {/* Table with fixed layout - prevents expensive calculations! */}
      <Card className={`${COSMIC_CLASSES.card} py-0`}>
        <div className={COSMIC_CLASSES.cardSpecular} />
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto cosmic-scrollbar">
            {/* Mobile: Smaller table, Desktop: Full width */}
            <Table className="w-full table-fixed min-w-[360px] sm:min-w-[420px]">
              <TableHeader>
                <TableRow className="border-b border-[#FFBF10]/25 bg-[#02040A]/50 hover:bg-[#02040A]/50">
                  {/* Ultra-compact for mobile */}
                  <TableHead className="text-[#FFBF10] font-orbitron font-bold tracking-[0.14em] uppercase text-[9px] sm:text-[10px] md:text-xs w-[54px] sm:w-[64px] md:w-[10%] px-2 sm:px-3 md:px-5 h-12">
                    RANK
                  </TableHead>
                  <TableHead className="text-[#FFBF10] font-orbitron font-bold tracking-[0.14em] uppercase text-[9px] sm:text-[10px] md:text-xs w-[40%] sm:w-[45%] md:w-[50%] px-2 sm:px-3 md:px-5 h-12">
                    CREW MEMBER
                  </TableHead>
                  <TableHead className="text-[#FFBF10] font-orbitron font-bold tracking-[0.14em] uppercase text-[9px] sm:text-[10px] md:text-xs w-[25%] sm:w-[25%] md:w-[25%] px-2 sm:px-3 md:px-5 h-12 text-center">
                    SECTOR
                  </TableHead>
                  <TableHead className="text-right text-[#FFBF10] font-orbitron font-bold tracking-[0.14em] uppercase text-[9px] sm:text-[10px] md:text-xs w-[20%] sm:w-[15%] md:w-[15%] px-2 sm:px-3 md:px-5 h-12">
                    HRS
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user, index) => (
                  <LeaderboardRow
                    key={user.id || index}
                    user={user}
                    index={index}
                  />
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Motivational Quote Footer */}
      <div className="mt-6 text-center max-w-2xl mx-auto px-4 flex flex-col items-center gap-4">
        <div className="h-[2px] w-16 rounded-full bg-[#FFBF10]/65 shadow-[0_0_12px_rgba(255,191,16,0.45)]" />
        <p className="text-slate-300/75 text-xs sm:text-sm md:text-base font-orbitron tracking-[0.14em] italic uppercase leading-relaxed break-words">
          &quot;
          {(() => {
            const quotes = [
              "Success is not final, failure is not fatal: it is the courage to continue that counts.",
              "The only way to do great work is to love what you do.",
              "Excellence is not a destination; it is a continuous journey that never ends.",
              "Alone we can do so little; together we can do so much.",
              "The difference between ordinary and extraordinary is that little extra.",
              "Your only limit is you.",
              "Dream big, work hard, stay focused.",
              "Champions keep playing until they get it right.",
              "The harder you work, the luckier you get.",
              "Success doesn't just find you. You have to go out and get it.",
            ];
            // Use a simple hash to pick a consistent quote
            const hash = users.length > 0 ? users[0]?.name?.length || 0 : 0;
            return quotes[hash % quotes.length];
          })()}
          &quot;
        </p>
      </div>
    </div>
  );
}
