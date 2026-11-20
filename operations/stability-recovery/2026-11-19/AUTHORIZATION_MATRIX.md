# Approved local authorization recovery

Full resource-specific rules remain in [ROLE_PERMISSION_MATRIX](../../../docs/ROLE_PERMISSION_MATRIX.md). This table records the recovery deltas, not a new role hierarchy. Identity/profile is reloaded server-side; client claims never grant access. Existing test/ownership/state/department checks remain necessary.

| Actor | Diagnostic stats | Organizational mutations | Recruitment | Department boundary |
| --- | --- | --- | --- | --- |
| real super_admin | Existing count-only stats allowed | DENIED at middleware + controller | DENIED | Existing authorized reads/partition; no new sensitive fields |
| test super_admin | DENIED | DENIED | DENIED | Existing test partition |
| IT Head | DENIED global Admin | Ordinary Head operations only | No HR gate / leadership provisioning | IT under ordinary Head rules |
| Other Head / Vice Head | No new Admin access | Existing Head/Vice actions/review | HR actors only as separately approved | Existing department scope |
| HR Head | No global Admin | Existing HR actions; outside-HR observation remains minimized | Member/Coordinator/TL implemented with strict validation | New targets HR only |
| HR Vice | No global Admin | Existing scoped HR actions | Same Member/Coordinator/TL appointments | HR only; no global HR Head read inheritance |
| HR Coordinator | No global Admin | Existing scoped actions; no Mission Approve/Reject | Existing ordinary Member recruitment only | Current assigned department |
| HR Team Leader | No global Admin | Existing eligibility and responsibility scopes | Existing ordinary Member recruitment only | Current assigned departments |
| HR role | No global Admin | Existing eligibility, no Mission Approve/Reject | Existing ordinary Member recruitment only | Existing roster/title/email predicates |
| General President / Vice President | No new Admin access | Mission view-only; other previously approved actions unchanged | No new recruitment authority | Existing resource-specific scopes |
| Operation / Creative Director | No global Admin | No Mission Approve/Reject; existing Reopen retained | No new recruitment authority | Existing approved scope pending PR-FR compatibility phase |
| ordinary Member | No Admin access | Own supported execution/submission/withdrawal/identity only | No recruitment authority | Own resources |
| external developer/operator | Not an application role or browser identity | Separate controlled maintenance workflow | Board/Head/Vice provisioning outside portal per owner | No execution authorized by this local task |

Read-only does not alter own-login/logout/password verification. The observer's avatar mutation UI is hidden and API denied. No account UUID, role Enum, RLS, service-role key or Auth protocol changes were made.

Maintenance implementations/atomic RPCs are retained, but their prior in-portal actors no longer qualify; they are not exposed through a new bypass. Production maintenance remains separately approval-gated.

## Phase1 verification

- Full backend:510passed,0failed,0skipped,28suites.76new observer/security cases include all17write HTTP routes,16direct controller mutations in IT/HR, admin-email forgery, ordinary IT Head and diagnostic reads.
- Eight actual TSX tests with mocked React/API PASS; not browser E2E.
- Client TypeScript and server type/unused gate PASS. Client lint current result is recorded separately after final phase1 edits.
-18old tests initially failed because they encoded superseded root/IT Head write or stats permissions; their policy expectations were updated, not skipped/deleted. The Saga Team Leader mission-fidelity test now directly tests the service independently of recruiter authorization. Atomic functions and safety implementations remain intact.
- Production remains unchanged; no readiness claim for the full release while the dependency build finding and later phases remain.
