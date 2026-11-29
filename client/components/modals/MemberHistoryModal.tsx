"use client";

import { useState, useEffect, useCallback } from 'react';
import { apiError } from '@/lib/apiError';
import api from '@/lib/api';
import type { MemberHistory } from '@/types';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Clock, CheckSquare, User as UserIcon, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatMinutesToPseudoDecimal } from '@/lib/timeUtils';
import { COSMIC_CLASSES } from '@/lib/cosmicTheme';

interface MemberHistoryModalProps {
  memberId: string | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function MemberHistoryModal({ memberId, isOpen, onClose }: MemberHistoryModalProps) {
  const [activeTab, setActiveTab] = useState<'standing' | 'impact' | 'missions'>('standing');
  const [data, setData] = useState<MemberHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    if (!memberId) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const { data: history } = await api.get(`/users/${memberId}/history`);
      setData(history);
    } catch (caught) {
      const error = apiError(caught);
      console.error('Failed to fetch member history:', error);
      setErrorMsg(error.response?.data?.message || error.message || 'Failed to connect to the server.');
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    if (isOpen) void fetchHistory();
  }, [isOpen, fetchHistory]);

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="backdrop-blur-2xl bg-[#0B1638]/95 border border-[#FFBF10]/40 rounded-2xl max-w-2xl w-[95%] shadow-[0_0_60px_rgba(2,4,10,0.95),0_0_25px_rgba(255,191,16,0.16)] h-[85vh] flex flex-col p-0 overflow-hidden text-white">
        <div className={COSMIC_CLASSES.cardSpecular} />

        <div className="p-6 bg-[#0F1E4A]/60 border-b border-[#FFBF10]/20">
          <DialogTitle className="font-orbitron text-white flex items-center gap-2.5 text-base sm:text-lg font-extrabold tracking-[0.14em] uppercase">
            <div className="p-1.5 bg-[#FFBF10]/10 border border-[#FFBF10]/30 rounded-lg">
              <UserIcon className="w-5 h-5 text-[#FFBF10]" />
            </div>
            <span>{loading ? "SCANNING CREW MEMBER..." : data?.profile?.name?.toUpperCase() || "CREW MEMBER DATA"}</span>
          </DialogTitle>
          {!loading && data?.profile && (
            <DialogDescription className="text-[10px] font-orbitron tracking-[0.14em] text-slate-300 mt-2 uppercase">
              ROLE: {data.profile.role} {'//'} DEPT: {data.profile.department} {'//'} STANDING: {(data.profile.warnings?.length || 0) >= 3 ? 'CRITICAL' : 'ACTIVE'}
            </DialogDescription>
          )}
        </div>

        {/* Custom Tab Switcher */}
        <div className="flex bg-[#02040A]/75 border-b border-[#FFBF10]/20 shrink-0">
          {([
            { id: 'standing', label: 'STANDING', icon: ShieldAlert },
            { id: 'impact', label: 'IMPACT', icon: Clock },
            { id: 'missions', label: 'MISSIONS', icon: CheckSquare }
          ] as const).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex-1 flex items-center justify-center gap-2 py-3 px-2 border-r last:border-r-0 border-[#FFBF10]/15 transition-all text-[10px] font-orbitron tracking-[0.14em] uppercase",
                activeTab === tab.id
                  ? "bg-[#0F1E4A]/90 text-[#FFBF10] border-b-2 border-b-[#FFBF10] font-bold"
                  : "text-slate-400 hover:bg-[#0F1E4A]/40 hover:text-white"
              )}
            >
              <tab.icon className={cn("w-3.5 h-3.5", activeTab === tab.id ? "text-[#FFBF10]" : "text-slate-500")} />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 cosmic-scrollbar">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center space-y-4">
              <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#FFBF10] shadow-[0_0_20px_rgba(255,191,16,0.3)]"></div>
              <p className="font-orbitron text-xs tracking-[0.18em] text-[#FFBF10]/80 animate-pulse uppercase">DECRYPTING HISTORY...</p>
            </div>
          ) : errorMsg ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="text-red-400 text-4xl mb-2">⚠️</div>
              <p className="font-orbitron text-xs text-red-400 uppercase tracking-[0.14em]">{errorMsg}</p>
              <p className="text-[11px] text-slate-400 max-w-xs">
                Check if the backend server is running and the network connection is stable.
              </p>
              <Button onClick={fetchHistory} variant="outline" className="rounded-lg font-orbitron text-[10px] tracking-[0.12em] border-red-500/50 bg-red-950/50 text-red-300 hover:bg-red-900/60 hover:text-white">
                TRY AGAIN
              </Button>
            </div>
          ) : data ? (
            <>
              {/* STANDING TAB */}
              {activeTab === 'standing' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <Card className="bg-[#060B19]/80 border border-[#FFBF10]/25 rounded-xl py-0">
                      <CardHeader className="p-3.5 pb-1">
                        <p className="text-[9px] font-orbitron tracking-[0.14em] text-[#FFBF10] uppercase">Warning Count</p>
                      </CardHeader>
                      <CardContent className="p-3.5 pt-0">
                        <p className="text-xl font-orbitron font-bold text-white">{data.profile.warnings?.length || 0}</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-[#060B19]/80 border border-blue-400/25 rounded-xl py-0">
                      <CardHeader className="p-3.5 pb-1">
                        <p className="text-[9px] font-orbitron tracking-[0.14em] text-blue-300 uppercase">Points Lost</p>
                      </CardHeader>
                      <CardContent className="p-3.5 pt-0">
                        <p className="text-xl font-orbitron font-bold text-white">{(data.profile.warnings?.length || 0) * 50}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <h4 className="font-orbitron text-[10px] tracking-[0.14em] text-red-400 flex items-center gap-2 uppercase">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    DISCIPLINARY RECORD
                  </h4>

                  {(!data.profile.warnings || data.profile.warnings.length === 0) ? (
                    <div className="p-8 text-center border border-dashed border-[#FFBF10]/20 rounded-xl bg-[#060B19]/50">
                      <p className="font-orbitron text-xs text-slate-400 uppercase tracking-[0.14em]">RECORD CLEAN : NO INFRACTIONS FOUND</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {data.profile.warnings.map((w, i: number) => (
                        <div key={i} className="bg-red-950/30 border border-red-500/30 p-3.5 rounded-xl">
                          <div className="flex justify-between items-start mb-2">
                            <span className="text-[10px] text-red-300 font-orbitron font-bold uppercase tracking-[0.1em]">FLAG #{(data.profile.warnings?.length || 0) - i}</span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(w.date).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs text-white/90 mb-2">{w.reason}</p>
                          <p className="text-[9px] text-slate-400 font-orbitron uppercase tracking-[0.08em]">ISSUED BY: {w.issuer}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* IMPACT TAB */}
              {activeTab === 'impact' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <Card className="bg-[#060B19]/80 border border-[#FFBF10]/25 rounded-xl py-0">
                      <CardHeader className="p-3.5 pb-1">
                        <p className="text-[9px] font-orbitron tracking-[0.14em] text-[#FFBF10] uppercase">Total Lifetime Hours</p>
                      </CardHeader>
                      <CardContent className="p-3.5 pt-0">
                        <p className="text-xl font-orbitron font-bold text-white">{formatMinutesToPseudoDecimal(data.profile.hoursApproved || 0)}/hrs</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-[#060B19]/80 border border-blue-400/25 rounded-xl py-0">
                      <CardHeader className="p-3.5 pb-1">
                        <p className="text-[9px] font-orbitron tracking-[0.14em] text-blue-300 uppercase">Entries Found</p>
                      </CardHeader>
                      <CardContent className="p-3.5 pt-0">
                        <p className="text-xl font-orbitron font-bold text-white">{data.logs?.length || 0}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <h4 className="font-orbitron text-[10px] tracking-[0.14em] text-[#FFBF10] flex items-center gap-2 uppercase">
                    <Clock className="w-3.5 h-3.5" />
                    RECENT ACTIVITY LOG
                  </h4>

                  <div className="border border-[#FFBF10]/25 rounded-xl overflow-hidden bg-[#060B19]/60">
                    <Table>
                      <TableHeader className="bg-[#0F1E4A]/75">
                        <TableRow className="border-[#FFBF10]/20 hover:bg-transparent">
                          <TableHead className="font-orbitron text-[9px] tracking-[0.12em] text-[#FFBF10] h-9">DATE</TableHead>
                          <TableHead className="font-orbitron text-[9px] tracking-[0.12em] text-[#FFBF10] h-9">AMOUNT</TableHead>
                          <TableHead className="font-orbitron text-[9px] tracking-[0.12em] text-[#FFBF10] h-9">STATUS</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.logs.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center py-8 text-slate-400 font-orbitron text-[10px] tracking-[0.14em]">NO LOGS RECORDED</TableCell>
                          </TableRow>
                        ) : (
                          data.logs.map((log) => (
                            <TableRow key={log.id} className="border-white/5 hover:bg-[#0F1E4A]/40 transition-colors">
                              <TableCell className="text-[11px] text-slate-300">
                                {new Date(log.date).toLocaleDateString()}
                              </TableCell>
                              <TableCell className="text-[11px] font-bold text-white font-orbitron">
                                {formatMinutesToPseudoDecimal(log.amount)}H
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline" className={cn(
                                  "text-[9px] font-orbitron px-2 py-0.5 rounded-md uppercase tracking-[0.08em]",
                                  log.status === 'Approved' ? 'border-emerald-400/50 text-emerald-300 bg-emerald-500/10' :
                                  log.status === 'Rejected' ? 'border-red-400/50 text-red-300 bg-red-500/10' :
                                  'border-[#FFBF10]/50 text-[#FFBF10] bg-[#FFBF10]/10'
                                )}>
                                  {log.status.toUpperCase()}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {/* MISSIONS TAB */}
              {activeTab === 'missions' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <Card className="bg-[#060B19]/80 border border-[#FFBF10]/25 rounded-xl py-0">
                      <CardHeader className="p-3.5 pb-1">
                        <p className="text-[9px] font-orbitron tracking-[0.14em] text-[#FFBF10] uppercase">Completed Missions</p>
                      </CardHeader>
                      <CardContent className="p-3.5 pt-0">
                        <p className="text-xl font-orbitron font-bold text-white">{data.profile.tasksCompleted || 0}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <h4 className="font-orbitron text-[10px] tracking-[0.14em] text-[#FFBF10] flex items-center gap-2 uppercase">
                    <CheckSquare className="w-3.5 h-3.5" />
                    MISSION HISTORY / BLACK BOX
                  </h4>

                  <div className="space-y-3">
                    {data.tasks.length === 0 ? (
                      <div className="p-8 text-center border border-dashed border-[#FFBF10]/20 rounded-xl bg-[#060B19]/50">
                        <p className="font-orbitron text-xs text-slate-400 uppercase tracking-[0.14em]">VACANT: NO MISSIONS ASSIGNED</p>
                      </div>
                    ) : (
                      data.tasks.map((task) => (
                        <div key={task.id} className="bg-[#060B19]/80 border border-white/15 p-3.5 rounded-xl flex justify-between items-center group hover:border-[#FFBF10]/50 transition-all">
                          <div className="min-w-0 flex-1">
                            <h5 className="text-xs text-white font-orbitron truncate tracking-[0.06em]">{task.title}</h5>
                            <p className="text-[10px] text-slate-400 uppercase mt-1">
                              ASSIGNED: {new Date(task.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <Badge variant="outline" className={cn(
                            "text-[9px] font-orbitron px-2 py-0.5 rounded-md flex-shrink-0 ml-4 uppercase tracking-[0.08em]",
                            task.status === 'Completed' ? 'border-emerald-400/50 text-emerald-300 bg-emerald-500/10' :
                            task.status === 'Submitted' ? 'border-blue-400/50 text-blue-300 bg-blue-500/10' :
                            task.status === 'Rejected' ? 'border-red-400/50 text-red-300 bg-red-500/10' :
                            'border-[#FFBF10]/50 text-[#FFBF10] bg-[#FFBF10]/10'
                          )}>
                            {task.status.toUpperCase()}
                          </Badge>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="h-full flex items-center justify-center font-orbitron text-xs text-red-300 bg-red-950/30 border border-red-500/30 p-6 rounded-xl tracking-[0.12em]">
              [ ACCESS DENIED OR CREW MEMBER DELETED ]
            </div>
          )}
        </div>

        <div className="p-4 bg-[#0F1E4A]/40 border-t border-[#FFBF10]/20 flex justify-end shrink-0">
          <Button onClick={onClose} variant="outline" className="rounded-lg font-orbitron font-bold text-xs tracking-[0.12em] h-9 px-5 border-[#FFBF10]/40 bg-[#060B19]/80 text-[#FFBF10] hover:bg-[#0F1E4A] hover:border-[#FFBF10] transition-all">
            DISMISS REPORT
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
