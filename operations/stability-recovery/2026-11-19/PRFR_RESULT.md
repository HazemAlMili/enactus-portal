# Phase3 — PR-FR implementation and migration evidence

New local implementation from the owner-authorized handoff description; original developer source was not available or merged. No production write/deployment.

## Application behavior

- Shared per-package department helpers supply canonical PR-FR choices and explicit PR/FR read compatibility. Current selections omit retired PR/FR/Logistics and IT UI/UX; historical database values/records remain representable.
- Users/Hours/Guilds filters, Mission team choices, recruitment/responsibility choices, colors and dashboard/profile quotes are updated. Legacy Squad department labels/filtering and HR title/array/email references resolve to the combined department.
- Fresh protected profiles still determine scope. New Head/Coordinator/TL queries recognize only the approved combined PR-FR aliases, not unrelated departments; Operation Director uses PR-FR/PM with PR/FR compatibility. Unknown HR email prefixes fail to match rather than yielding global access. Existing General prefix behavior is not broadened.
- New recruits use current choices. A legacy request can only replay its own completed matching operation, retaining its original body/digest/UUID and immutable journal. Tampering does not activate/create another account. Unfinished old operations block migration and need the pinned pre-cutover recovery workflow.
- Newly reserved recruitment copies templates from the combined scope and writes canonical template departments. Existing stored templates/digests are never rewritten. Existing team/position filtering, title-description deduplication and omitted group/deadline copying remain unchanged.
- No role hierarchy, Auth UUID/email change, RLS/grant change, new Enum position or automatic account update was added.

## SQL package

[Tracked migration package](../../../server/migrations/20261119-pr-fr/README.md) separates committed Enum preparation, transactional data migration and read-only validation. Canonical row IDs and all legacy metadata IDs survive. Arrays deduplicate in first-occurrence order. Profile nonmigration fields, task nonmigration fields and every journal field are invariant-checked. No naïve unique-name rename or cache summation.

The migration stops on pending legacy recruitment or ambiguous Head scopes. A failure rolls back the entire data phase; the separately committed Enum prerequisite remains. Recovery requires verified backup/preimages, not a blind reverse rename. Full owner approval is required for any future production execution.

## Evidence

- Backend full suite:581passed,0failed,0skipped,30suites (`phase-3-final/server-jest.json`).22focused department-compatibility cases cover aliases, target scope, canonical recruitment/Missions and completed replay/tampering.
- Frontend:10department render/filter cases pass (`phase-3/frontend-departments.json`);18HR and8observer checks continue passing. Actual TSX with React/API mocks, not browser E2E.
- PostgreSQL17.11 SQL fixtures:15passed,0failed (`phase-3/migration-fixtures.json`). Network-disabled tmpfs container, controlled Auth-table fixture, no production configuration/provider calls. Constraints/functions/policies/grants remain unchanged; anon/authenticated SELECT denied.
- Server type/unused gate PASS. Final client type/lint gates are recorded in `phase-3-final/`. `git diff --check` clean at the recorded review.
- Platform production engine upgrade, fresh production backup and real Supabase Auth/browser workflows are separate unexecuted stages here; no production-fix claim.

Next: Phase4 tests read versus mutation authorization for Operation Director; then real recruitment failure/retry verification, lifecycle counters, errors and system-wide checks.
