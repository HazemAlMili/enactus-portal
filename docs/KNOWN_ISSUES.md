# Known issues, limitations and audit record

Audited **2026-10-09**, source baseline `18b9ec5`. Findings below are **source-verified implementation concerns**, with inferred consequences stated explicitly. None was fixed in this documentation-only task. Desired product/security behavior must be established before future remediation. Live applicability is unverified.

## Authorization and sensitive-data findings

| ID | Observation / likely consequence | Evidence / confidence |
| --- | --- | --- |
| SEC-01 | Task status/link update checks identity + test flag, but ownership only for Submitted→Pending. Any valid same-partition profile can pass other review/submit/reset operations by known task ID; UI reviewer/owner/deadline restrictions are not API-enforced | [taskController.updateTask](../server/src/controllers/taskController.ts), [taskRoutes](../server/src/routes/taskRoutes.ts), [TaskItem](../client/app/dashboard/tasks/page.tsx); verified source |
| SEC-02 | Fixed privileged/visitor credential branches exist in login and admin-sync script; privileged-email shortcut bypasses authorize/H middleware. Client code exposes authentication shortcut implementation; live account/credential state N. Values intentionally omitted | [LoginForm](../client/components/auth/LoginForm.tsx), [authMiddleware](../server/src/middleware/authMiddleware.ts), [createSuperAdmin](../server/src/scripts/createSuperAdmin.ts); source verified |
| SEC-03 | Service-role client bypasses RLS for business queries. Base SQL permits broad task writes/log writes/profile reads; own-profile UPDATE has no sensitive-column restriction. Direct DB exposure/role edits depend on live policies/grants; self-referencing profile policies may recurse | [supabaseAdmin](../server/src/lib/supabaseAdmin.ts), [base SQL](../server/scripts/supabase-schema.sql), [RLS inventory](DATABASE_SUPABASE.md#rls-policy-inventory); SQL verified, live/exploitability N |
| SEC-04 | Head/Vice Head task edit/delete has no dept condition, while lists/UI generally scope by department. Anchor authorization permits group siblings without per-sibling scope recheck | `editTask`, `deleteTask` + `getTasks`, TaskItem UI; [taskController](../server/src/controllers/taskController.ts); verified |
| SEC-05 | Hour delete/recalc have no target partition/ownership/department check; many Head/HR writes are broader than lists. Some super_admin routes admit role then controller denies. Director approval denied even though route accepts | [hourController](../server/src/controllers/hourController.ts), [hourRoutes](../server/src/routes/hourRoutes.ts), [matrix](ROLE_PERMISSION_MATRIX.md); verified |
| SEC-06 | HR coordinator/TL user deletion/controller permission is broadened by dept-HR OR; responsibility condition does not restrict target IDs. Warning TL responsibility restrictions are UI-only; one-way test warning check permits real callers to affect test targets | `deleteUser`, `addWarning`, `deleteWarning` in [userController](../server/src/controllers/userController.ts), [UsersPage](../client/app/dashboard/users/page.tsx); verified |
| SEC-07 | Recruitment H gate/department rule does not enforce UI target-role ceiling; qualifying recruiter can request any of eight schema roles. No backend guarantee that HR coordinator recruits only Member | `createUser`, [createUserSchema](../server/src/lib/validation.ts), disabled role selector in UsersPage; verified |
| SEC-08 | getUsers/mapProfile returns warnings for every visible profile. Direct profiles SQL SELECT is broad. History permits Directors/HR-dept Members more scope than their list responsibilities; sensitive data isn't limited to dedicated history route | [userController](../server/src/controllers/userController.ts), [mapProfile](../server/src/controllers/authController.ts), SQL; verified source, live SQL grants N |
| SEC-09 | Password change endpoint ignores currentPassword and type-checks only indirectly via length, unlike UI. Avatar lacks server per-image size/MIME validation. URL schema checks length only, not valid/safe protocol | [authController](../server/src/controllers/authController.ts), `updateAvatar`, [validation](../server/src/lib/validation.ts); verified |
| SEC-10 | SQL history patch narrows SELECT only; no department/test scope. Super-admin patch doesn't drop broad SELECT, and both reuse authorized policy names. Applied order can leave broad access or fail policy creation | [rls-member-history](../server/scripts/rls-member-history.sql), [super-admin](../server/scripts/super-admin.sql); source verified, deployed order N |
| SEC-11 | Frontend predicates and backend gates are duplicated/inconsistent: VP task create visible but route normally rejects; HR Member creation hidden but HR-dept route admits; delete user visible to Directors but H rejects; history/insights visibility differs | [Sidebar](../client/components/layout/Sidebar.tsx), pages, route/controller matrix; verified |
| SEC-12 | No persistent access-audit implementation found despite warnings page promise; console logging includes user identity/scope data and some raw errors. CORS/header names/regex sanitation don't prove CSRF/XSS/resource security | [warnings page](../client/app/dashboard/admin/warnings/page.tsx), [server entry](../server/src/index.ts), controllers; verified accessible coverage |

## Data integrity and incomplete behavior

| ID | Observation / likely consequence | Source |
| --- | --- | --- |
| DATA-01 | createTask destructures validated resourcesLink/deadline but omits them from INSERT; UI submits fields that are lost | [createTask](../server/src/controllers/taskController.ts) + tasks form; verified |
| DATA-02 | Recruitment copies only selected mission fields: omits task_hours/deadline/group/target position; reads real templates even for test recruiter, ignores target position and weakly filters team when new profile team missing; copy errors unchecked | [createUser](../server/src/controllers/userController.ts); verified |
| DATA-03 | Auth/profile/task/log workflows use multiple nontransactional calls; profile rewards often update before log/task write, several SDK errors ignored. Concurrent read-modify-write totals/warnings and maybeSingle reward lookup can race | All controllers; [schema](../server/scripts/supabase-schema.sql) has no reward uniqueness; concurrency consequences inferred from verified sequence |
| DATA-04 | Hour amount validation ±120000 exceeds SQL NUMERIC(6,2), allowing DB overflow. Nonzero fractional input may round to0 in submitHours; optional validated minutes ignored; middleware parsed output not consumed | [validation](../server/src/lib/validation.ts), [submitHours](../server/src/controllers/hourController.ts), base schema; verified |
| DATA-05 | Point formulas differ: task/hour deltas round per entry; recalculation adds task score_value; optional trigger rounds hour-only totals to2 decimals. DeleteTask doesn't manually subtract points; successful recomputation then depends on trigger. Live trigger effect N | [taskController](../server/src/controllers/taskController.ts), [hourController](../server/src/controllers/hourController.ts), [aggregate SQL](../server/scripts/aggregate_sync_trigger.sql); verified formulas |
| DATA-06 | Completed group edits derive every sibling delta from anchor old reward; individual rewards can differ after single edits, giving incorrect deltas/reward amount when only title changes | [editTask](../server/src/controllers/taskController.ts); source verified, resulting drift inferred |
| DATA-07 | Optional SQL aggregates count all Member profiles without test separation; no profile team/dept change trigger; task count unaffected by aggregate function. Log repairs update logs then additionally reimburse already-trigger-synced profiles, potentially double-crediting if trigger live | [aggregate SQL](../server/scripts/aggregate_sync_trigger.sql), [admin fix](../server/src/controllers/adminController.ts), [repair script](../server/src/scripts/fixTaskApprovalLogs.ts); verified sequence, live double-credit inferred |
| DATA-08 | migrateHoursToMinutes converts every nonzero value as decimal hours; already-minute values are multiplied again (e.g.60→3600). Comments call it idempotent, code does not support that claim | [conversion script](../server/src/scripts/migrateHoursToMinutes.ts); verified math; script not executed |
| DATA-09 | Approved→Pending hour transition lacks controller rollback; status lacks request schema. SQL trigger, if active, may compensate total sum; target state machine isn't enforced | [updateHourStatus](../server/src/controllers/hourController.ts); verified |
| DATA-10 | Task list dedup by assignee/title/description ignores group ID; distinct repeated missions may disappear from returned list | [getTasks](../server/src/controllers/taskController.ts); verified algorithm, lost visibility inferred |
| DATA-11 | Leaderboard cache stores caller-specific rank with uniform response and shares across real users for15 seconds; caller can receive another user's rank | [getLeaderboard](../server/src/controllers/userController.ts); verified cache key/shape |
| DATA-12 | mapProfile omits points; client types/local interfaces don't fully describe returned shapes. Mutation rows use snake_case. Departments/resources editing/rendering uses singular string where DB/API expects arrays | [authController](../server/src/controllers/authController.ts), [types](../client/types/index.ts), tasks/Departments pages; verified |
| DATA-13 | Warning index NaN bypasses bounds comparisons; filter removes no entry yet response succeeds. JSONB warning display “Points Lost” has no corresponding points deduction | deleteWarning; [MemberHistoryModal](../client/components/modals/MemberHistoryModal.tsx); verified |

## Runtime, UI and documentation findings

| ID | Finding | Evidence |
| --- | --- | --- |
| RUN-01 | Visitor/demo uses actual Supabase sign-in/business API; no localStorage demo interceptor. Old zero-footprint demo claims cannot guide safe operations | [LoginForm](../client/components/auth/LoginForm.tsx), [api.ts](../client/lib/api.ts) |
| RUN-02 | Current admin page redirects; backend stats/cleanup/repair exist without active consumers. triggerBackup provides instructions only; not a backup service | [AdminPage](../client/app/dashboard/admin/page.tsx), [adminController](../server/src/controllers/adminController.ts) |
| RUN-03 | Snapshot role UI may stay stale; reset page redirects without cached profile; unused Server Action lacks bearer. Proxy missing env bypasses check; returned redirect may omit accumulated cookie cleanup/refresh | dashboard layout/overview/Users, [reset](../client/app/reset-password/page.tsx), [actions](../client/app/dashboard/profile/actions.ts), [proxy](../client/proxy.ts); hosted effects N |
| RUN-04 | Multiple task hook instances independently poll; desktop/mobile Sidebar trees can mount hook instances. Production API rate limit100/15min can interact with polling; rate impact depends on mounted pages/IP behavior | [hook](../client/hooks/useTaskNotifications.ts), [layout](../client/app/dashboard/layout.tsx), [server entry](../server/src/index.ts); load consequence inferred |
| RUN-05 | Leaderboard retry sets users to object instead of topUsers; list pages often show empty data after logged errors. No global401 handler or app error boundary | [leaderboard](../client/app/dashboard/leaderboard/page.tsx), [api.ts](../client/lib/api.ts), route inventory |
| RUN-06 | Warm ignores resolved query error; stats/cleanup ignore some query/mutation errors and can report misleading health/deletion counts. Filesystem backup metadata isn't proof of a Supabase backup | [health](../server/src/routes/health.ts), admin controller |
| RUN-07 | Express declaration imports absent models/User; many runtime profiles cast any. Next16.2.4/eslint-config-next16.0.7 and Jest30/ts-jest29 are version mismatches; ts-jest emits Node16/isolatedModules warning | [server types](../server/src/types/index.d.ts), manifests, validation output |
| RUN-08 | Root node_modules/Zod files are tracked despite being dependency output. Exclude them during discovery; don't clean them during documentation work | git inventory, [root manifest](../package.json)/.gitignore |
| RUN-09 | Existing client lint baseline fails with 96 errors and 40 warnings across 52 analyzed files. Most diagnostics concern explicit any, unused variables, hook dependencies/state effects/purity, and a few JSX/style rules. No fixes were applied | Existing ESLint configuration and source; full local CLI validation, no application files changed |
| DOC-01 | Root README's Next14,8-role, local demo, broad secure-RLS, old200h-limit and some historical leaderboard claims differ from code. API connection doc also assumes secure submission/creator-only edits and cached demo architecture | Preserved [README](../README.md), [api_connections](../api_connections.md); use this knowledge system and current source |

## Coverage and verification

Audit approach: configuration/entry-point inventory first; every discovered business route/controller and all SQL script definitions examined; frontend route guards/API calls/state/important mutation UI traced; shared Auth/transport/validation/time/notification utilities examined; primitives/visual/supporting modules inventoried and relevant imports reviewed. Generated files, dependency internals, build/cache output and unrelated image assets excluded. No preexisting AGENTS.md was found in workspace or inspected ancestor directories. Both root documents were read and preserved with navigation notices.

| Subsystem | Coverage/status |
| --- | --- |
| Workspace/packages/config/scripts | Verified manifests, lock versions, app entry points, runtime config and env names; no separate repository referenced |
| Frontend | All 12 page routes, root/dashboard layouts, 2 loading boundaries, shared primitives/hook/state and inactive helpers mapped; no exhaustive browser/pixel/session QA |
| Backend | Six routers, five controllers, middleware, validation/admin client/time helper, Vercel wrapper, manual scripts, existing test file mapped |
| API |28 method/path API operations + root; inputs, responses, errors, authorization, queries and consumers checked |
| Auth/permissions | Nine SQL roles plus UI guest/title/position flags; reads/mutations/ownership/state/test checks and gaps traced; desired policy N |
| SQL | Five manual scripts, enums/tables/FKs/indexes/policies/functions/triggers mapped; schema-inferred aggregate relations marked separately |
| Supabase live / external deployment | Not accessed; schema/grants/policy order/trigger activation/Auth settings/visitor profile/deployed headers/runtime/backups N |

Safe validation run (2026-10-09):

| Check | Result / limitation |
| --- | --- |
| Server tsc --noEmit | Passed; no build output written |
| Client tsc --noEmit --incremental false | Passed; no build-info output written |
| Three selected existing Jest tests | Passed3, skipped1 DB-health/rate test; placeholder process-only Supabase configuration, no live DB calls. Initial sandbox socket EACCES was resolved by approved localhost execution. ts-jest configuration warnings remain |
| Client lint without fixes | Full existing ESLint CLI (`node node_modules/eslint/bin/eslint.js . --format json`, same configuration as npm run lint) completed with exit1: 96 errors, 40 warnings, 52 files. Sandbox runs stalled and were stopped/closed; approved local execution completed. Existing baseline findings retained |
| Documentation references/contracts | All new-document local links/headings validated; 79 navigation source symbols, 28 API operations and all 9 SQL roles checked. Six Mermaid diagrams reviewed against source; current source rechecked for high-risk claims |
| Diff/scope | Only documentation and AGENTS.md changed; application/config/schema/dependencies untouched |

Full build/browser tests, database-connected test, live Auth/RLS/grants, hosted deployment and Mermaid visual rendering were not performed. Diagrams were reviewed against source flows and relationships; rendering may be checked in a Markdown/Mermaid viewer. No new tests, dependencies, automation or CI changes added.

## Unverified evidence needed

| Missing evidence | Why / confidence / required follow-up |
| --- | --- |
| Live schema/FK/types/policies/grants/functions/triggers | Repo SQL is verified, live state unknown; read-only catalogs/export + deployment script history needed |
| Direct DB security/recursion/column privilege behavior | Source policy risks verified; runtime effects depend on grants/applied policies; isolated test project with nonprivileged clients needed |
| Auth reset/cookie/account revocation/demo identity | Source flow verified; hosted settings and actual profile/credential state unknown; approved Auth configuration + safe runtime sessions needed |
| Intended permission hierarchy/scope | Code inconsistencies verified; product requirements needed before remediation |
| Functional/concurrency/reward correctness | Algorithms traced; no existing coverage; isolated fixtures + targeted allowed/denied/state/concurrency tests needed in a future implementation task |
| Deployment/backup/regions | Config files verified; deployment dashboards/infrastructure/logs/backup records inaccessible/not used |
| Additional services/repos | None referenced in current app; cannot assert complete external system coverage without inventory/access |

Future agents can navigate current accessible major features and permission mechanisms through [CODEBASE_MAP](CODEBASE_MAP.md), [PROJECT_MEMORY](PROJECT_MEMORY.md) and [AGENTS.md](../AGENTS.md). Unknown live state and intended security rules must remain explicit; this knowledge system reduces repeated scanning without replacing source/runtime verification.
