# Phase5 — real recruitment integrity verification

18/18 PASS on actual Express + Supabase GoTrue Auth + PostgREST + PostgreSQL17.11. No SDK mocks, production connections or production data. The task-owned internal Docker network, loopback proxy and private owner-only runtime state isolate all generated accounts/keys. Source was rebuilt before runtime startup; stale-compiled-controller guards passed.

Evidence: `phase-5/real-recruitment.json`. The first15-case pass and the intermediate runner result are retained separately. One intermediate harness assertion incorrectly expected the assignment count instead of one winning concurrent request; it was corrected, not treated as a product defect or skipped. The strengthened final run has18passed,0failed.

## Covered states

- Successful Member recruitment and actual password login; profile and cloned Mission fields; existing omission of group/deadline preserved.
- HR Head Coordinator and HR Vice Team Leader appointments, actual Auth login and mapped responsibility fields.
- Completed same-key retry: identical UUID, journal, Auth identity and assignments. New operation for an existing email cannot replace the account.
- Auth creation failure before commit, plus response loss after successful Auth commit: predetermined UUID reconciliation.
- Auth-created journal checkpoint failure: still banned, reserved operation, no second identity on retry.
- Profile finalization failure: banned skeleton, no assignments, no login; same-key recovery.
- Late Mission-copy failure AFTER an earlier assignment insert: the whole profile/assignment transaction rolls back, account remains banned; activation response loss is reconciled without duplicates.
- Activation failure AFTER database finalization: all data is ready but login remains blocked; retry reuses finalized data.
- Completion-marker failure AFTER successful activation: profile and every assignment are already finalized, so the account is safe to use. Only the durable completion checkpoint remains to reconcile; retry does not copy data again. This is distinguished from unsafe partial business data.
- Concurrent same-key and different-key/same-email requests converge on one identity and assignment set.
- New canonical PR-FR recruitment copies only the deliberately combined canonical/legacy templates, with canonical new assignment departments.
- Observer, IT Head and forged leadership-role requests leave no Auth/profile/journal writes.

No Auth/session policy change or new atomic RPC was necessary in this phase. Existing reservation/lease/digest/UUID/ban/finalization safeguards were preserved. Fault injection used only task-local trigger names and removed every injected trigger/function in finally blocks.

Counter lifecycle consistency remains the next phase; successful recruitment alone is not proof that the old department/squad caches update on every profile lifecycle event. Mail recovery is not an owner-required feature and was not claimed tested here.
