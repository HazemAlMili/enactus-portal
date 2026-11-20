# Actual test commands and evidence

All commands from repository root unless noted. `run-baseline.cjs` invokes package-local binaries from client/ or server/, overrides Supabase/API configuration to loopback placeholders and stores exit code/time/full logs. No production endpoint is supplied to tests/builds. .env contents/keys are never reported. Shell used PowerShell/Node25.3.0;tests use cached PostgreSQL17.11/GoTrue2.197.0/PostgREST16.4and installed Chromium1234with Playwright1.65.1.

| Command | Final executed result | Evidence |
|---|---|---|
|`node operations/stability-recovery/2026-11-19/run-baseline.cjs server-tests phase-8-final`|33suites/612passed/0failed/0skipped|phase-8-final/server-jest.json,server-tests.log|
|`... run-baseline.cjs client-types phase-8-final`|PASS,exit0;incremental disabled|phase-8-final/client-types.json|
|`... run-baseline.cjs server-lint phase-8-final`|PASS,type+unused checks exit0|phase-8-final/server-lint.json|
|`... run-baseline.cjs client-lint phase-8-final`|PASS,0errors/0warnings|phase-8-final/client-eslint.json|
|`... run-baseline.cjs server-build phase-8`|PASS,exit0|phase-8/server-build.json|
|`... run-baseline.cjs client-build phase-8`|PASS,exit0,Next16.4.5|phase-8/client-build.json|
|`node server/migrations/20261119-pr-fr/test-fixtures.cjs`|15passed/0failed,actual SQL|phase-3/migration-fixtures.json|
|`node server/migrations/20261120-aggregate-lifecycle/test-reconciliation.cjs`|6passed/0failed,actual SQL|phase-6/reconciliation-proposal-fixtures.json|
|`node server/migrations/test-schema-stack.cjs`|6passed/0failed,actual SQL;72column shape comparison|phase-9/schema-stack.json|
|`node .../control-isolated.cjs recruitment`|18passed/0failed,real services|phase-5/real-recruitment.json|
|`node .../control-isolated.cjs counters`|15passed/0failed,real services|phase-6/counter-after.json|
|`node .../control-isolated.cjs errors`|3passed/0failed,real services|phase-7/real-errors.json|
|`node .../control-isolated.cjs regression`|18passed/0failed,real services|phase-8/real-regression.json|
|Phase8real-alias-hours delegate through task control|0/2before,2/2after,foreign targets403|phase-8/alias-hours-before.json,alias-hours-after.json|
|`node .../browser-e2e.cjs`|8passed/0failed,actual browser/services|phase-8/browser-e2e.json|
|`node .../browser-e2e.cjs 'Mobile\|password change'`|2targeted follow-ups PASS,not added as unique journeys|phase-8/browser-targeted-Mobilepasswordchange.json|
|`node .../hr-ui.cjs`,observer-ui.cjs,department-ui.cjs,error-ui.cjs|18+8+10+8passed,0failed;mocked React/API/helper checks|phase-2/phase-1/phase-3/phase-7UIJSON|
|`npm.cmd audit --json`in each package|Client0findings;server0Critical/0High/12Moderate|phase-8/*audit*.json;DEPENDENCY_SECURITY.md|
|`git diff --check`;cached/index review|Final whitespace/index result recorded in RELEASE_READINESS|diff-check evidence;no automatic stage/commit/push|

Current totals by test type:612backend unit/integration assertions,27real SQL scenarios,56actual-service scenarios,8actual browser journeys,44focused frontend/helper checks. These are different layers with overlapping business coverage;no aggregate coverage percentage is claimed. Targeted follow-ups and prior baseline failures are not double-counted. Matrix records out-of-scope/NOT TESTED combinations explicitly.

Retained failures: initial build SecurityFatalError;intermediate policy-superseded test expectations;initial invoker cascade42501before separate approval;canonical-hour403before fix;harness selector/casing/response-shape/readiness mistakes;temporary optional lint-tool update introduced11new-rule errors and was reverted/pinned to original policy. Final product gates pass without skipped assertions or disabled lint rules. Existing ts-jest hybrid-module diagnostic warning remains informational;lint errors are zero. Browser's single403is explicitly confirmed revoked-session logout,not hidden;new password login succeeds.

The private real-service runner contains only synthetic local credentials and is not a deliverable for Git. It was generated from the reviewed historical transport/catalog and new scenario modules;the historical ignored catalog is a local prerequisite for replay. The new tracked SQL stack test independently uses only manifest files and emulated platform prerequisites,with no privileged env loading. Do not force-add private runtime files or claim that this manual harness is an installed CI service.
