"use client";

import { useState, useEffect } from 'react';
import api from '@/lib/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Clock, CheckSquare, User as UserIcon, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

interface MemberHistoryModalProps {
  memberId: string | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function MemberHistoryModal({ memberId, isOpen, onClose }: MemberHistoryModalProps) {
  const [activeTab, setActiveTab] = useState<'standing' | 'impact' | 'missions'>('standing');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && memberId) {
      setErrorMsg(null);
      fetchHistory();
    }
  }, [isOpen, memberId]);

  const fetchHistory = async () => {
    setLoading(true);
    try {
      const { data: history } = await api.get(`/users/${memberId}/history`);
      setData(history);
    } catch (error: any) {
      console.error('Failed to fetch member history:', error);
      setErrorMsg(error.response?.data?.message || error.message || 'Failed to connect to the server.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="bg-card border-2 border-primary pixel-corners max-w-2xl w-[95%] shadow-[0_0_30px_rgba(var(--primary-rgb),0.3)] h-[85vh] flex flex-col p-0 overflow-hidden">
        <div className="p-6 bg-primary/10 border-b-2 border-primary/20">
          <DialogTitle className="pixel-font text-white flex items-center gap-2 text-lg">
            <UserIcon className="w-5 h-5 text-primary" />
            {loading ? "SCANNING AGENT..." : data?.profile?.name?.toUpperCase() || "AGENT DATA"}
          </DialogTitle>
          {!loading && data?.profile && (
            <DialogDescription className="text-[10px] font-mono text-gray-400 mt-1 uppercase tracking-widest">
              ROLE: {data.profile.role} // DEPT: {data.profile.department} // STANDING: {data.profile.warnings?.length >= 3 ? 'CRITICAL' : 'ACTIVE'}
            </DialogDescription>
          )}
        </div>

        {/* Custom Tab Switcher */}
        <div className="flex bg-black/40 border-b border-primary/20 shrink-0">
          {[
            { id: 'standing', label: 'STANDING', icon: ShieldAlert },
            { id: 'impact', label: 'IMPACT', icon: Clock },
            { id: 'missions', label: 'MISSIONS', icon: CheckSquare }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={cn(
                "flex-1 flex items-center justify-center gap-2 py-3 px-2 border-r last:border-r-0 border-primary/20 transition-all text-[10px] pixel-font",
                activeTab === tab.id 
                  ? "bg-primary/20 text-white" 
                  : "text-gray-500 hover:bg-primary/5 hover:text-gray-300"
              )}
            >
              <tab.icon className={cn("w-3 h-3", activeTab === tab.id ? "text-primary" : "text-gray-600")} />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-hide">
          {loading ? (
            <div className="h-full flex flex-col items-center justify-center space-y-4">
              <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
              <p className="pixel-font text-xs text-primary/50 animate-pulse">DECRYPTING HISTORY...</p>
            </div>
          ) : errorMsg ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="text-red-500 text-4xl mb-2">⚠️</div>
              <p className="pixel-font text-xs text-red-500 uppercase tracking-widest">{errorMsg}</p>
              <p className="font-mono text-[10px] text-gray-500 max-w-xs">
                Check if the backend server is running and the network connection is stable.
              </p>
              <Button onClick={fetchHistory} variant="outline" className="pixel-corners pixel-font text-[10px] border-red-500/50 text-red-400">
                TRY AGAIN
              </Button>
            </div>
          ) : data ? (
            <>
              {/* STANDING TAB */}
              {activeTab === 'standing' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 mb-6">
                    <Card className="bg-primary/5 border border-primary/20 pixel-corners">
                      <CardHeader className="p-3 pb-1">
                        <p className="text-[8px] pixel-font text-primary/60 uppercase">Warning Count</p>
                      </CardHeader>
                      <CardContent className="p-3 pt-0">
                        <p className="text-2xl pixel-font text-white">{data.profile.warnings?.length || 0}</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-primary/5 border border-primary/20 pixel-corners">
                      <CardHeader className="p-3 pb-1">
                        <p className="text-[8px] pixel-font text-primary/60 uppercase">Points Lost</p>
                      </CardHeader>
                      <CardContent className="p-3 pt-0">
                        <p className="text-2xl pixel-font text-white">{data.profile.warnings?.length * 50 || 0}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <h4 className="pixel-font text-[10px] text-red-500 flex items-center gap-2">
                    <AlertTriangle className="w-3 h-3" />
                    DISCIPLINARY RECORD
                  </h4>

                  {(!data.profile.warnings || data.profile.warnings.length === 0) ? (
                    <div className="p-8 text-center border-2 border-dashed border-primary/10 pixel-corners">
                      <p className="font-mono text-xs text-gray-500 uppercase tracking-widest">RECORD CLEAN : NO INFRACTIONS FOUND</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {data.profile.warnings.map((w: any, i: number) => (
                        <div key={i} className="bg-red-500/5 border border-red-500/20 p-3 pixel-corners">
                          <div className="flex justify-between items-start mb-2">
                            <span className="text-[10px] text-red-400 font-bold uppercase tracking-tighter">FLAG #{data.profile.warnings.length - i}</span>
                            <span className="text-[9px] text-gray-500 font-mono">
                              {new Date(w.date).toLocaleDateString()}
                            </span>
                          </div>
                          <p className="text-xs text-white/80 font-mono mb-2">{w.reason}</p>
                          <p className="text-[8px] text-gray-500 font-mono uppercase">ISSUED BY: {w.issuer}</p>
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
                    <Card className="bg-accent/5 border border-accent/20 pixel-corners">
                      <CardHeader className="p-3 pb-1">
                        <p className="text-[8px] pixel-font text-accent/60 uppercase">Total Lifetime Hours</p>
                      </CardHeader>
                      <CardContent className="p-3 pt-0">
                        <p className="text-2xl pixel-font text-white">{data.profile.hoursApproved || 0}/hrs</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-accent/5 border border-accent/20 pixel-corners">
                      <CardHeader className="p-3 pb-1">
                        <p className="text-[8px] pixel-font text-accent/60 uppercase">Entries Found</p>
                      </CardHeader>
                      <CardContent className="p-3 pt-0">
                        <p className="text-2xl pixel-font text-white">{data.logs?.length || 0}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <h4 className="pixel-font text-[10px] text-accent flex items-center gap-2">
                    <Clock className="w-3 h-3" />
                    RECENT ACTIVITY LOG
                  </h4>

                  <div className="border border-accent/20 pixel-corners overflow-hidden">
                    <Table>
                      <TableHeader className="bg-accent/10">
                        <TableRow className="border-accent/20 hover:bg-transparent">
                          <TableHead className="pixel-font text-[8px] text-accent h-8">DATE</TableHead>
                          <TableHead className="pixel-font text-[8px] text-accent h-8">AMOUNT</TableHead>
                          <TableHead className="pixel-font text-[8px] text-accent h-8">STATUS</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.logs.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center py-8 opacity-30 font-mono text-[10px]">NO LOGS RECORDED</TableCell>
                          </TableRow>
                        ) : (
                          data.logs.map((log: any) => (
                            <TableRow key={log.id} className="border-accent/10 hover:bg-accent/5">
                              <TableCell className="text-[10px] font-mono text-gray-400">
                                {new Date(log.date).toLocaleDateString()}
                              </TableCell>
                              <TableCell className="text-[10px] font-bold text-white pixel-font">
                                {log.amount}H
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline" className={cn(
                                  "text-[8px] pixel-font px-1 py-0 rounded-none h-4",
                                  log.status === 'Approved' ? 'border-green-500 text-green-500' : 
                                  log.status === 'Rejected' ? 'border-red-500 text-red-500' : 
                                  'border-yellow-500 text-yellow-500'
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
                    <Card className="bg-secondary/5 border border-secondary/20 pixel-corners">
                      <CardHeader className="p-3 pb-1">
                        <p className="text-[8px] pixel-font text-secondary/60 uppercase">Completed Missions</p>
                      </CardHeader>
                      <CardContent className="p-3 pt-0">
                        <p className="text-2xl pixel-font text-white">{data.profile.tasksCompleted || 0}</p>
                      </CardContent>
                    </Card>
                    <Card className="bg-secondary/5 border border-secondary/20 pixel-corners">
                      <CardHeader className="p-3 pb-1">
                        <p className="text-[8px] pixel-font text-secondary/60 uppercase">Total XP Points</p>
                      </CardHeader>
                      <CardContent className="p-3 pt-0">
                        <p className="text-2xl pixel-font text-white">{data.profile.points || 0}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <h4 className="pixel-font text-[10px] text-secondary flex items-center gap-2">
                    <CheckSquare className="w-3 h-3" />
                    MISSION HISTORY / BLACK BOX
                  </h4>

                  <div className="space-y-3">
                    {data.tasks.length === 0 ? (
                      <div className="p-8 text-center border-2 border-dashed border-secondary/10 pixel-corners">
                        <p className="font-mono text-xs text-gray-500 uppercase tracking-widest">VACANT: NO MISSIONS ASSIGNED</p>
                      </div>
                    ) : (
                      data.tasks.map((task: any) => (
                        <div key={task.id} className="bg-secondary/5 border border-secondary/20 p-3 pixel-corners flex justify-between items-center group hover:border-secondary transition-colors">
                          <div className="min-w-0 flex-1">
                            <h5 className="text-[11px] text-white pixel-font truncate">{task.title}</h5>
                            <p className="text-[8px] text-gray-500 font-mono uppercase mt-0.5">
                              ASSIGNED: {new Date(task.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <Badge variant="outline" className={cn(
                            "text-[8px] pixel-font px-1.5 py-0.5 rounded-none flex-shrink-0 ml-4",
                            task.status === 'Completed' ? 'border-green-500 text-green-500 bg-green-500/10' : 
                            task.status === 'Submitted' ? 'border-blue-500 text-blue-500 bg-blue-500/10' : 
                            task.status === 'Rejected' ? 'border-red-500 text-red-500 bg-red-500/10' : 
                            'border-yellow-500 text-yellow-500 bg-yellow-500/10'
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
            <div className="h-full flex items-center justify-center opacity-30 font-mono text-xs text-red-500">
              [ ACCESS DENIED OR AGENT DELETED ]
            </div>
          )}
        </div>

        <div className="p-4 bg-primary/5 border-t border-primary/20 flex justify-end shrink-0">
          <Button onClick={onClose} variant="outline" className="pixel-corners pixel-font text-[10px] h-8 border-primary/50 text-primary">
            DISMISS REPORT
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
