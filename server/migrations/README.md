# Schema source of truth and release order

Reviewed2026-11-20. This directory is a local tested proposal; no production execution is authorized here. `manifest.json` pins exact paths/hashes and separates fresh bootstrap, existing-production increments, read-only validation and separately gated data repair. Hashes describe these local files, not deployment versions. Hash encoding is UTF-8 with CRLF normalized to LF, so Git line-ending conversion does not break Windows/Linux verification. `node server/migrations/test-schema-stack.cjs --manifest-only` verifies that portable boundary without starting a database.

## Empty database / development

Supply a real Supabase Auth installation (or the documented minimal Auth table fixture for SQL-only tests). Apply `freshOnly` in the manifest's exact order, committing each file independently where its own transaction permits. Base schema/aggregate files are fresh bootstrap components; later atomic/security definitions deliberately supersede old versions. Do not expose a fresh database before the entire chain is installed. The baseline files alone are not a secure complete deployment.

The hosted platform's Auth/role setup and trusted `service_role` baseline privileges are prerequisites. The SQL-only fixture grants that trusted role explicitly; this is fixture setup, not a proposed production grant change. Supabase's managed `rls_auto_enable` helper/event machinery is deliberately left to the platform. Fresh app columns match the captured72production columns; this does not clone every provider-managed object.

`node server/migrations/test-schema-stack.cjs` verifies hashes, installs this complete tracked chain in a task-owned network-disabled tmpfs PostgreSQL17container, then checks RPCs, ACLs, profile/hour/cache behavior, defaults and repeat compatibility. It never reads environment credentials. It is SQL-only; real GoTrue/PostgREST/browser evidence is separately under operations/stability-recovery/2026-11-19/.

## Existing production

The read-only investigation established the previous atomic/recruitment/security dependencies already installed and retained; public department Enum has PR-FR. Recheck current definitions/security and backup before any future execution. Never replay CREATE FUNCTION/TABLE bootstrap files on an existing production database.

After separate owner approval, restorable backup and writer freeze: apply the three `existingProductionIncremental` files in order: PR-FR001(commit separately), PR-FR002(transactional merge/guards), aggregate-lifecycle001(approved local cascade definer included). Run read-only003validation and private cache consistency queries. Review per-package README before execution. Only then deploy matching backend/frontend files and perform approved smoke tests. No automatic commit/push/deployment here.

Legacy PR/FR/Logistics Enum labels and historical department/squad IDs remain deliberately present. Current selectors use PR-FR and omit retired choices; migration is not Enum deletion. No account email/UUID/password/role rewrite. Completed recruitment snapshots/digests remain immutable; pending legacy jobs and cross-predecessor Head records stop002for explicit reconciliation/organizational review.

## Data repair is separate

`004-production-reconciliation.proposal.sql` targets three exact stale cache UUIDs, has approval/old-value/source guards and is excluded from automatic schema installation. It has NOT run on production. Refresh its evidence and obtain exact production approval before execution. `002-reconcile-fixture.sql` refuses production databases and is never a production repair script. Do not run task resets, broad account sync or legacy recalc/repair to validate installation.

Recovery: preserve backup/preimages, use the package's transaction/timeout failures to stop safely, and review before retry. Enum addition cannot be silently removed by rollback after commit. Do not deploy code that depends on absent RPCs; do not restore old grants/recursive policies as a rollback shortcut. Real platform PITR/backup-service verification is not supplied by a local fixture.
