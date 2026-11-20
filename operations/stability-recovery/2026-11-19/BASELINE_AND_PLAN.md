# Stability recovery — baseline and ordered implementation plan

## Phase 0 baseline

Date: 2026-11-19. Working repository: `D:/E-Portal/enactus-portal`.

- Branch main, HEAD `b8fe23754d0c2557cf8229c6d285129bb4bb83d7`; tracked working tree and index initially clean. No stash. No reset/revert/commit/push.
- main and cached origin/main match. Read-only `git ls-remote --heads origin` confirms the same main SHA. Other remote branch is an older Vercel security branch, not the described PR-FR handoff; local backup branch also predates this work. Neither was merged.
- No handoff source/patch/archive was found in the project, relevant sibling folders, attachments, Downloads or Desktop. `D:/E-Portal/portal.zip` contains only two entries dated December 2025 and no handoff files. Other named archives under D:/Enactus are older exercises, not the reported source.
- Owner clarification in this task supersedes the original requirement to wait for the actual source: implement the handoff's described intent on the current project. Original developer source remains unavailable. Deliverables will distinguish new implementation from original-code integration.
- Installed stack: Next.js16.4.2/React19.2.0, Express5.2.1, Supabase SDK2.98.0, independent TypeScript packages, Node25.3.0 on Windows. No new architecture/dependency is assumed necessary.
- Auth: Supabase identity verification and fresh public profile per protected Express request; routes/controllers use service-role queries. Frontend snapshots are visibility controls only. Current public SQL/RLS evidence is reused from the same-day investigation; no application role change requires changing service-role/RLS.
- Read-only Vercel API GET verifies both production targets READY/not paused at `747f22a23126588284f2d1e7005940a29e60098a`. See deployment-readonly.json. No deployment settings changed.

| Baseline gate | Actual result | Evidence / scope |
| --- | --- | --- |
| Client TypeScript | PASS | client-types.json, incremental disabled |
| Server TypeScript | PASS | server-types.json |
| Client lint | PASS;0errors,0warnings | client-eslint.json |
| Server type/unused lint | PASS | server-lint.json; not ESLint |
| Backend Jest | PASS;27suites,434passed,0failed,0skipped | server-jest.json; production Supabase config overridden with loopback placeholders |
| HR UI reproductions | 10 reproduced,0harness failures | hr-ui-baseline.json; confirms defects, not acceptance |
| Notification hook | PASS;7checks | notification-baseline.json; mocked React/API, not browser E2E |
| Server production build | PASS | server-build.json |
| Client production build | FAIL | client-build.log; compilation/type/static generation succeeded, then Next SecurityFatalError. Advisory/fix triage pending; do not suppress or call this PASS |
| Database/browser runtime | NOT RUN at baseline | Docker engine initially unavailable; local startup requested for new isolated fixtures. No production testing substitute |

All test/build processes override Supabase/API environment values with loopback placeholders. Existing env files are untouched. No production writes, account changes or privileged operational scripts were run.

## Confirmed defects / dependencies

Use the existing [consolidated investigation](../../portal-handoff-investigation/2026-11-19/REPORT.md) and its finding IDs rather than regenerating the audit. Current source checks and baseline harnesses confirm HR conditional/display defects, October ordinary-Member recruiting restriction, root/IT Head maintenance overlap, hard-coded old departments and missing PR-FR validation. Read-only database evidence confirms PR-FR Enum addition, unique-name merge conflict and stale aggregates. Migration collisions, missing title/alias handling and duplicate responsibility arrays must be addressed explicitly.

New baseline concern: client build raises a security finding. Dependency audits are being collected. Platform PostgreSQL upgrades, provider backup/Advisors and production reconciliation remain separate operations; no platform upgrade is authorized here.

## One active implementation phase at a time

| Phase | Work and validation before advancing |
| --- | --- |
| 1 Authorization | Observation-only root across HTTP and direct controller entry; remove email bypass; standard Head IT, no global maintenance. Preserve legitimate identity/session behavior and diagnostic reads. Negative tests, frontend controls and current regression suite. Leadership provisioning stays outside portal per owner |
| 2 HR | Apply approved P-HR Head/Vice appointments, coherent target controls, Coordinator/TL labels and own responsibilities. Keep Coordinator/HR-role/TL ordinary recruiting scopes. Test tampering, assignment payloads and Saga safety |
| 3 PR-FR | New implementation of described merge/UI changes. Canonical new selections with explicit legacy reads; no email/UUID rename or immutable journal rewrite. Prepare incremental SQL, preflight, isolated fixtures and recovery plan. No production execution |
| 4 Operation Director | Explicit PR-FR/PM read and action compatibility tests; frontend/backend match, no invented mutation authority |
| 5 Recruitment | Failure injection, same-key retry, stable UUID, duplicate prevention, account gating and sanitized errors; preserve atomic SQL definitions |
| 6 Counters | Correct source-based aggregate lifecycle maintenance locally; transaction/concurrency/retry and fixture reconciliation; show expected production rows without applying |
| 7 Errors | Structured sanitized user/developer diagnostics, useful error codes; no raw password/token/config/SQL leaks |
| 8 Regression | All feasible suites, types/lint/builds, isolated API/Auth/database and browser checks where tooling permits. Resolve dependency build finding with verified compatible fixes; document unavailable checks |
| 9 Schema maintenance | Manifest of bootstrap vs incremental installed dependencies, migration order and schema mapping; separate approved platform-upgrade/recovery plan |

Do not advance a failed phase as PASS. A missing input blocks only dependent work; record actual verification and owner decisions. No irreversible real-data transformation, production migration, push or deploy is authorized.

## Scope of handoff intent

PR/FR combine into PR-FR for current department selections; Logistics and IT UI/UX are removed from new selections. Historical records are preserved deliberately rather than deleted or relabelled blindly. All14 described file changes are tracked in HANDOFF_INTEGRATION.md. This is new owner-authorized local implementation from the written specification, not a claim that unavailable developer source was merged.
