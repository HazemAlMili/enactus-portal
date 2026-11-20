# Profile lifecycle aggregate safeguards — local review package

Local implementation/testing authorized by the recovery ticket; the owner separately approved B-COUNTER-CASCADE on2026-11-20. **No production installation or data correction was performed.**

## Root cause and sources

Existing hour-log triggers synchronize profile totals and then use the surviving profile's department/team. They miss zero-hour creation, transfers, role changes and deletion's OLD scope. An actual Express -> Auth delete reproduced successful deletion with a stale squad1Member/120minutes versus surviving source0/0.

Canonical sources are unchanged:

- Profile minutes: approved signed hour logs, clamped at zero by existing functions; points use the approved fractional hours-only formula. Mission completion counts/rewards retain the existing atomic RPC logic.
- Department/squad caches: sum of `profiles.hours_approved` and count of `role=Member` in the exact stored department/team. Existing aggregate tables combine Member test partitions and are not read by application dashboards/controllers; no unapproved partition/schema redesign is introduced.
- Current Dashboard/Profile/Rank/History data paths still read authorized profiles/tasks/logs, not these private cache tables. Correct cache maintenance does not change user permissions or point/hour units.

## Files and security model

1. `001-install.sql`: two trigger functions and three task-prefixed triggers. BEFORE STATEMENT acquires existing mutex `(20261019,32)` before profile-membership/hour-log row locks. AFTER ROW refreshes OLD and NEW scopes from profiles, with no profile/task/log/Auth/journal mutation or delta counting.
2. Sync function alone is SECURITY DEFINER, owned by postgres, fixed `search_path=pg_catalog,public,pg_temp`, qualified relations and an AFTER/ROW/public.profiles guard. This supports existing GoTrue FK cascades without granting Auth administrators direct cache DML. The lock-only trigger stays SECURITY INVOKER. Both return trigger, not a new business RPC. anon/authenticated EXECUTE remains revoked; existing trusted service_role execution remains.
3. `002-reconcile-fixture.sql`: disposable-database guard, **fixture-only** full-cache reconciliation. It must never be used on production; database `postgres` is refused.
4. `003-auth-cascade.proposal.sql`: the approved local review/retest ALTER patch. Final001already includes the exact approved security model; do not apply an older invoker001after it.
5. `004-production-reconciliation.proposal.sql`: future, unapproved exact-three-row data proposal with a required operator approval marker, UUID/name/old-value/source guards, transaction/locks and idempotence. It is not included automatically in001and must not run without separate production approval.
6. `test-reconciliation.cjs`: standalone real PostgreSQL tests on a uniquely owned, network-disabled tmpfs container; no production configuration. Six cases cover approval refusal, exact scope/unrelated preservation, repeat, changed source/cache/identities and late-failure rollback.

Existing thirteen routines, their ACLs, tables/columns/RLS and application role boundaries are retained. Raw Auth/table privileges are not expanded. Warning/avatar/name-only profile updates do not acquire the membership lock. Operator transactions that combine multiple kinds of profile/aggregate writes must take the shared mutex first; standard application RPCs already do. Use normal READ COMMITTED writes and retry serialization/deadlock failures without nontransactional fallback.

## Verification and release order

- `operations/stability-recovery/2026-11-19/phase-6/counter-before.json`: exact real-service reproduction.
- `counter-invoker-failure.json`:12/14pass; two legitimate Auth deletes failed atomically with42501. Retained as evidence of the approval-dependent boundary.
- `counter-after.json`:15/15real Express/Auth/PostgREST/PostgreSQL cases pass after approval. Includes insert/transfer/role/delete, independent hours, Mission points/reward edits/reopen/group deletion, retry, rollback, concurrency and owner/ACL/original-routine preservation.
- `reconciliation-proposal-fixtures.json`:6/6actual PostgreSQL proposal cases pass, including no mutation without approval.

Before production: fresh verified/restorable backup, reviewed current affected rows, correct-project checks, writer maintenance window and separate owner approval. Install001alongside other reviewed schema dependencies before the matching application release. Existing writers may not yet take the new statement mutex, so do not install amid active writer transactions. Run read-only consistency checks; approve any data repair separately. No PostgreSQL platform upgrade is automatic.

The read-only2026-11-20T01:35:59Z preview found exactly these stale rows:

| Cache | UUID | Stored minutes/members | Current source |
| --- | --- | --- | --- |
| IT department | f2033fdd-adc4-469e-bf2c-b6d0e072abd7 |120/1|0/0|
| PR-FR department |19ea7b69-921a-4f13-9e5a-14456a213e0b|120/1|0/0|
| IT/Frontend squad |c078f0c9-fd9c-4b7e-bc53-52e39dd08029|120/1|0/0|

120minutes means2hours. The proposal changes cache fields only. If legitimate Members/current values change, stop and refresh the preview/approval. Already corrected0/0rows remain untouched. Retain backup/preimages for a separately approved recovery; never repair real user totals merely to correct these caches.
