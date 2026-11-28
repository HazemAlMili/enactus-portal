"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { isEffectiveHRCoordinator, isEffectiveHRTeamLeader, isRestrictedLegacyHR, isRetiredDirector } from '@/lib/hrIdentity';
import type { User } from '@/types';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, User as UserIcon, ShieldAlert } from 'lucide-react';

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

  return (
    <div className="space-y-8 p-6 max-w-7xl mx-auto animate-in fade-in duration-500">
      <div className="border-b-2 border-red-500/20 pb-4">
        <h1 className="text-3xl pixel-font text-white glow-text flex items-center gap-3">
          <ShieldAlert className="w-8 h-8 text-red-500" />
          DISCIPLINARY INSIGHTS
        </h1>
        <p className="text-gray-400 font-mono text-sm mt-1 uppercase tracking-widest">
          High-level overview of member warnings and disciplinary standing.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="bg-card border-l-4 border-l-red-500 border-y border-r border-primary/20 pixel-corners">
          <CardHeader className="pb-2">
            <CardDescription className="text-[10px] pixel-font text-red-400">TOTAL FLAGGED MEMBERS</CardDescription>
            <CardTitle className="text-4xl white pixel-font tabular-num">{insights.length}</CardTitle>
          </CardHeader>
        </Card>
        
        <Card className="bg-card border-l-4 border-l-orange-500 border-y border-r border-primary/20 pixel-corners">
          <CardHeader className="pb-2">
            <CardDescription className="text-[10px] pixel-font text-orange-400">TOTAL ACTIVE WARNINGS</CardDescription>
            <CardTitle className="text-4xl white pixel-font tabular-num">
              {insights.reduce((acc, curr) => acc + curr.warningCount, 0)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card className="bg-card/50 border-2 border-primary/20 pixel-corners overflow-hidden shadow-2xl shadow-red-500/5">
        <CardHeader className="bg-primary/5 border-b border-primary/20">
          <CardTitle className="pixel-font text-lg text-white flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-red-500" />
            MEMBER STANDING LOG
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-12 space-y-6 text-center">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-red-500 mb-4"></div>
              <p className="pixel-font text-red-500/50 text-xs animate-pulse">SCANNING DATABASE FOR DISCIPLINARY ENTRIES...</p>
              <div className="space-y-3 opacity-20">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 w-full bg-white/5 pixel-corners animate-pulse" />
                ))}
              </div>
            </div>
          ) : (
            <Table>
              <TableHeader className="bg-black/40">
                <TableRow className="border-primary/20 hover:bg-transparent">
                  <TableHead className="pixel-font text-xs text-primary">MEMBER</TableHead>
                  <TableHead className="pixel-font text-xs text-primary">DEPARTMENT</TableHead>
                  <TableHead className="pixel-font text-xs text-primary text-center">WARNS</TableHead>
                  <TableHead className="pixel-font text-xs text-primary">STATUS</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {insights.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-20 opacity-30 font-mono">
                      SECURE: NO MEMBERS CURRENTLY FLAGGED
                    </TableCell>
                  </TableRow>
                ) : (
                  insights.map((user) => (
                    <TableRow key={user.id} className="border-primary/10 hover:bg-red-500/5 transition-colors">
                      <TableCell className="font-mono text-white">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-primary/20 pixel-corners flex items-center justify-center">
                            <UserIcon className="w-4 h-4 text-primary" />
                          </div>
                          <span className="font-bold">{user.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-gray-400 text-xs">{user.department}</TableCell>
                      <TableCell className="text-center">
                        <Badge variant="outline" className={`pixel-font text-xs rounded-none border-2 ${
                          user.warningCount >= 3 ? 'border-red-500 text-red-500 bg-red-500/10' : 
                          user.warningCount >= 2 ? 'border-orange-500 text-orange-500 bg-orange-500/10' : 
                          'border-yellow-500 text-yellow-500 bg-yellow-500/10'
                        }`}>
                          {user.warningCount}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className={`text-[10px] pixel-font ${
                           user.warningCount >= 3 ? 'text-red-500 animate-pulse' : 
                           user.warningCount >= 2 ? 'text-orange-400' : 
                           'text-yellow-400/70'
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
          )}
        </CardContent>
      </Card>

      <div className="p-4 bg-red-500/5 border border-red-500/20 pixel-corners">
        <p className="text-[10px] font-mono text-red-400/60 leading-relaxed uppercase">
          Confidential HR Data // Access Restricted to Board Members and HR Personnel Only // 
          All access is logged for security purposes.
        </p>
      </div>
    </div>
  );
}
