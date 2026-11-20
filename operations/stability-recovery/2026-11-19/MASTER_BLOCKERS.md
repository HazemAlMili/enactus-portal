# One master register — final local disposition

| ID | Original problem | Severity / final disposition | Evidence / next action |
|---|---|---|---|
| AUTH-01 | Root writes and IT Head global-admin inheritance | P1:FIXED locally under explicit policy | observer-authorization.test.ts;AUTHORIZATION_MATRIX.md;browser/API |
| HR-01 | Missing/incorrect HR specialty controls, labels and scope presentation | P1:FIXED locally | hr-appointments.test.ts;HR_WORKFLOW.md;actual browser recruitment/login/Profile |
| MERGE-01 | UNIQUE-conflicting rename, duplicate arrays, missing titles/journal handling | P1:REWORKED/tested local migration | PRFR_RESULT.md;15SQL cases;production execution gated |
| HOURS-ALIAS | Canonical PR-FR grants rejected for legacy Coordinator/TL scopes | P2:FIXED locally | real403before/201after;2new regressions;foreign403preserved |
| COUNTER-01 | Creation/transfers/deletion leave stale private caches | P1:FIXED/tested locally |15real-service+6data-proposal fixtures;B-COUNTER-CASCADE approved locally |
| ERR-01 | Raw provider/Axios details can leak | P1:FIXED locally | ERROR_RESULT.md;8helper+3real scenarios;controlled500metadata |
| DEP-01 | Next build security failure and High redirect finding | P1:FIXED locally | Next16.4.5/follow-redirects1.16.3;buildPASS;0Critical/High |
| SCHEMA-01 | No maintainable full install/dependency boundary | P2:FIXED locally | manifest+runbook+fresh-stack6checks/72column comparison |
| PROD-CACHE | Three currently stale cache rows in read-only preview | P2:PRODUCTION APPROVAL REQUIRED | Exact4thSQL proposal;120min/1→source0/0;not applied |
| PROD-PATCH | Hosted17.6/vendor patch posture unverified | P1operational review priority;NOT a proven exploit | Provider review/backup/compatibility before release;no automatic upgrade |
| PROD-RECOVERY | Current hosted backups/PITR/key recovery/restore not verified | P2operational release gate | October restore is historical,not a November restore |
| DEP-TOOLS |12Moderate transitive advisories | P2bounded toolchain risk retained | DEPENDENCY_SECURITY.md;no discovered request path;no force downgrade |
| DEMO | Retained button has no visitor identity | P3owner-deferred,OUTSIDE current implementation | No invented guest account or silent feature removal |
| SOURCE | Original developer files unavailable | Resolved scope clarification,not falsely integrated | Owner authorized new implementation from handoff description;every intent mapped |

No local approval/test blocker remains for the completed recovery scope. Production remains a separate unreleased result. General owner review does not authorize production SQL/data/account/security/deployment changes.
