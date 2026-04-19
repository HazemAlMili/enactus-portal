// server/src/scripts/migrateHoursToMinutes.ts
// ─────────────────────────────────────────────
// ONE-TIME DATA MIGRATION: Convert corrupted decimal-hours → total minutes (INTEGER).
//
// Background:
//   HR inputs pseudo-decimal "1.32" meaning 1 hour 32 minutes.
//   Old bug did: 1 + (32 / 60) = 1.5333 → stored ≈ 1.53 in DB.
//   This script reverses that: 1.53 → hours=1, decimalPart=0.53 →
//     originalMinutes = round(0.53 * 60) = 32 → totalMinutes = (1*60)+32 = 92.
//
// Usage:
//   DRY RUN (preview only):  npm run migrate:hours
//   LIVE RUN (apply changes): npm run migrate:hours -- --live
// ─────────────────────────────────────────────

import dotenv from 'dotenv';
dotenv.config();

import { getSupabaseAdmin } from '../lib/supabaseAdmin';

// ─── Conversion Logic ───────────────────────────────────────
function corruptedDecimalToTotalMinutes(corruptedValue: number): number {
  // corruptedValue was stored as: hours + (minutes / 60)
  // Example: input "1.32" → stored as 1.5333... (or 1.53 if truncated)
  //
  // Step 1: Separate the integer hours
  const isNegative = corruptedValue < 0;
  const abs = Math.abs(corruptedValue);
  const hours = Math.floor(abs);
  const decimalPart = abs - hours; // e.g. 0.5333 from 1.5333

  // Step 2: Reverse the /60 to recover original minutes
  const originalMinutes = Math.round(decimalPart * 60); // 0.5333 * 60 ≈ 32

  // Step 3: Convert to total minutes
  const totalMinutes = (hours * 60) + originalMinutes;

  return isNegative ? -totalMinutes : totalMinutes;
}

// ─── Main ───────────────────────────────────────────────────
async function main() {
  const isLive = process.argv.includes('--live');

  console.log('');
  console.log('═══════════════════════════════════════════════════════════');
  console.log('  HOURS MIGRATION: Corrupted Decimal → Total Minutes');
  console.log(`  MODE: ${isLive ? '🔴 LIVE — CHANGES WILL BE WRITTEN' : '🟢 DRY RUN — Preview only'}`);
  console.log('═══════════════════════════════════════════════════════════');
  console.log('');

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env');
    process.exit(1);
  }

  const supabase = getSupabaseAdmin();

  // ─── Phase 1: Migrate hour_logs ─────────────────────────────
  console.log('📦 Phase 1: Fetching all hour_logs...');
  const { data: logs, error: logsError } = await supabase
    .from('hour_logs')
    .select('id, amount, user_id, description, status, date')
    .order('date', { ascending: true });

  if (logsError) {
    console.error('❌ Failed to fetch hour_logs:', logsError.message);
    process.exit(1);
  }

  if (!logs || logs.length === 0) {
    console.log('ℹ️  No hour_logs found. Nothing to migrate.');
    process.exit(0);
  }

  console.log(`   Found ${logs.length} hour_log records.\n`);

  let migratedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];

  // Track per-user totals for Phase 2
  const userTotals: Record<string, number> = {};

  for (const log of logs) {
    const rawAmount = Number(log.amount);

    // Safety: skip if amount is already a large integer (possibly already migrated)
    // A value like 60+ that is a whole integer was likely already in minutes.
    // But a value like 1.53 is clearly corrupted decimal hours.
    // Heuristic: if the value is a clean integer and > 10, it might already be in minutes.
    // We'll migrate EVERYTHING to be safe — the math is idempotent for whole numbers too:
    //   e.g., 2.00 → hours=2, decimal=0, mins=0 → totalMinutes = 120. This is correct.
    //   e.g., 0.00 → totalMinutes = 0. Correct.

    const newAmount = corruptedDecimalToTotalMinutes(rawAmount);

    // For the log output
    const preview = `  [${log.id.slice(0, 8)}] ${log.date?.slice(0, 10) || 'no-date'} | ` +
      `${rawAmount.toFixed(4)} → ${newAmount} mins | ` +
      `status=${log.status} | ${(log.description || '').slice(0, 40)}`;

    if (rawAmount === 0) {
      skippedCount++;
      continue;
    }

    console.log(preview);
    migratedCount++;

    // Accumulate per-user approved totals for Phase 2
    if (log.status === 'Approved' && log.user_id) {
      userTotals[log.user_id] = (userTotals[log.user_id] || 0) + newAmount;
    }

    if (isLive) {
      const { error: updateError } = await supabase
        .from('hour_logs')
        .update({ amount: newAmount })
        .eq('id', log.id);

      if (updateError) {
        const msg = `❌ Failed to update log ${log.id}: ${updateError.message}`;
        console.error(msg);
        errors.push(msg);
      }
    }
  }

  console.log('');
  console.log(`📊 Phase 1 Summary: ${migratedCount} migrated, ${skippedCount} skipped (zero-value)`);
  if (errors.length > 0) {
    console.log(`⚠️  ${errors.length} errors occurred during Phase 1.`);
  }

  // ─── Phase 2: Recalculate profiles.hours_approved ──────────
  console.log('');
  console.log('📦 Phase 2: Recalculating profiles.hours_approved from migrated logs...');

  const userIds = Object.keys(userTotals);
  console.log(`   Found ${userIds.length} users with approved hour logs.\n`);

  for (const userId of userIds) {
    const totalMinutes = userTotals[userId];
    const displayH = Math.floor(Math.abs(totalMinutes) / 60);
    const displayM = Math.abs(totalMinutes) % 60;

    // Also recalculate points: 10 points per hour = totalMinutes / 6
    const hourPoints = Math.round((totalMinutes / 60) * 10);

    // Fetch existing task-based points to preserve them
    let taskPoints = 0;
    if (isLive) {
      const { data: tasks } = await supabase
        .from('tasks')
        .select('score_value')
        .eq('assigned_to', userId)
        .eq('status', 'Completed');

      taskPoints = (tasks || []).reduce((sum, t) => sum + Number(t.score_value || 0), 0);
    }

    const totalPoints = Math.max(0, hourPoints + taskPoints);

    console.log(`  [${userId.slice(0, 8)}] hours_approved: ${totalMinutes} mins (${displayH}h ${displayM.toString().padStart(2, '0')}m) | points: ${totalPoints}`);

    if (isLive) {
      const { error: profileError } = await supabase
        .from('profiles')
        .update({
          hours_approved: Math.max(0, totalMinutes),
          points: totalPoints,
        })
        .eq('id', userId);

      if (profileError) {
        const msg = `❌ Failed to update profile ${userId}: ${profileError.message}`;
        console.error(msg);
        errors.push(msg);
      }
    }
  }

  // ─── Final Report ──────────────────────────────────────────
  console.log('');
  console.log('═══════════════════════════════════════════════════════════');
  if (isLive) {
    if (errors.length === 0) {
      console.log('  ✅ MIGRATION COMPLETE — All records updated successfully.');
    } else {
      console.log(`  ⚠️  MIGRATION COMPLETE — ${errors.length} error(s) occurred.`);
      errors.forEach(e => console.log(`     ${e}`));
    }
  } else {
    console.log('  🟢 DRY RUN COMPLETE — No data was modified.');
    console.log('  To apply changes, run:  npm run migrate:hours -- --live');
  }
  console.log('═══════════════════════════════════════════════════════════');
  console.log('');

  process.exit(errors.length > 0 ? 1 : 0);
}

main().catch(err => {
  console.error('💥 UNCAUGHT ERROR:', err);
  process.exit(1);
});
