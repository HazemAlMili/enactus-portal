# B-COUNTER-CASCADE — local approval required

## Proven boundary

The original lifecycle defect was reproduced through actual Express -> GoTrue deletion -> PostgreSQL FK cascade: successful deletion left the old squad at1Member/120minutes versus source0/0. Evidence:phase-6/counter-before.json.

The new counter triggers currently use SECURITY INVOKER.12of14real regression cases pass: creation, hour updates, transfers, role conversion, repeat reconciliation, Mission/point/completion behavior, rollback and concurrency. Two Auth-deletion cases fail atomically. Sanitized local GoTrue evidence identifies PostgreSQL42501 `permission denied for table departments`: a legitimate Auth cascade runs without the direct aggregate-table privileges needed by that invoker function. No production change occurred.

## Minimum proposed correction

Change ONLY `public.enactus_sync_profile_membership()` to SECURITY DEFINER owned by postgres, with fixed `search_path=pg_catalog,public,pg_temp` and fully qualified table references. Leave the separate lock-only trigger SECURITY INVOKER. The sync function refreshes only old/new department/team scopes from stored profiles, returns trigger/NULL, and cannot act as a caller-parameter business RPC.

Exact SQL is [003-auth-cascade.proposal.sql](../../../server/migrations/20261120-aggregate-lifecycle/003-auth-cascade.proposal.sql). After local approval,001-install.sql will incorporate the same final definition/owner, so repeat installation cannot revert the approved security model.003is a review/retest patch, not an automatic production migration.

## Security effects

- Required elevation is internal aggregate maintenance on existing authorized profile/Auth lifecycle events. No new Auth deletion ability, business role, application endpoint, account ownership or department mutation permission.
- anon/authenticated receive no EXECUTE, table DML, RLS or schema grants. service_role keeps its existing trusted-server role. No privileged browser key, default-grant relaxation, or new global admin capability.
- Do NOT grant supabase_auth_admin direct aggregate-table DML as a workaround. Do NOT move counter repair into a nontransactional HTTP compensation after account deletion.
- The privileged trigger writes aggregate caches only; it does not modify profiles/hours/tasks/journals/Auth users or change totals/point formulas. Only the stored old/new scopes determine the refresh.
- Existing fixed table permissions/RLS and thirteen prior routines remain unchanged; production installation/data repair/deployment still require separate approval.

## Verification after approval

Run actual Auth cascade deletion and all14counter cases again; assert source-consistent old/new scopes, login/profile identity, unchanged points/completions, failure rollback and concurrency. Verify function owner/search_path/return type, effective client EXECUTE/table denials, no new direct RPC access and unchanged original routine hashes. Preserve the failed run evidence. Prepare a fresh read-only production before/after proposal; execute no production SQL.

Status:APPROVED BY OWNER2026-11-20,LOCAL ONLY. The final001definition incorporates this exact security model. Production installation/data correction remain unapproved and unexecuted.
