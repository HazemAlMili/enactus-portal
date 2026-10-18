// server/src/controllers/adminController.ts
// Rewrote to use Supabase instead of Mongoose/MongoDB.

import { Request, Response } from 'express';
import getSupabaseAdmin from '../lib/supabaseAdmin';
import { parseHRInputToMinutes } from '../lib/timeUtils';
import * as fs from 'fs';
import * as path from 'path';

/**
 * GET /api/admin/stats
 */
export const getSystemStats = async (req: Request, res: Response) => {
  try {
    const currentUser = (req as any).user;
    const isAdmin = (currentUser?.role === 'Head' && currentUser?.department === 'IT') || currentUser?.role === 'super_admin';
    if (!isAdmin || currentUser?.is_test === true) return res.status(403).json({ message: 'Access denied. Admin only.' });

    const supabase = getSupabaseAdmin();

    // Count records
    const counts = await Promise.all([
      supabase.from('profiles').select('*', { count: 'exact', head: true }).neq('is_test', true),
      supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('is_test', true),
      supabase.from('tasks').select('*', { count: 'exact', head: true }).neq('is_test', true),
      supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('status', 'Pending').neq('is_test', true),
      supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('status', 'Completed').neq('is_test', true),
      supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('is_test', true),
      supabase.from('hour_logs').select('*', { count: 'exact', head: true }).neq('is_test', true),
      supabase.from('hour_logs').select('*', { count: 'exact', head: true }).eq('status', 'Pending').neq('is_test', true),
      supabase.from('hour_logs').select('*', { count: 'exact', head: true }).eq('is_test', true),
    ]);
    const countError = counts.find(result => result.error)?.error;
    if (countError) throw countError;
    const [
      { count: totalProfiles }, { count: testProfiles },
      { count: totalTasks }, { count: pendingTasks }, { count: completedTasks }, { count: testTasks },
      { count: totalLogs }, { count: pendingLogs }, { count: testLogs },
    ] = counts;

    const dataStats = {
      users: { total: totalProfiles || 0, test: testProfiles || 0 },
      tasks: { total: totalTasks || 0, pending: pendingTasks || 0, completed: completedTasks || 0, test: testTasks || 0 },
      hourLogs: { total: totalLogs || 0, pending: pendingLogs || 0, test: testLogs || 0 },
    };

    // Backup status
    const backupDir = path.join(__dirname, '../../backups');
    let backupStats = { exists: false, lastBackup: null as any, totalBackups: 0, totalBackupSizeMB: '0' };

    if (fs.existsSync(backupDir)) {
      const files = fs.readdirSync(backupDir)
        .filter(f => f.startsWith('backup-'))
        .map(f => {
          const filePath = path.join(backupDir, f);
          const stat = fs.statSync(filePath);
          return { name: f, size: stat.size, sizeMB: (stat.size / 1024 / 1024).toFixed(2), date: stat.mtime };
        })
        .sort((a, b) => b.date.getTime() - a.date.getTime());

      if (files.length > 0) {
        const latest = files[0];
        const ageMs = Date.now() - latest.date.getTime();
        const ageDays = Math.floor(ageMs / 86400000);
        const ageHours = Math.floor((ageMs % 86400000) / 3600000);
        backupStats = {
          exists: true,
          lastBackup: { date: latest.date.toISOString(), fileName: latest.name, sizeMB: latest.sizeMB, age: ageDays > 0 ? `${ageDays}d ${ageHours}h ago` : `${ageHours}h ago` },
          totalBackups: files.length,
          totalBackupSizeMB: files.reduce((s, f) => s + parseFloat(f.sizeMB), 0).toFixed(2),
        };
      }
    }

    // Health checks
    const testDataCount = (testProfiles || 0) + (testTasks || 0) + (testLogs || 0);
    const healthChecks = {
      database: { status: 'healthy', message: 'Connected to Supabase PostgreSQL' },
      backup: {
        status: backupStats.exists ? 'healthy' : 'warning',
        message: backupStats.exists ? `Last backup: ${backupStats.lastBackup?.age}` : 'No recent backup found',
      },
      testData: {
        status: testDataCount === 0 ? 'healthy' : 'warning',
        message: testDataCount === 0 ? 'No test data in production' : `Test data found: ${testDataCount} records`,
      },
    };

    const healthScores = Object.values(healthChecks).map(c => c.status === 'healthy' ? 100 : c.status === 'warning' ? 50 : 0);
    const overallHealth = Math.floor(healthScores.reduce((a: number, b: number) => a + b, 0) / healthScores.length);

    res.json({
      timestamp: new Date().toISOString(),
      database: { provider: 'Supabase PostgreSQL', status: 'connected' },
      data: dataStats,
      backup: backupStats,
      health: {
        checks: healthChecks,
        overall: overallHealth,
        status: overallHealth >= 75 ? 'healthy' : overallHealth >= 50 ? 'warning' : 'critical',
      },
    });
  } catch (error) {
    console.error('❌ Admin stats error:', error);
    res.status(500).json({ message: 'Failed to fetch system statistics', error: String(error) });
  }
};

/**
 * POST /api/admin/cleanup-test-data
 */
export const cleanupTestData = async (req: Request, res: Response) => {
  try {
    const currentUser = (req as any).user;
    const isAdmin = (currentUser?.role === 'Head' && currentUser?.department === 'IT') || currentUser?.role === 'super_admin';
    if (!isAdmin || currentUser?.is_test === true) return res.status(403).json({ message: 'Access denied. Admin only.' });

    const supabase = getSupabaseAdmin();

    // Count before
    const counts = await Promise.all([
      supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('is_test', true),
      supabase.from('tasks').select('*', { count: 'exact', head: true }).eq('is_test', true),
      supabase.from('hour_logs').select('*', { count: 'exact', head: true }).eq('is_test', true),
    ]);
    const countError = counts.find(result => result.error)?.error;
    if (countError) throw countError;
    const [{ count: testUsers }, { count: testTasks }, { count: testLogs }] = counts;

    // Get test user IDs for auth deletion
    const { data: testProfiles, error: profilesError } = await supabase.from('profiles').select('id').eq('is_test', true);
    if (profilesError) throw profilesError;

    // Delete test users from Auth (cascades to profiles via FK)
    if (testProfiles && testProfiles.length > 0) {
      const authDeletes = await Promise.all(testProfiles.map((p: any) => supabase.auth.admin.deleteUser(p.id)));
      const authError = authDeletes.find(result => result.error)?.error;
      if (authError) throw authError;
    }

    // other test data already cascaded or can be cleaned directly
    const dataDeletes = await Promise.all([
      supabase.from('tasks').delete().eq('is_test', true),
      supabase.from('hour_logs').delete().eq('is_test', true),
    ]);
    const dataError = dataDeletes.find(result => result.error)?.error;
    if (dataError) throw dataError;

    const totalDeleted = (testUsers || 0) + (testTasks || 0) + (testLogs || 0);
    console.log(`🗑️ Admin cleanup: Deleted ${totalDeleted} test records`);

    res.json({
      success: true,
      message: `Successfully deleted ${totalDeleted} test data records`,
      before: { users: testUsers, tasks: testTasks, hourLogs: testLogs },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('❌ Admin cleanup error:', error);
    res.status(500).json({ message: 'Failed to cleanup test data', error: String(error) });
  }
};

/**
 * POST /api/admin/trigger-backup
 */
export const triggerBackup = async (req: Request, res: Response) => {
  try {
    const currentUser = (req as any).user;
    const isAdmin = (currentUser?.role === 'Head' && currentUser?.department === 'IT') || currentUser?.role === 'super_admin';
    if (!isAdmin || currentUser?.is_test === true) return res.status(403).json({ message: 'Access denied. Admin only.' });

    res.json({
      success: true,
      message: 'Backup via Supabase: Use the Supabase Dashboard → Storage or pg_dump with the direct connection string for backups.',
      timestamp: new Date().toISOString(),
      tip: 'Connection string is in server/.env as SUPABASE_DIRECT_URL',
    });
  } catch (error) {
    console.error('❌ Admin backup error:', error);
    res.status(500).json({ message: 'Failed to trigger backup', error: String(error) });
  }
};

/**
 * POST /api/admin/fix-task-approval-logs
 * 
 * One-time data correction: Finds task-approval hour_logs that stored the
 * raw task_hours value (e.g. 8) instead of the converted total minutes
 * (e.g. 480), fixes the logs, and reimburses the missing minutes to profiles.
 * 
 * Query params:
 *   ?dryRun=false  — Apply fixes (default: true = preview only)
 */
export const fixTaskApprovalLogs = async (req: Request, res: Response) => {
  try {
    const currentUser = (req as any).user;
    const isAdmin = (currentUser?.role === 'Head' && currentUser?.department === 'IT') || currentUser?.role === 'super_admin';
    if (!isAdmin || currentUser?.is_test === true) return res.status(403).json({ message: 'Access denied. Admin only.' });

    const isLive = req.query.dryRun === 'false';
    const supabase = getSupabaseAdmin();

    console.log('');
    console.log('═══════════════════════════════════════════════════════════');
    console.log('  FIX TASK-APPROVAL LOGS (API)');
    console.log(`  MODE: ${isLive ? '🔴 LIVE' : '🟢 DRY RUN'}`);
    console.log('═══════════════════════════════════════════════════════════');

    // 1. Fetch all task-completion hour_logs
    const { data: logs, error: logsError } = await supabase
      .from('hour_logs')
      .select('id, amount, user_id, description, status, date, is_test')
      .like('description', '% - Task completed')
      .eq('status', 'Approved')
      .order('date', { ascending: true });

    if (logsError) throw logsError;
    if (!logs || logs.length === 0) {
      return res.json({ success: true, message: 'No task-completion logs found.', buggedCount: 0 });
    }

    // 2. Identify bugged logs
    interface BugPreview {
      logId: string;
      userId: string;
      userName: string;
      taskTitle: string;
      rawTaskHours: number;
      loggedAmount: number;
      correctMinutes: number;
      difference: number;
    }

    const buggedLogs: BugPreview[] = [];
    const errors: string[] = [];

    for (const log of logs) {
      const rawAmount = Number(log.amount);
      let task: any = null;

      // Find parent task via description match
      const titleFromDesc = log.description?.replace(' - Task completed', '') || '';
      if (titleFromDesc) {
        const { data } = await supabase.from('tasks')
          .select('id, title, task_hours, assigned_to')
          .eq('title', titleFromDesc)
          .eq('assigned_to', log.user_id)
          .limit(1).maybeSingle();
        task = data;
      }

      if (!task) continue;

      const rawTaskHours = Number(task.task_hours);
      const correctMinutes = parseHRInputToMinutes(task.task_hours);

      const isRawMatch = Math.abs(rawAmount - rawTaskHours) < 0.01;
      const isAlreadyCorrect = Math.abs(rawAmount - correctMinutes) < 0.01;

      if (isRawMatch && !isAlreadyCorrect && correctMinutes > rawAmount) {
        // Fetch user name for the preview
        const { data: profile } = await supabase.from('profiles')
          .select('name').eq('id', log.user_id).single();

        buggedLogs.push({
          logId: log.id,
          userId: log.user_id,
          userName: profile?.name || 'Unknown',
          taskTitle: task.title,
          rawTaskHours,
          loggedAmount: rawAmount,
          correctMinutes,
          difference: correctMinutes - rawAmount,
        });

        console.log(
          `  🐛 "${task.title}" | ${profile?.name} | logged=${rawAmount} → should be ${correctMinutes} | owed=${correctMinutes - rawAmount} mins`
        );
      }
    }

    if (buggedLogs.length === 0) {
      return res.json({ success: true, message: 'All task-completion logs appear correct. No fixes needed.', buggedCount: 0 });
    }

    // 3. Apply fixes (or just preview)
    const userReimbursement: Record<string, { name: string; difference: number }> = {};
    for (const bug of buggedLogs) {
      if (!userReimbursement[bug.userId]) {
        userReimbursement[bug.userId] = { name: bug.userName, difference: 0 };
      }
      userReimbursement[bug.userId].difference += bug.difference;
    }

    const profileFixes: any[] = [];

    if (isLive) {
      // Fix each hour_log
      for (const bug of buggedLogs) {
        const { error } = await supabase.from('hour_logs')
          .update({ amount: bug.correctMinutes })
          .eq('id', bug.logId);
        if (error) errors.push(`Log ${bug.logId}: ${error.message}`);
      }

      // Reimburse each profile
      for (const [userId, info] of Object.entries(userReimbursement)) {
        const { data: profile } = await supabase.from('profiles')
          .select('hours_approved, points')
          .eq('id', userId).single();

        if (!profile) continue;

        const currentHours = Number(profile.hours_approved || 0);
        const newHours = Math.max(0, currentHours + info.difference);
        const hourPointsDiff = Math.round((info.difference / 60) * 10);
        const newPoints = Math.max(0, Number(profile.points || 0) + hourPointsDiff);

        const { error } = await supabase.from('profiles')
          .update({ hours_approved: newHours, points: newPoints })
          .eq('id', userId);

        if (error) {
          errors.push(`Profile ${userId}: ${error.message}`);
        }

        profileFixes.push({
          userId,
          name: info.name,
          reimbursed: info.difference,
          hoursBefore: currentHours,
          hoursAfter: newHours,
        });
      }
    }

    console.log(`\n  ${isLive ? '✅' : '🟢'} ${buggedLogs.length} bugged log(s), ${Object.keys(userReimbursement).length} user(s) affected.\n`);

    res.json({
      success: true,
      mode: isLive ? 'LIVE' : 'DRY_RUN',
      buggedCount: buggedLogs.length,
      affectedUsers: Object.keys(userReimbursement).length,
      preview: buggedLogs,
      ...(isLive ? {
        profileFixes,
        errors: errors.length > 0 ? errors : undefined,
      } : {
        instructions: 'To apply these fixes, call this endpoint with ?dryRun=false',
      }),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('❌ Fix task-approval logs error:', error);
    res.status(500).json({ message: 'Failed to fix task-approval logs', error: String(error) });
  }
};
