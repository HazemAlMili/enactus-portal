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
    <TableRow className="border-b border-primary/10 hover:bg-primary/5 transition-colors">
      {/* Rank - Ultra-compact for mobile */}
      <TableCell className="font-bold text-white pixel-font text-[9px] sm:text-[10px] md:text-xs w-[50px] sm:w-[55px] md:w-[10%] px-1 sm:px-2 md:px-4">
        {index < 3 ? (
          <div
            className={`flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 md:w-7 md:h-7 pixel-corners text-[8px] sm:text-[9px] md:text-xs ${
              index === 0
                ? "bg-yellow-500 text-black"
                : index === 1
                  ? "bg-gray-400 text-black"
                  : "bg-amber-700 text-white"
            }`}
          >
            {index + 1}
          </div>
        ) : (
          <span className="text-gray-500 text-[9px] sm:text-[10px]">
            #{index + 1}
          </span>
        )}
      </TableCell>
      {/* Player - Truncate on mobile for better fit */}
      <TableCell className="text-white pixel-font text-[9px] sm:text-[10px] md:text-xs w-[40%] sm:w-[45%] md:w-[50%] px-1 sm:px-2 md:px-4">
        <span className="block truncate" title={user.name}>
          {user.name}
        </span>
      </TableCell>
      {/* Guild - Compact badge, centered */}
      <TableCell className="w-[25%] sm:w-[25%] md:w-[25%] px-1 sm:px-2 md:px-4 text-center">
        <span className="inline-block px-1.5 sm:px-2 py-0.5 sm:py-1 text-accent border border-accent/50 pixel-corners pixel-font text-[7px] sm:text-[8px] md:text-[10px] truncate max-w-full">
          {user.department || "N/A"}
        </span>
      </TableCell>
      {/* Hours - Right aligned, compact */}
      <TableCell className="text-right pixel-font text-secondary text-[9px] sm:text-[10px] md:text-xs font-bold w-[20%] sm:w-[15%] md:w-[15%] px-1 sm:px-2 md:px-4">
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
          setError("Failed to load leaderboard.");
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
      <div className="space-y-6">
        <div className="flex items-center gap-3 mb-6 bg-card p-6 border-b-4 border-b-destructive pixel-corners">
          <div className="w-6 h-6 sm:w-8 sm:h-8 flex items-center justify-center shrink-0">
            <Trophy className="h-6 w-6 sm:h-8 sm:w-8 text-destructive" />
          </div>
          <h2 className="text-xl sm:text-2xl md:text-3xl pixel-font text-white">
            ERROR
          </h2>
        </div>
        <Card className="bg-card border-2 border-destructive pixel-corners">
          <CardContent className="p-8 text-center">
            <p className="text-destructive pixel-font text-sm mb-4">{error}</p>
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
              className="pixel-corners bg-primary hover:bg-primary/80 text-white px-6 py-3 pixel-font text-xs"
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
      <div className="space-y-6">
        <div className="flex items-center gap-3 mb-6 bg-card p-6 border-b-4 border-b-secondary pixel-corners">
          <div className="w-6 h-6 sm:w-8 sm:h-8 flex items-center justify-center shrink-0">
            <Trophy className="h-6 w-6 sm:h-8 sm:w-8 text-secondary" />
          </div>
          <h2 className="text-xl sm:text-2xl md:text-3xl pixel-font text-white">
            LEADERBOARD
          </h2>
        </div>
        <Card className="bg-card border-2 border-primary pixel-corners">
          <CardContent className="p-8 text-center">
            <p className="text-white/60 pixel-font text-sm">NO DATA</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Main content
  return (
    <div className="space-y-4 sm:space-y-6 p-2 sm:p-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 bg-card p-3 sm:p-4 md:p-6 border-b-4 border-b-secondary pixel-corners">
        <div className="w-6 h-6 sm:w-8 sm:h-8 flex items-center justify-center shrink-0">
          <Trophy className="h-6 w-6 sm:h-8 sm:w-8 text-secondary" />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center w-full gap-1 sm:gap-0">
          <h2 className="text-lg sm:text-xl md:text-2xl lg:text-3xl pixel-font text-white leading-tight">
            LEADERBOARD
          </h2>
          <div className="text-xs sm:text-sm text-white/60 pixel-font sm:ml-auto">
            {userRank !== null ? `YOUR RANK: ${userRank}` : `TOP 5`}
          </div>
        </div>
      </div>

      {/* Table with fixed layout - prevents expensive calculations! */}
      <Card className="bg-card border-2 border-primary pixel-corners overflow-hidden">
        <CardContent className="p-0">
          <div className="w-full overflow-x-auto">
            {/* Mobile: Smaller table, Desktop: Full width */}
            <Table className="w-full table-fixed min-w-[360px] sm:min-w-[420px]">
              <TableHeader>
                <TableRow className="border-b border-primary/30">
                  {/* Ultra-compact for mobile */}
                  <TableHead className="text-primary pixel-font text-[9px] sm:text-[10px] md:text-xs w-[50px] sm:w-[60px] md:w-[10%] px-1 sm:px-2 md:px-4">
                    RANK
                  </TableHead>
                  <TableHead className="text-primary pixel-font text-[9px] sm:text-[10px] md:text-xs w-[40%] sm:w-[45%] md:w-[50%] px-1 sm:px-2 md:px-4">
                    PLAYER
                  </TableHead>
                  <TableHead className="text-primary pixel-font text-[9px] sm:text-[10px] md:text-xs w-[25%] sm:w-[25%] md:w-[25%] px-1 sm:px-2 md:px-4 text-center">
                    GUILD
                  </TableHead>
                  <TableHead className="text-right text-primary pixel-font text-[9px] sm:text-[10px] md:text-xs w-[20%] sm:w-[15%] md:w-[15%] px-1 sm:px-2 md:px-4">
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
      <div className="mt-6 text-center max-w-2xl mx-auto px-4">
        <p className="text-white/40 text-xs sm:text-sm md:text-base pixel-font animate-pulse italic leading-relaxed break-words">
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
