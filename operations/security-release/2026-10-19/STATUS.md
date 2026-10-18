# Final engineering execution — 2026-10-19 (Africa/Cairo)

Release candidate work preserves the existing architecture, schema, role values, API paths and successful response shapes. No reset, production application-data mutation, grant change, deployment resume or signup/Data API enabling was performed by this work. This status records the candidate before source publication; actual commit/deployment receipts are recorded separately after provider verification.

- Root AGENTS.md now includes **PERMANENT ENGINEERING POLICY — BUSINESS LOGIC PRESERVATION**, sections A–H, without replacing existing guidance.
- Existing25 repairs, Ticket3 targeted corrections and the post-reset Hour Log correction are retained. Further GAP-32 work fixes16 reproduced false-success/error-continuation cases in Mission status/reward edit/deletion and Approved Hour Log deletion.23 focused tests cover failure stops and successful calculations/contracts. Multi-request atomicity and automatic retry are not solved.
- Owner explicitly approved prior login/session/isolation/admin/ownership/bootstrap corrections, confirmed GP/VP/Coordinator view-only includes personal work, and approved title-first Coordinator scope with responsibility fallback while preserving other HR Members' historical reads. Member administrative review restriction and Head/Vice Head departmental authority were approved previously. No new Team Leader review exception or self-review ban was added. Recruitment target-role policy remains unchanged.
- Backend237 PASS,0FAIL,1live-health test skipped with an offline endpoint; frontend25 PASS; TypeScript/builds PASS for both packages. Existing lint baseline95errors/40warnings remains; no new diagnostics after removing one unnecessary dependency introduced during this work.237 = previous212 +23 bookkeeping cases +2 scope regressions.
- Actual isolated GoTrue/PostgREST/Express integration70 PASS after the final controller/scope corrections. Synthetic data only; owned Docker resources removed. Local browser verified VP view-only including own assignment, resource links, navigation, logout and protected redirect. Previous broader browser evidence is reused for unchanged flows. Owner manual acceptance and running-production smoke tests are not claimed passed.
-28API method/path combinations unchanged. Validation schema, auth middleware, time units/reward formulas and organization definitions unchanged. Additional failures now return existing error envelopes rather than false success.

## Remaining release/reopening boundaries

1. Production RLS recursion/broad grants remain. Minimal direct-access grant containment passed isolated SQL and actual integration, but the owner explicitly declined applying production DCL now. The draft is excluded from the release candidate; Data API must stay disabled until protection is approved/applied/verified. Express business data needs that API, so resuming the hosts alone will not make the portal usable.
2. GAP-31 recruiter-to-target-role ceiling, middleware email/HR exceptions and remaining write-scope findings have no approved correction; they are not marked fixed. Do not expose untrusted recruitment/administration while these boundaries are unresolved.
3. Historical credential source corrections are in this candidate, not a Git-history rewrite or production secret rotation. Reset evidence records six distinct new leadership credentials; those accounts were not modified or used for mutation tests here.
4. Multi-write partial failures/concurrency and reward-formula differences remain documented. No transaction framework or schema change was introduced.

## Controlled resume and owner acceptance — pending

Keep frontend/backend paused and public signup/Data API disabled. First resolve the approved security boundary and verify the exact candidate SHA in both intended deployments. Then separately authorize a limited test window: restore only necessary Data API access after verified protection, make backend available and verify health/auth/profile, then frontend. Preserve signup closure and avoid enabling unused direct access paths. Do not automatically create accounts or Demo identities.

Owner local/isolated checklist: recruitment with synthetic users; Head/Vice Head own/authorized/outside-department Missions; Member submit/withdraw with denied review; President/VP/Coordinator viewing with denied mutations; Mission completion/reward/group edit/delete; Hour Log submit/approve/reverse/delete; warnings; leaderboard; department/profile/navigation/empty states.

Production limited smoke: login/logout with approved leadership accounts, /auth/me role/department consistency, dashboard and empty Missions/Hours, view-only controls for presidency, IT Head administrative navigation, Vice Head scope, department/squad/leaderboard/profile rendering. Use isolated data for destructive workflows. Manual acceptance is pending; general public reopening requires owner authorization.

**NOT READY — DO NOT RESUME.** Code publication/deployment receipts do not remove the unresolved security gate or imply the application has been reopened.
