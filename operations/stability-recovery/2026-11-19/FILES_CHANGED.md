# Changed source files — owner review

All paths are repository-relative. No commit/push/staging/deployment was performed. Root operations is ignored by repository policy; these local reports/harnesses are additional artifacts, not automatically included in Git.

| File | Change |
|---|---|
| `client/app/dashboard/departments/page.tsx` | Canonical department selectors, approved observer/HR presentation; existing design preserved. |
| `client/app/dashboard/hours/page.tsx` | Canonical department selectors, approved observer/HR presentation; existing design preserved. |
| `client/app/dashboard/page.tsx` | Canonical department selectors, approved observer/HR presentation; existing design preserved. |
| `client/app/dashboard/profile/page.tsx` | Canonical department selectors, approved observer/HR presentation; existing design preserved. |
| `client/app/dashboard/tasks/page.tsx` | Canonical department selectors, approved observer/HR presentation; existing design preserved. |
| `client/app/dashboard/users/page.tsx` | Canonical department selectors, approved observer/HR presentation; existing design preserved. |
| `client/lib/apiError.ts` | Allowlisted error diagnostics without raw provider/config details. |
| `client/lib/departments.ts` | Canonical PR-FR and explicit legacy comparison/query compatibility. |
| `client/lib/hrIdentity.ts` | Presentation-only HR designation/responsibilities. |
| `client/package-lock.json` | Compatible dependency security patches and reproducible lock/policy pin. |
| `client/package.json` | Compatible dependency security patches and reproducible lock/policy pin. |
| `docs/API_REFERENCE.md` | Materially affected source navigation, security, contract or schema knowledge. |
| `docs/AUTH_AND_SECURITY.md` | Materially affected source navigation, security, contract or schema knowledge. |
| `docs/CODEBASE_MAP.md` | Materially affected source navigation, security, contract or schema knowledge. |
| `docs/DATABASE_SUPABASE.md` | Materially affected source navigation, security, contract or schema knowledge. |
| `docs/PROJECT_MEMORY.md` | Materially affected source navigation, security, contract or schema knowledge. |
| `docs/ROLE_PERMISSION_MATRIX.md` | Materially affected source navigation, security, contract or schema knowledge. |
| `operations/squad-member-roster/2026-10-24/frontend-harness.cjs` | Focused mocked-UI harness resolves actual shared presentation helpers. |
| `server/migrations/20261119-pr-fr/001-enum.sql` | Guarded PR-FR incremental migration/validation/fixtures/runbook. |
| `server/migrations/20261119-pr-fr/002-merge.sql` | Guarded PR-FR incremental migration/validation/fixtures/runbook. |
| `server/migrations/20261119-pr-fr/003-validation.sql` | Guarded PR-FR incremental migration/validation/fixtures/runbook. |
| `server/migrations/20261119-pr-fr/README.md` | Guarded PR-FR incremental migration/validation/fixtures/runbook. |
| `server/migrations/20261119-pr-fr/test-fixtures.cjs` | Guarded PR-FR incremental migration/validation/fixtures/runbook. |
| `server/migrations/20261120-aggregate-lifecycle/001-install.sql` | Approved local cache lifecycle/cascade; separately gated data proposal and fixtures. |
| `server/migrations/20261120-aggregate-lifecycle/002-reconcile-fixture.sql` | Approved local cache lifecycle/cascade; separately gated data proposal and fixtures. |
| `server/migrations/20261120-aggregate-lifecycle/003-auth-cascade.proposal.sql` | Approved local cache lifecycle/cascade; separately gated data proposal and fixtures. |
| `server/migrations/20261120-aggregate-lifecycle/004-production-reconciliation.proposal.sql` | Approved local cache lifecycle/cascade; separately gated data proposal and fixtures. |
| `server/migrations/20261120-aggregate-lifecycle/README.md` | Approved local cache lifecycle/cascade; separately gated data proposal and fixtures. |
| `server/migrations/20261120-aggregate-lifecycle/test-reconciliation.cjs` | Approved local cache lifecycle/cascade; separately gated data proposal and fixtures. |
| `server/migrations/README.md` | Pinned bootstrap/incremental manifest and full fresh-stack verification. |
| `server/migrations/manifest.json` | Pinned bootstrap/incremental manifest and full fresh-stack verification. |
| `server/migrations/test-schema-stack.cjs` | Pinned bootstrap/incremental manifest and full fresh-stack verification. |
| `server/package-lock.json` | Compatible dependency security patches and reproducible lock/policy pin. |
| `server/scripts/aggregate_sync_trigger.sql` | Fresh bootstrap only; Enum/seed source consistency. |
| `server/scripts/supabase-schema.sql` | Fresh bootstrap only; Enum/seed source consistency. |
| `server/src/controllers/adminController.ts` | Approved observer/scope/HR enforcement and sanitized unexpected errors. |
| `server/src/controllers/authController.ts` | Approved observer/scope/HR enforcement and sanitized unexpected errors. |
| `server/src/controllers/hourController.ts` | Approved observer/scope/HR enforcement and sanitized unexpected errors. |
| `server/src/controllers/taskController.ts` | Approved observer/scope/HR enforcement and sanitized unexpected errors. |
| `server/src/controllers/userController.ts` | Approved observer/scope/HR enforcement and sanitized unexpected errors. |
| `server/src/index.ts` | Controlled HTTP unexpected-error metadata. |
| `server/src/lib/departments.ts` | Canonical PR-FR and explicit legacy comparison/query compatibility. |
| `server/src/lib/errorDiagnostics.ts` | Allowlisted error diagnostics without raw provider/config details. |
| `server/src/lib/hrRecruitmentPolicy.ts` | Owner-approved HR Head/Vice target/specialty checks. |
| `server/src/lib/observerAuthorization.ts` | Stored-role observer mutation guard and identity-self-service exception. |
| `server/src/lib/organizationalScope.ts` | Consistent canonical department scope under existing eligibility. |
| `server/src/lib/recruitment.ts` | Legacy-compatible snapshots, safe diagnostics and retry identity/lease preservation. |
| `server/src/lib/validation.ts` | Canonical current choices with controlled completed-legacy retry handling. |
| `server/src/middleware/authMiddleware.ts` | Reloaded-profile observer guard; remove email bypass; preserve rate limiter. |
| `server/src/routes/adminRoutes.ts` | Observer diagnostics only; ordinary IT Head has no global admin inheritance. |
| `server/src/tests/admin-isolation.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/correctness.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/department-compatibility.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/error-diagnostics.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/final-authorization.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/hour-department-aliases.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/hr-appointments.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/mission-policy.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/observer-authorization.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/operation-director.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/post-reset.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/recruitment.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/security-readiness.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |
| `server/src/tests/task-status-atomic.test.ts` | Focused regression tests; approved policy expectations and safe failure contracts. |

Local evidence/report directory: `operations/stability-recovery/2026-11-19/`. Review individual sanitized reports/JSON separately if selecting them for Git. Never add `private/`, credentials, browser storage, local runtime logs, node_modules or entire operations trees.
