# Recalc control correction — 20 November 2026

Selecting a player exposed RECALC TOTAL to HR Coordinators and HR Team Leaders even though the existing backend correctly denies their recalculation requests. The Hours page now checks the existing recalculation role rule separately from hour-grant eligibility. The control also has `type="button"`, so clicking it cannot submit the surrounding grant form.

Only `client/app/dashboard/hours/page.tsx` and the matching UI description in `docs/ROLE_PERMISSION_MATRIX.md` change application/documentation behavior. Backend authorization, target scope, forms available to GP/VP outside HR, ordinary hour-grant controls, API payloads, SQL, schema and production accounts are unchanged. This implements the owner's explicit request to fix Recalc before committing and pushing the existing recovery branch.

## Verification

|Check|Result|Evidence|
|---|---|---|
|Before-fix focused TSX assertions|16 PASS /6 FAIL|frontend-before.json|
|After-fix focused TSX assertions|22 PASS /0 FAIL|frontend-after.json|
|Real browser + Express + GoTrue + PostgREST + PostgreSQL|5 PASS /0 FAIL|browser-after.json|
|Frontend TypeScript|PASS|client-types.json|
|Frontend lint|PASS|client-lint.json|
|Frontend production build|PASS|client-build.json|

The TSX cases cover allowed roles, HR Coordinator/TL/Member and other denied roles, unchanged GP/VP form visibility, required player selection, retained grant controls, non-submit button semantics and existing success/error handling. React and API dependencies are mocked only in this suite; it is not E2E.

Actual Chromium checks use a newly created synthetic-only local fixture, not mocked HTTP:

- Mobile Coordinator and desktop HR Team Leader cannot see Recalc after selecting a player. Grant Rewards remains enabled. Forged direct recalculation requests return403 and leave stored profile totals/log counts unchanged.
- HR, HR Head and HR Vice keep Recalc and receive HTTP200 for authorized targets. Approved110-minute source logs make the test meaningful. Stored hours, fractional points, completion count and log count remain unchanged after recalculation.
- Even with a valid amount and description filled in the grant form, clicking Recalc issues no `POST /hours`. Clearing the selected player hides the control again.
- There are zero uncaught page exceptions, unexpected browser HTTP failures or blocked external requests in this focused browser run.

The old local fixture no longer had its Docker services when this follow-up started. Its loopback servers were stopped through its own stop sentinel. The new task-owned `enactus-recalc-20261120` fixture uses cached images, an internal Docker network and loopback-only services. No production connection or mutation was used. Private runtime data and credentials are excluded from Git.

## Regression context and remaining item

The immediately preceding broad local run on `df282d2` recorded803 PASS /1 FAIL, with the sole failing scenario being the Recalc control mismatch. Those historical results remain unchanged. This follow-up resolves that finding with22 focused TSX checks and5 actual-service/browser scenarios; it does not claim that the entire broad suite was rerun after this small UI change. See BASELINE_QA_SUMMARY.json and the already committed recovery regression reports.

The separate P3 Radix DialogContent description warning in Guild/member history remains an observation for a later change. This ticket does not claim it was fixed. Existing development/build dependency findings also retain their prior triage.

## Reproduction

From repository root after installing client dependencies:

```powershell
node operations/recalc-control/2026-11-20/frontend-regression.cjs
```

The actual-browser runner requires the separately prepared local-only fixture, private input under `private/runtime/fixture-private.json`, cached Chromium/Playwright and the task-owned database label. It refuses other URLs/containers. Run it only with that disposable fixture:

```powershell
node operations/recalc-control/2026-11-20/browser-regression.cjs
```

Build, type and lint commands run in `client/`; evidence records the actual command and status. The local validation launcher overrides production configuration with loopback placeholders. A read-only outgoing-file review checks the branch delta for private paths and common credential formats before commit/push; it is not a claim of exhaustive secret detection.

## Git scope

Owner authorization: commit and push only `codex/stability-recovery-2026-11-20`, including its existing recovery commits. No merge into main, force push, SQL installation, manual Vercel deployment or hosted observer activation is authorized by this step. Remote branch equality and the unchanged main reference are checked after pushing.
