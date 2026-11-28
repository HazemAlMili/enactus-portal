"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { isEffectiveHRCoordinator, isEffectiveHRTeamLeader, isRestrictedLegacyHR, isRetiredDirector } from '@/lib/hrIdentity';
import type { User } from '@/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, User as UserIcon, ShieldAlert } from 'lucide-react';
import { playClickSound } from '@/lib/sounds';

export default function WarningsInsightsPage() {
  const router = useRouter();
  const [insights, setInsights] = useState<(User & { warningCount: number })[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const stored = sessionStorage.getItem('user');
    if (stored) {
      const u = JSON.parse(stored);
      if (isRetiredDirector(u) || isRestrictedLegacyHR(u) || isEffectiveHRTeamLeader(u) || isEffectiveHRCoordinator(u)) {
        router.push('/dashboard');
        return;
      }
    }
    fetchInsights();
  }, [router]);

  const fetchInsights = async () => {
    try {
      const { data } = await api.get('/users/warnings-insights');
      setInsights(data);
    } catch (error) {
      console.error('Failed to fetch warnings insights:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const totalWarnings = insights.reduce((acc, curr) => acc + curr.warningCount, 0);

  return (
    <div className="relative min-h-full space-y-6 pb-12">
      {/* Header Card — Cosmic Glassmorphic */}
      <div className="relative rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_45px_rgba(255,191,16,0.12)] p-6 z-10 overflow-hidden">
        {/* Specular Top Edge Highlight */}
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#FFBF10] animate-pulse" />
              <span className="text-[11px] font-orbitron font-semibold uppercase tracking-[0.2em] text-[#FFBF10]">
                ENACTUS PORTAL // DISCIPLINARY INSIGHTS
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-orbitron font-bold text-white tracking-wide flex items-center gap-3 mt-1.5">
              <ShieldAlert className="w-7 h-7 text-[#FFBF10] drop-shadow-[0_0_12px_rgba(255,191,16,0.5)]" />
              DISCIPLINARY INSIGHTS
            </h1>
            <p className="text-slate-300 font-mono text-xs sm:text-sm mt-1 uppercase tracking-wider">
              High-level overview of member warnings and disciplinary standing.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#02040A]/60 border border-[#FFBF10]/40 text-[#FFBF10] text-xs font-orbitron font-bold uppercase tracking-wider shadow-[0_0_15px_rgba(255,191,16,0.1)]">
              <span className={`w-2 h-2 rounded-full ${insights.length === 0 ? 'bg-emerald-400' : 'bg-[#FFBF10] animate-pulse'}`} />
              {insights.length === 0 ? 'SYSTEM SECURE' : `${insights.length} FLAGGED`}
            </div>
          </div>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
        <div className="relative rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_35px_rgba(255,191,16,0.08)] p-6 overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none" />
          <p className="text-[11px] font-orbitron font-semibold text-[#FFBF10] uppercase tracking-[0.18em]">
            TOTAL FLAGGED MEMBERS
          </p>
          <p className="text-4xl font-orbitron font-extrabold text-white tabular-nums mt-2">
            {insights.length}
          </p>
        </div>

        <div className="relative rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_35px_rgba(255,191,16,0.08)] p-6 overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none" />
          <p className="text-[11px] font-orbitron font-semibold text-[#FFBF10] uppercase tracking-[0.18em]">
            TOTAL ACTIVE WARNINGS
          </p>
          <p className="text-4xl font-orbitron font-extrabold text-white tabular-nums mt-2">
            {totalWarnings}
          </p>
        </div>
      </div>

      {/* MEMBER STANDING LOG Table Card */}
      <Card className="relative rounded-2xl bg-[#0B132B]/80 backdrop-blur-xl border border-[#FFBF10]/30 shadow-[0_0_45px_rgba(255,191,16,0.12)] overflow-hidden z-10">
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none" />
        
        <CardHeader className="p-6 border-b border-slate-800/80 bg-[#060B19]/50">
          <CardTitle className="font-orbitron text-base font-bold text-white flex items-center gap-2.5 tracking-wide">
            <AlertTriangle className="w-5 h-5 text-[#FFBF10]" />
            MEMBER STANDING LOG
          </CardTitle>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-12 space-y-4 text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-2 border-t-[#FFBF10] border-r-transparent border-b-[#FFBF10] border-l-transparent mb-2" />
              <p className="font-orbitron text-xs text-[#FFBF10]/80 tracking-widest uppercase animate-pulse">
                SCANNING DATABASE FOR DISCIPLINARY ENTRIES...
              </p>
              <div className="space-y-3 opacity-20 max-w-md mx-auto">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-9 w-full bg-slate-700/50 rounded-lg animate-pulse" />
                ))}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-[#060B19]/80 border-b border-slate-800">
                  <TableRow className="hover:bg-transparent border-none">
                    <TableHead className="font-orbitron text-xs font-bold uppercase tracking-[0.18em] text-[#FFBF10] py-4 pl-6">
                      MEMBER
                    </TableHead>
                    <TableHead className="font-orbitron text-xs font-bold uppercase tracking-[0.18em] text-[#FFBF10] py-4">
                      DEPARTMENT
                    </TableHead>
                    <TableHead className="font-orbitron text-xs font-bold uppercase tracking-[0.18em] text-[#FFBF10] text-center py-4">
                      WARNS
                    </TableHead>
                    <TableHead className="font-orbitron text-xs font-bold uppercase tracking-[0.18em] text-[#FFBF10] py-4 pr-6">
                      STATUS
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {insights.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-20 font-orbitron text-xs text-slate-400 tracking-wider">
                        SECURE: NO MEMBERS CURRENTLY FLAGGED
                      </TableCell>
                    </TableRow>
                  ) : (
                    insights.map((user) => (
                      <TableRow 
                        key={user.id} 
                        className="hover:bg-[#FFBF10]/[0.04] border-b border-slate-800/60 font-mono text-xs transition-colors cursor-pointer"
                        onClick={() => playClickSound()}
                      >
                        <TableCell className="font-mono text-white pl-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg bg-[#060B19]/90 border border-slate-700/80 flex items-center justify-center text-[#FFBF10] shadow-[0_0_10px_rgba(255,191,16,0.1)]">
                              <UserIcon className="w-4 h-4 text-[#FFBF10]" />
                            </div>
                            <span className="font-semibold text-white tracking-wide">{user.name}</span>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-slate-300 text-xs py-4">
                          <span className="px-2.5 py-1 rounded-full bg-[#060B19]/80 border border-slate-700/80 text-slate-300 font-mono text-[11px]">
                            {user.department}
                          </span>
                        </TableCell>
                        <TableCell className="text-center py-4">
                          <Badge
                            variant="outline"
                            className={`rounded-full px-2.5 py-0.5 text-xs font-orbitron font-bold border ${
                              user.warningCount >= 3 
                                ? 'border-red-500/50 text-red-400 bg-red-500/15 shadow-[0_0_12px_rgba(239,68,68,0.25)]' 
                                : user.warningCount >= 2 
                                ? 'border-orange-500/50 text-orange-400 bg-orange-500/15 shadow-[0_0_10px_rgba(249,115,22,0.2)]' 
                                : 'border-[#FFBF10]/50 text-[#FFBF10] bg-[#FFBF10]/10 shadow-[0_0_10px_rgba(255,191,16,0.15)]'
                            }`}
                          >
                            {user.warningCount}
                          </Badge>
                        </TableCell>
                        <TableCell className="pr-6 py-4">
                          <span className={`text-[11px] font-orbitron font-bold tracking-wider uppercase ${
                            user.warningCount >= 3 
                              ? 'text-red-400 animate-pulse drop-shadow-[0_0_8px_rgba(239,68,68,0.5)]' 
                              : user.warningCount >= 2 
                              ? 'text-orange-400' 
                              : 'text-[#FFBF10]/90'
                          }`}>
                            {user.warningCount >= 3 ? 'CRITICAL RISK' : 
                             user.warningCount >= 2 ? 'UNDER REVIEW' : 
                             'WATCH LIST'}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Confidentiality Footer Banner */}
      <div className="relative rounded-xl bg-[#0B132B]/70 backdrop-blur-md border border-[#FFBF10]/25 p-4 shadow-[0_0_20px_rgba(255,191,16,0.06)] z-10">
        <p className="text-[11px] font-orbitron font-semibold text-[#FFBF10]/90 leading-relaxed uppercase tracking-wider text-center sm:text-left">
          CONFIDENTIAL HR DATA // ACCESS RESTRICTED TO BOARD MEMBERS AND HR PERSONNEL ONLY // ALL ACCESS IS LOGGED FOR SECURITY PURPOSES.
        </p>
      </div>
    </div>
  );
}
