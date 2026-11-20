# Handoff intent coverage

Owner explicitly authorized implementing the described idea without the original source. Original developer files remain unavailable; none are represented as read/merged. The starting file-by-file review is [HANDOFF_COVERAGE](../../portal-handoff-investigation/2026-11-19/HANDOFF_COVERAGE.md). Status below tracks this new local implementation.

| Claimed file | Decision | Intent / required correction | Implementation status |
| --- | --- | --- | --- |
| client/app/dashboard/departments/page.tsx | ACCEPT WITH FIXES | New department/team lists, PR-FR guild, consistent Director/legacy scope | PASS locally; see evidence below |
| client/app/dashboard/tasks/page.tsx | ACCEPT WITH FIXES | Remove new UI/UX selection; preserve Mission/target/group/reward logic | PASS locally; see evidence below |
| client/app/dashboard/users/page.tsx | ACCEPT WITH FIXES | Canonical lists, coherent HR fields, sanitized diagnostics, approved scopes | PASS locally; see evidence below |
| client/app/dashboard/hours/page.tsx | ACCEPT WITH FIXES | Canonical filters and Director scope; no hour-unit changes | PASS locally; see evidence below |
| client/app/dashboard/page.tsx | ACCEPT WITH FIXES | PR-FR quote and consistent HR designation | PASS locally; see evidence below |
| client/app/dashboard/profile/page.tsx | ACCEPT WITH FIXES | PR-FR motto, Coordinator/TL responsibility presentation | PASS locally; see evidence below |
| server/src/lib/validation.ts | ACCEPT WITH FIXES | New selections + explicit legacy strategy, preserved safe schema constraints | PASS locally; see evidence below |
| server/src/lib/recruitment.ts | REWORK | Improve safe diagnostics; reject described raw-error exposure, preserve Saga/digest/UUID | PASS locally; see evidence below |
| server/src/lib/organizationalScope.ts | ACCEPT WITH FIXES | Deliberate PR-FR compatibility, not arbitrary scope union | PASS locally; see evidence below |
| server/src/controllers/userController.ts | ACCEPT WITH FIXES | Approved HR rules + canonical/legacy scope consistency | PASS locally; see evidence below |
| server/src/controllers/hourController.ts | ACCEPT WITH FIXES | Director/HR compatibility and observer guard, preserve atomic writes | PASS locally; see evidence below |
| server/src/controllers/taskController.ts | ACCEPT WITH FIXES | Director compatibility and observer guard, preserve review/atomicity | PASS locally; see evidence below |
| server/scripts/supabase-schema.sql | ACCEPT WITH FIXES | Fresh Enum includes PR-FR; base schema is not a production migration | PASS locally; see evidence below |
| server/scripts/aggregate_sync_trigger.sql | REWORK | Canonical seeds and lifecycle consistency, not rename-only counters | PASS locally; see evidence below |
| Supplied extended merge SQL | REWORK | Unique-safe merge, deduplication, explicit Enum transaction boundaries and immutable history handling | PASS locally; see evidence below |

All15rows above are accounted for as new local implementation; no original source integration is claimed. Original developer TypeScript/434-test claims remain unverified; this task's434baseline tests are against our own current source.

## Final verification links

- UI/selectors/HR: HR_WORKFLOW.md;phase-2/frontend-hr.json(18);phase-3/frontend-departments.json(10);phase-8/browser-e2e.json(8actual journeys).
- Backend/policy/Director: AUTHORIZATION_MATRIX.md;OPERATION_DIRECTOR.md;phase-8-final/server-jest.json(612pass).
- Recruitment/errors: RECRUITMENT_RESULT.md(18real cases);ERROR_RESULT.md(3real+8helper).
- Merge/counters/schema: PRFR_RESULT.md(15SQL);COUNTER_RESULT.md(15real+6SQL);SCHEMA_RESULT.md(6fresh-stack SQL).
- Build/security: REGRESSION_RESULT.md;DEPENDENCY_SECURITY.md.
