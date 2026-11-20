# Phase4 — Operation Director read/action compatibility

Read scope is PR-FR/PM, with deliberate PR/FR predecessor compatibility. Logistics/IT/Marketing and other test partitions are excluded from scoped roster/Mission/hour/private-history reads. Frontend choices match that model; client-supplied department/role does not expand the actual stored actor.

Action eligibility is separate from list visibility. The ordinary stored Director cannot recruit, issue warnings, remove accounts, create Missions, approve/reject Missions/hours, delete hour logs or recalculate hours. Noncreator Mission edit/delete remain denied. Creator checks and atomic group validation remain as before; no Director leadership authority was added.

## Existing Reopen is deliberately preserved

The owner explicitly approved keeping existing Director/regular-HR `Reopen -> Pending` in GAP-29 and required a separate decision for future restriction. The current implementation allows the Director to reopen a known-ID Completed/Rejected Mission outside the read list as well. The new tests record that fact, including an IT task, and prove it does not grant Approve/Reject. It is not silently called department-scoped, newly granted, or changed based on the role title. This phase introduces no restriction to that previously approved behavior. Any change to it is a separate authorization decision, not a technical filter fix.

Submitted-personal withdrawal, ownership, test boundaries, reward reversal and atomic status handling are unchanged. Direct browser table/RPC access remains unavailable; business requests still use protect and fresh stored profiles.

## Verification

Command (server/, loopback-only placeholder Supabase config):

`node node_modules/jest/bin/jest.js src/tests/operation-director.test.ts src/tests/final-authorization.test.ts src/tests/observer-authorization.test.ts --runInBand --silent --json --outputFile=../operations/stability-recovery/2026-11-19/phase-4/director-focused.json`

139passed,0failed,0skipped across3suites;24new actual-Express-router cases with mocked Supabase persistence. Not real-provider E2E. Initial one-case fixture failure came from omitted is_highboard=false in synthetic members; SQL defaults were not being mirrored. Fixed the fixture, not application policy.

The three frontend Director filter checks in phase3 also PASS. PR-FR has explicit test data; these results are not inferred from legacy PR/FR-only cases.

No application change was needed after the canonical-scope implementation in phase3. No production operation.
