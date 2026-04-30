// server/src/scripts/fixTaskApprovalLogs.ts
// ─────────────────────────────────────────────
// ONE-TIME DATA CORRECTION: Fix task-approval hour_logs that stored
// the raw task_hours value (e.g. 8) instead of the converted total
// minutes (e.g. 480).
//
// Detection logic:
//   1. Find all hour_logs where description ends with " - Task completed"
//   2. For each, locate the parent task (via task_id or description match)
//   3. Calculate correctMinutes = parseHRInputToMinutes(task.task_hours)
//   4. If log.amount === raw task_hours (not converted), it's bugged
//   5. Fix the log and reimburse the profile
//
// Usage:
//   DRY RUN (preview only):  npx ts-node src/scripts/fixTaskApprovalLogs.ts
//   LIVE RUN (apply fixes):  npx ts-node src/scripts/fixTaskApprovalLogs.ts --live
// ─────────────────────────────────────────────

import dotenv from 'dotenv';
dotenv.config();

import { getSupabaseAdmin } from '../lib/supabaseAdmin';
import { parseHRInputToMinutes } from '../lib/timeUtils';

// ─── Main ───────────────────────────────────────────────────
async function main() {
  const isLive = process.argv.includes('--live');

  console.log('');
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  FIX TASK-APPROVAL LOGS: Raw Hours → Total Minutes');
  console.log(`  MODE: ${isLive ? '🔴 LIVE — CHANGES WILL BE WRITTEN' : '🟢 DRY RUN — Preview only'}`);
  console.log('═══════════════════════════════════════════════════════════');
  console.log('');

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
    process.exit(1);
  }

  const supabase = getSupabaseAdmin();

  // ─── Phase 1: Fetch all task-completion hour_logs ─────────
  console.log('📦 Phase 1: Fetching task-completion hour_logs...');
  const { data: logs, error: logsError } = await supabase
    .from('hour_logs')
    .select('id, amount, user_id, description, status, date, is_test')
    .like('description', '% - Task completed')
    .eq('status', 'Approved')
    .order('date', { ascending: true });

  if (logsError) {
    console.error('❌ Failed to fetch hour_logs:', logsError.message);
    process.exit(1);
  }

  if (!logs || logs.length === 0) {
    console.log('ℹ️  No task-completion logs found. Nothing to fix.');
    process.exit(0);
  }

  console.log(`   Found ${logs.length} task-completion log(s).\n`);

  // ─── Phase 2: Identify bugged logs ────────────────────────
  console.log('🔍 Phase 2: Identifying bugged logs...\n');

  interface BuggedLog {
    logId: string;
    userId: string;
    taskId: string;
    rawAmount: number;
    correctMinutes: number;
    difference: number;
    description: string;
    taskTitle: string;
    rawTaskHours: number;
  }

  const buggedLogs: BuggedLog[] = [];
  const errors: string[] = [];

  for (const log of logs) {
    const rawAmount = Number(log.amount);

    // Find the parent task via description match
    // Description format is "Task Title - Task completed"
    let task: any = null;
    const titleFromDesc = log.description?.replace(' - Task completed', '') || '';
    if (titleFromDesc) {
      const { data } = await supabase
        .from('tasks')
        .select('id, title, task_hours, assigned_to, status')
        .eq('title', titleFromDesc)
        .eq('assigned_to', log.user_id)
        .limit(1)
        .maybeSingle();
      task = data;
    }

    if (!task) {
      console.log(`  ⚠️  [${log.id.slice(0, 8)}] No matching task found — skipping | "${log.description}"`);
      continue;
    }

    const rawTaskHours = Number(task.task_hours);
    const correctMinutes = parseHRInputToMinutes(task.task_hours);

    // Detection: the log amount equals the raw task_hours value (not converted)
    // e.g., task_hours=8, log.amount=8 (should be 480)
    // Also catches pseudo-decimal like task_hours=8.30, log.amount=8.30 (should be 510)
    const isRawMatch = Math.abs(rawAmount - rawTaskHours) < 0.01;
    const isAlreadyCorrect = Math.abs(rawAmount - correctMinutes) < 0.01;

    if (isRawMatch && !isAlreadyCorrect && correctMinutes > rawAmount) {
      const difference = correctMinutes - rawAmount;
      buggedLogs.push({
        logId: log.id,
        userId: log.user_id,
        taskId: task.id,
        rawAmount,
        correctMinutes,
        difference,
        description: log.description,
        taskTitle: task.title,
        rawTaskHours,
      });

      const displayH = Math.floor(correctMinutes / 60);
      const displayM = correctMinutes % 60;
      console.log(
        `  🐛 [${log.id.slice(0, 8)}] "${task.title}" | ` +
        `task_hours=${rawTaskHours} | logged=${rawAmount} → should be ${correctMinutes} (${displayH}h ${displayM.toString().padStart(2, '0')}m) | ` +
        `owed=${difference} mins | user=${log.user_id.slice(0, 8)}`
      );
    }
  }

  if (buggedLogs.length === 0) {
    console.log('\n✅ No bugged logs found. All task-completion logs appear correct.');
    process.exit(0);
  }

  console.log(`\n📊 Found ${buggedLogs.length} bugged log(s) to fix.\n`);

  // ─── Phase 3: Apply fixes ─────────────────────────────────
  console.log(`📦 Phase 3: ${isLive ? 'Applying fixes...' : 'Preview of fixes (DRY RUN)...'}\n`);

  // Aggregate the difference owed per user
  const userReimbursement: Record<string, number> = {};
  for (const bug of buggedLogs) {
    userReimbursement[bug.userId] = (userReimbursement[bug.userId] || 0) + bug.difference;
  }

  // 3a. Fix each hour_log
  for (const bug of buggedLogs) {
    console.log(
      `  📝 Log [${bug.logId.slice(0, 8)}]: amount ${bug.rawAmount} → ${bug.correctMinutes}`
    );

    if (isLive) {
      const { error } = await supabase
        .from('hour_logs')
        .update({ amount: bug.correctMinutes })
        .eq('id', bug.logId);

      if (error) {
        const msg = `❌ Failed to update log ${bug.logId}: ${error.message}`;
        console.error(`    ${msg}`);
        errors.push(msg);
      } else {
        console.log(`    ✅ Log updated.`);
      }
    }
  }

  // 3b. Reimburse each user's profile
  console.log('');
  for (const [userId, difference] of Object.entries(userReimbursement)) {
    // Fetch current profile
    const { data: profile } = await supabase
      .from('profiles')
      .select('name, hours_approved, points')
      .eq('id', userId)
      .single();

    if (!profile) {
      console.log(`  ⚠️  User [${userId.slice(0, 8)}] — profile not found, skipping.`);
      continue;
    }

    const currentHours = Number(profile.hours_approved || 0);
    const newHours = Math.max(0, currentHours + difference);

    // Recalculate points: 10 points per hour
    const hourPointsDiff = Math.round((difference / 60) * 10);
    const currentPoints = Number(profile.points || 0);
    const newPoints = Math.max(0, currentPoints + hourPointsDiff);

    const displayOwed = `${Math.floor(difference / 60)}h ${(difference % 60).toString().padStart(2, '0')}m`;

    console.log(
      `  👤 ${profile.name} [${userId.slice(0, 8)}] | ` +
      `owed=${difference} mins (${displayOwed}) | ` +
      `hours: ${currentHours} → ${newHours} | ` +
      `points: ${currentPoints} → ${newPoints}`
    );

    if (isLive) {
      const { error } = await supabase
        .from('profiles')
        .update({
          hours_approved: newHours,
          points: newPoints,
        })
        .eq('id', userId);

      if (error) {
        const msg = `❌ Failed to update profile ${userId}: ${error.message}`;
        console.error(`    ${msg}`);
        errors.push(msg);
      } else {
        console.log(`    ✅ Profile reimbursed.`);
      }
    }
  }

  // ─── Final Report ─────────────────────────────────────────
  console.log('');
  console.log('═══════════════════════════════════════════════════════════');
  if (isLive) {
    if (errors.length === 0) {
      console.log(`  ✅ FIX COMPLETE — ${buggedLogs.length} log(s) corrected, ${Object.keys(userReimbursement).length} profile(s) reimbursed.`);
    } else {
      console.log(`  ⚠️  FIX COMPLETE — ${errors.length} error(s) occurred.`);
      errors.forEach(e => console.log(`     ${e}`));
    }
  } else {
    console.log('  🟢 DRY RUN COMPLETE — No data was modified.');
    console.log('  To apply fixes, run:');
    console.log('    npx ts-node src/scripts/fixTaskApprovalLogs.ts --live');
  }
  console.log('═══════════════════════════════════════════════════════════');
  console.log('');

  process.exit(errors.length > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('💥 UNCAUGHT ERROR:', err);
  process.exit(1);
});
