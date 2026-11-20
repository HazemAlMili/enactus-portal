# Approved local HR workflow

Owner approved BOTH HR Head and HR Vice appointments on2026-11-19. No board/Head/Vice provisioning is available in the portal; that remains a separate developer/operator workflow. No production records were changed.

| Target choice | Stored role / department | position | title | responsible_departments |
| --- | --- | --- | --- | --- |
| Ordinary HR Member | Member / HR | Member | No automatic Coordinator title | [] |
| HR Coordinator | Member / HR | Member | `HR Coordinator - <department>` | []; scope remains in the established title model |
| HR Team Leader | Member / HR | Team Leader | No conflicting Coordinator title | Nonempty unique approved department list |
| Head/Vice/Board/Director/HR role | Not available to in-portal recruiters | Not appointed by this form | — | — |

New specialty departments: IT, PM, PR-FR, Organization, Marketing, Multi-Media, Presentation. No HR/Logistics specialty assignment; historical representation and old PR/FR records remain for the deliberate compatibility phase. The PR-FR array validator addition is a prerequisite of HR specialty input, not a claim that the complete department migration is already finished.

## UI and persistence contract

- Role remains Member for portal recruiters. POSITION now offers three distinct UI choices: Member, HR Coordinator, Team Leader. The Coordinator choice is not a new database Enum.
- Position controls render only for target Member + HR and authorized HR Head/Vice. Head/Vice targets never receive Member specialty controls; such provisioning is external.
- Coordinator requires exactly one selected department before submission. TL requires a responsibility list. Switching specialty/role/department clears stale title/responsibilities. UI-only hrDesignation/hrResponsibility fields are not sent as API contract fields.
- Controller checks target role/department before Saga operations. Malformed/conflicting specialties return400; unauthorized role/scope returns403; both paths have no Auth/journal writes.
- Existing Coordinator/HR-role/TL recruiters keep ordinary-member target restrictions and current scopes. They do not gain appointment authority.
- Existing stable operation key, payload digest, banned Auth UUID, atomic profile/Mission finalization and unban-on-completion remain unchanged. No Auth UUID/email renaming or role-edit API was added.
- mapProfile already carries title/position/responsibleDepartments. `client/lib/hrIdentity.ts` interprets those fields for presentation only and never grants authorization. Squad, own Profile and Dashboard share the designation. Own Profile now shows existing Coordinator/TL responsibilities.
- Existing ambiguous Coordinator+TL records retain current backend precedence. Newly created overlapping Coordinator title + TL position is rejected, avoiding an ambiguous new record.

## Phase2 checks

- Full backend:559passed,0failed,0skipped,29suites.49new actual-router/Saga-mock cases exercise approved Head/Vice assignments, forged roles/departments/flags, malformed scopes, and denials to other recruiters.
- Frontend:18actual TSX/handler checks pass with React/API mocks;8observer checks continue passing. These are not browser E2E.
- Client TypeScript passes; final lint/type evidence is under phase-2/.
- Real database/Auth/browser verification and PR-FR cross-feature scope remain to be executed in later phases. No claim of hosted acceptance or production repair.
