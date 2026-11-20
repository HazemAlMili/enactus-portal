# PR-FR existing-database migration proposal

Owner-authorized local implementation of the handoff's intent. Original developer source was unavailable. **This package is not permission to run on production.** It contains no deployment hook or automatic startup migration.

## Model and retained history

PR and FR become the current combined PR-FR department. Current UI/recruitment choices omit PR, FR, Logistics and IT UI/UX. Legacy Enum labels and records remain representable; no Auth UUID/email is renamed. All other current departments and units are unchanged.

Canonical department and squad rows are inserted only if absent, preserving any existing canonical UUID. Legacy PR/FR department/squad rows and UUIDs remain historical metadata, with source-based counters after their profiles move. This deliberately avoids the handoff's UNIQUE-conflicting rename/delete. Equal squad names combine through the existing canonical `(name,department)` row; Member team strings are preserved. There is no department/squad ID FK to repoint in the investigated model; preflight must confirm that fact has not changed.

Profiles/tasks receive PR-FR. Exact HR Coordinator PR/FR titles become PR-FR. Responsibility arrays map aliases and keep the first occurrence of each resulting value. Role/position/identity/minutes/points/warnings are invariant. Journal rows, all snapshots/digests/UUIDs/state are immutable and checked byte-for-byte as JSON values.

Application reads intentionally recognize PR, FR and PR-FR as one approved department, including old Coordinator titles and hr-pr/hr-fr/hr-pr-fr email scope aliases. Unknown prefixes do not become global access; General is not newly granted through an HR email alias. Operation Director targets are PR-FR/PM, with legacy PR/FR compatibility, not Logistics. Existing action eligibility (including no Director Mission Approve/Reject) remains independent.

New recruitment uses canonical choices. A retired-input request may only replay its own completed matching journal operation under current actor permissions and the original digest. It cannot manufacture a new old-department operation. Unfinished legacy recruitment must be completed/reconciled BEFORE migration and release using the pinned existing workflow; this package stops rather than changing its identity or snapshot.

## Prerequisites / owner checkpoint

1. Fresh full backup including Auth, public data/schema/functions/policies/grants and journal; verify encryption/key recovery and a successful isolated restore. The October restore evidence is not a November backup.
2. Review current production version, schema and exact affected row counts. Recheck the same project reference and supported PostgreSQL17 version. Do not apply historical base SQL to production or automatically upgrade the platform.
3. Stop/gate all application and operator writers for the entire migration; Auth is external to PostgreSQL. Do not run while recruitment is creating/activating identities.
4. Confirm installed recruitment and aggregate package; shared advisory lock `(20261019,32)`. Confirm no new FK references to department/squad IDs and no additional department-reference columns omitted by this package.
5. Reconcile unfinished legacy journal operations. Separate Head records originating from different predecessor departments trigger `PRFR_LEADERSHIP_REVIEW`; obtain an exact organizational decision rather than silently combining their authority.
6. Capture encrypted preimages/current IDs, original department/title/arrays and counters. Review expected canonical inserts and affected rows. Obtain explicit approval for that precise production data transformation and execution window. Local approval is insufficient.

## Order

- Fresh initialization: reviewed base schema includes PR-FR AND legacy labels; apply the reviewed atomic/journal/security dependencies in manifest order. `001/002` are existing-data migrations, not a substitute for bootstrap.
- Existing database: run `003-validation.sql` read-only and review. Run `001-enum.sql` **as a separate committed statement**, without `psql --single-transaction`. PostgreSQL cannot use a newly added Enum value in the same uncommitted transaction.
- Run `002-merge.sql` once with stop-on-error. It sets timeouts, takes the existing aggregate mutex and table writer locks, checks blockers, performs changes and validates invariants within one transaction. Any statement/guard failure rolls back the data transaction.
- Rerun read-only validation. Inspect actual Auth/profile ID counts, assignments, all unaffected columns, immutable journals, constraints/RLS/grants, canonical/legacy squad IDs and source-derived counters.
- Only after SQL validation and owner release approval deploy the reviewed frontend/backend together. This task performs neither SQL production installation nor deployment.

`002` is repeatable: no duplicate canonical rows/assignments, no journal rewrite, and no counter timestamp update if the value is already correct. The separately committed Enum addition remains present if002 fails; do not attempt an unsafe Enum removal.

## Failure recovery

If002 fails before commit: stop, retain evidence, verify rollback and the error, and correct the cause in an isolated fixture before an approved retry. No compensating production UPDATE is automatic. If a problem is discovered after commit, keep writers gated and use the verified backup/preimages for a reviewed UUID-specific recovery; PR-FR cannot be generically split back into PR/FR without that history. Never blindly rename all PR-FR records to a predecessor department or delete retained metadata. Restoring Auth requires its own cross-system recovery plan and owner authorization.

## Local verification

Run from the repository root:

```powershell
node server/migrations/20261119-pr-fr/test-fixtures.cjs
```

The runner uses a uniquely named/labeled PostgreSQL17 tmpfs Docker container with `--network none`, refuses existing resources, never loads production env, uses controlled Auth-table rows for FK/trigger behavior and removes only its own container after owner-label verification. It is actual SQL testing, **not** real Supabase Auth/PostgREST/browser E2E.

Cases cover PR-only, FR-only, both, existing target, combined target, duplicate squad names and canonical IDs, source-based counters, responsibility ordering/dedup, old Coordinator titles, unchanged completed history, all unfinished journal states, ambiguous Head scopes, injected late failure/rollback/retry, repeat execution, separately committed Enum upgrade, and unchanged constraints/functions/policies/grants with denied client reads. Actual results are saved under `operations/stability-recovery/2026-11-19/phase-3/`.

IT/Frontend lifecycle counter repair is a separate approved local implementation phase; this migration only reconciles the PR/FR/PR-FR rows it touches. It does not silently run a system-wide production repair.
