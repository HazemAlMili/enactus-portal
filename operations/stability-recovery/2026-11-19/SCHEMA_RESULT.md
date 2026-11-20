# Phase9 — schema source of truth

STATUS: PASS locally, 2026-11-20. No production SQL/data/security change.

The November19[comprehensive database investigation](../../database-investigation/2026-11-19/full-schema/COMPREHENSIVE_REPORT.md) remains the full catalog baseline. It found the only observed public-definition drift from October was the additive PR-FR Enum value, not a destructive rebuild. ADD VALUE does not merge records or retire old values. SQL Editor history/actor/timing and all historical data mutations cannot be reconstructed merely from the current catalog.

This task supplies a reviewed new implementation and migration proposal. The original handoff's rename of two UNIQUE department rows into an existing PR-FR row is unsafe; duplicate responsibility mapping and missing title/journal handling are reworked. Existing Enum labels, identities, role/position representation, units and completed journal snapshots remain. No generic cleanup/reset.

`server/migrations/manifest.json` pins14ordered fresh-bootstrap/dependency files, three existing-production incremental files, read-only validation and a separately gated exact-three-cache-row proposal. Base schema and aggregate scripts are never production upgrade scripts. The platform Auth schema/roles/trusted service-role baseline are prerequisites; SQL-only fixtures emulate those prerequisites explicitly. Managed hosting objects are not cloned blindly.

Fresh-stack6/6checks PASS on actual PostgreSQL17.11, network disabled, Auth table fixture only (not GoTrue E2E). Every application table/RPC/security dependency installs. All72column names/types/nullability match the independently captured read-only production metadata.110minutes still gives18.33points, lifecycle cache maintenance and future EXECUTE denial work, and incremental reapplication preserves unrelated profile data.15PR-FR SQL scenarios and6exact-reconciliation scenarios also passed earlier on the final relevant SQL definitions.

Production's13public routines include Supabase's managed `rls_auto_enable`; the standalone fresh chain has12application routines plus the2new local lifecycle functions. This difference is expected. No managed function is dropped/replaced. The new two functions/three triggers remain absent from production; future installation needs separate approval. Function/schema equality beyond the stated column metadata is not claimed by the fresh-column assertion; original routine/ACL preservation has its separate phase6tests.

Remaining production operations: fresh backup/isolated restore, provider PostgreSQL patch/Advisors review, writer freeze, exact package approval, guarded migration and validation, separately approved three-row cache correction, then matching app release/smoke. Current hosted PostgreSQL17.6/vendor backport status and backup/PITR settings were not certified by these local tests. No automatic platform upgrade.

Evidence: phase-9/schema-stack.json, production-schema-shape.json(metadata only,READ ONLY/ROLLBACK), fresh-schema-shape.json; phase-3/migration-fixtures.json; phase-6/reconciliation-proposal-fixtures.json; phase-6/production-reconciliation-preview.json. Initial fresh-stack readiness race was a harness issue (temporary entrypoint server); final harness waits for the actual postgres process. No product change masked the failure.
