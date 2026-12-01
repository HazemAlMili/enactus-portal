# API reference

Verified **2026-10-09**, source `18b9ec5`. **28 implemented `/api` method/route operations plus public `/`**. This is current code, not a versioned OpenAPI specification. All handlers live in `server/src/controllers/` except health/root. No login/register/reassignment/role-edit API exists in accessible routes.

Local source corrections verified 2026-10-14; deployment remains unverified. See [gap remediation](../operations/gap-remediation/2026-10-14/REPORT.md).

## Common transport/contracts

2026-11-20 local recovery: unexpected controller/HTTP failures retain HTTP500/public message and return controlled `error`, `code: INTERNAL_ERROR` and random `traceId`. Recruitment retains `operationKey`/`retryable` and controlled codes; provider/SQL/exception details are excluded. Client `apiError` strips arbitrary response/config fields and uses generic5xx text. Validation/authorization statuses and success contracts remain. [Evidence](../operations/stability-recovery/2026-11-19/ERROR_RESULT.md).

[client/lib/api.ts](../client/lib/api.ts) uses NEXT_PUBLIC_API_URL, default `http://localhost:5000/api`, 30-second timeout, bearer Supabase session token, withCredentials and no-cache headers. Routes mount in [server/src/index.ts](../server/src/index.ts). Business routes require [protect](../server/src/middleware/authMiddleware.ts): 401 missing/invalid token or missing profile. Role gates give 403; controller checks can reject after a gate passes. DB operations use service-role access (RLS bypass); scopes and exceptions are normative **implementation facts** in [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md).

Success is 200 unless row says 201. Most controller failures return 500 `{message:'Server Error'}`; some also return error details. Auth middleware returns `{message}`, R denial additionally includes `{debug:{role,dept,required}}`. Validation failures give 400 `{message,errors:[{field,message}]}`. IDs are not generally UUID-validated; `.single()` fetch errors are often returned as 404. Unknown routes have no custom JSON 404 handler.

Request-budget exhaustion returns429withstandard RateLimit/Retry-After headers and the existing text response convention. Owner-approved2026-10-24 production budget is100/15minutes per verified stored profile UUID;anonymous/failed/missing-profile requests retain100/IP. Other environments retain1000. Current in-memory/serverless counters are not a distributed quota guarantee. All route/controller permissions remain independently enforced.

- **Profile** (`mapProfile`): id, name, email, role, title, department, team, position, responsibleDepartments, hoursApproved, tasksCompleted, avatar, warnings, isTest, isHighboard. No points/level field.
- **Task list row:** id, title, description, status, department, team, targetPosition, deadline, scoreValue, taskHours, resourcesLink, submissionLink, createdAt, taskGroupId, assignedTo `{id,name,email}`, assignedBy `{id,name}` (joins can be null).
- **Hour list row:** id, user `{id,name,role,department}`, userId, amount, description, status, createdAt. Not date/taskId/approver.
- **Raw row:** DB snake_case fields, unlike list/profile shapes. Tasks and hour mutations commonly return these; current consumers usually refetch instead of merging.

2026-11-20 local policy override: stored super_admin is observation-only for business resources; all protected business writes return403, while own password change remains allowed. HR Head/Vice may recruit Member/HR as ordinary Member, Coordinator orTeam Leader under the approved rules. Older October role lists below describe routing at that baseline, not a grant overriding these current controller/middleware restrictions.

Permission shorthand here: **R** = authorize with per-route roles; **H** = authorizeHROnly; **Admin** = real-profile super_admin diagnostic GET only; maintenance POSTs have no in-portal actor; **I/F** = resource/list test partition, all fully defined in matrix. No shorthand implies live secure RLS.

## Authentication

Router: [authRoutes.ts](../server/src/routes/authRoutes.ts). Handler/business logic: [authController.ts](../server/src/controllers/authController.ts).

| Method/path → handler | Inputs / validation | Success / errors | Access / DB / consumers |
| --- | --- | --- | --- |
| GET `/api/auth/me` → getMe | No params/body | Profile; 404 if handler lacks user (normally protect returns 401 earlier) | Authenticated self; already-fetched request profile; LoginForm, overview, profile, Users, unused cache refresh utility |
| POST `/api/auth/change-password` → changePassword | currentPassword required nonempty string; newPassword required string, length >=6; no new maximum | `{message:'Password changed successfully',success:true}`;400 invalid input;401 failed current-password verification;403 mismatched UUID;503 temporary verification-session disposal failure;500 provider update failure | Authenticated self; separate nonpersistent verifier, temporary session locally disposed before own Auth admin update; no new global logout rule |

Login/visitor entry uses Supabase Auth directly; recovery page calls Auth `updateUser`, not these API endpoints.

## Tasks

Router: [taskRoutes.ts](../server/src/routes/taskRoutes.ts). All service/business logic: [taskController.ts](../server/src/controllers/taskController.ts). Consumers: [tasks page](../client/app/dashboard/tasks/page.tsx), [Departments](../client/app/dashboard/departments/page.tsx), [task hook](../client/hooks/useTaskNotifications.ts).

| Method/path → handler | Inputs / validation | Success / important errors | Auth/scope / DB / consumer |
| --- | --- | --- | --- |
| POST `/api/tasks` → createTask | createTaskSchema: description 10..1000; title optional 3..100; resourcesLink optional max10 each string min3; deadline optional ISO datetime; taskHours number 0..100; team optional string; targetPosition Member/Team Leader/Both default Both | 201 raw task array; 400 invalid input, missing caller dept, no eligible members; 403 R; 500 DB | protect + R(HR, Head, Vice Head, super_admin), controller denies view-only GP/VP/CO; same-dept other Member/HR recipients + team/position/F. profiles SELECT, tasks INSERT. Tasks create form. Validated resourcesLink/deadline are persisted |
| GET `/api/tasks` → getTasks | Optional view; `view=responsible` returns supervised non-HR Department Missions for HR TL/CO (empty fails closed `[]`) and historical title-suffix dept for other HR Members | Task list array, dedup by assignee/group/title/description and status priority; legacy ungrouped content dedup remains; 500 DB | protect + role-specific query + F; default for HR TL/CO returns legitimate HR personal assignments only (`assigned_to = self && dept = HR`); tasks SELECT with profile joins. Tasks/hook, Departments with responsible view |
| PUT `/api/tasks/:id` → updateTask | id; updateTaskSchema optional status enum Pending/Submitted/Completed/Rejected; optional submissionLink max5 strings min3 | Raw updated task; 404 task, 403 I/scope/view-only/nonowner submission/links/Submitted→Pending, 400 invalid schema; 500 | protect, I; GP/VP/`super_admin` view-only (including personal work); **HR TL & HR CO (Revision 03) allowed to submit (`Pending`/`Rejected`/`Submitted` → `Submitted`) and recall (`Submitted` → `Pending`) own legitimate HR missions only (`assigned_to = self && dept = HR`), denied `403` on non-HR, `Completed`, cross-user, or review statuses**; Head/Vice Head scoped, HR Head/Vice HR-only. tasks/profiles/hour_logs via atomic RPC |
| PUT `/api/tasks/:id/edit` → editTask | id; optional title, description, resourcesLink, deadline, taskHours, team, applyToAll (default true). Only taskHours numeric conversion 0..100 checked. `applyToAll === false` means single | Raw anchor task; 404 task; 403 I/authority; 400 reward range; 500 with detail on RPC failure/stale snapshot | protect + executive observer & HR TL/CO & R7 & retired Director denial (Revision 03: HR TL/CO are strictly observation-only on supervised Department Missions) + scoped Head/Vice Head (HR Head/Vice HR-only) or non-supervisor creator. Atomic edit RPC. Tasks/Departments |
| DELETE `/api/tasks/:id` → deleteTask | id, no body | `{message:'Task deleted successfully'}`; 404, 403 I/authority, 500 | protect + executive observer & HR TL/CO & R7 & retired Director denial (Revision 03: HR TL/CO are strictly observation-only on supervised Department Missions) + scoped Head/Vice Head (HR Head/Vice HR-only) or non-supervisor creator; **no blanket super_admin grant**. Atomic group/single delete RPC. Tasks/Departments |

Rewards parse task_hours as HR pseudo-decimal to minutes; point reward rounds minutes/60*10. Leaving Completed reverses stats/log. Current local status/edit/delete source uses the three checked-snapshot atomic RPCs, including reward/log/trigger writes and shared aggregate locking; production installation is pending. No unique reward constraint was added. Editing group rewards computes each sibling delta from its own old reward, including title-only edits. A lost response may follow a complete commit: reconcile fresh state before retrying. Independent Hour Log create/status/delete now use the separately owner-approved local `mutate_hour_log_atomic`; production dependency installation remains pending. See [current isolated QA](../operations/full-system-e2e-qa/2026-10-19/REPORT.md) and [KNOWN_ISSUES](KNOWN_ISSUES.md).

## Time

Router: [hourRoutes.ts](../server/src/routes/hourRoutes.ts). Business logic: [hourController.ts](../server/src/controllers/hourController.ts). Current consumer: [HoursPage](../client/app/dashboard/hours/page.tsx).

| Method/path → handler | Inputs / validation | Success / errors | Auth/scope / database |
| --- | --- | --- | --- |
| POST `/api/hours` → submitHours | createHourLogSchema: amount numeric -120000..120000 nonzero, additionally rounded magnitude<=9999 to fit verified numeric(6,2); description 3..500; minutes optional integer 0..59 default0. Controller additionally reads raw date/targetUserId, rounds amount; minutes unused | 201 raw log; 400 middleware validation or amount rounding to zero minutes; 403 target I/HR/CO/TL scope; 500 FK/precision/other failure | protect only at route. Self or qualifying target grant; self autoapproval rules differ; target/scope reads then one service-only atomic hour RPC; profile/log/trigger failures roll back together. Negative self submissions not separately gated; unauthorized target silently becomes self-log |
| GET `/api/hours` → getHours | Optional department, ignored for most role-scoped branches | Hour list array with user join; 500 | protect + role/profile query scope + F; profile IDs then hour_logs SELECT. HR prefix/title/responsibility differ by role |
| PUT `/api/hours/:id` → updateHourStatus | id + status Pending/Approved/Rejected, checked in controller | Raw updated log; 404, 403 Directors/I/Member/responsibility, 500 DB enum/type | protect + broad R including Member/Directors, then controller. Approved entry adds totals; Approved→Rejected/Pending subtracts the old reward. profiles/log SELECT/update |
| DELETE `/api/hours/:id` → deleteHourLog | id | `{message:'Hour log deleted successfully'}`; 404, 403 controller/route/I, 500 | R(HR, GP, VP, Head, Vice Head, super_admin) then role/dept check; I enforced; no additional target scope, super_admin outside HR denied. Approved totals reverse, log DELETE |
| POST `/api/hours/recalculate/sync` → recalculateUserHours | userId required; no UUID schema | `{message,totalHours,tasksCompleted,totalPoints}`; totalHours is raw Approved **minutes**, including signed sums.400 missing;404 target;403 partition/role/organizational scope;500 RPC failure, no split-write fallback | Existing R/controller eligibility HR/GP/VP or HR Head/Vice Head plus organizational scope; HR Head HR-only. `recalculate_hours_atomic` shares Mission/hour lock; stored totals clamp nonnegative, points=round(minutes/6,2), no score_value addition. Existing super_admin/HR Member controller denials retained |

Validation middleware stores parsed result in `req.validatedBody`; submitHours reads `req.body`, so schema defaults/stripping do not define all fields actually consumed. Amount limits exceed repository NUMERIC(6,2) precision. SQL trigger may independently recompute totals; live activation N.

Post-reset local correction (2026-10-19): hour submission returns its existing 500 error envelope before log insertion if target-profile lookup or target/own balance update fails. Successful 201 bodies and calculations remain unchanged; the separate balance and log writes are not atomic.

## Users, warnings and history

Router: [userRoutes.ts](../server/src/routes/userRoutes.ts). Business logic: [userController.ts](../server/src/controllers/userController.ts). Main consumers: [UsersPage](../client/app/dashboard/users/page.tsx), [Departments](../client/app/dashboard/departments/page.tsx), [profile](../client/app/dashboard/profile/page.tsx), [warnings insights](../client/app/dashboard/admin/warnings/page.tsx), [history modal](../client/components/modals/MemberHistoryModal.tsx), [leaderboard](../client/app/dashboard/leaderboard/page.tsx).

| Method/path → handler | Inputs / validation | Success / important errors | Access / DB / consumer |
| --- | --- | --- | --- |
| GET `/api/users` → getUsers | Optional `view=squad`: role Member + is_highboard=false only; other query filters are not honored | Profile array sorted by display role order/name; 500 | protect + existing role/email/title/responsibility scope + F; excludes super_admin targets. Squad uses member view; Departments/hour selector retain the default list. HR Head retains limited foreign organizational fields. |
| POST `/api/users` → createUser | createUserSchema: name3..50, @enactus.com email5..100, password6..50; eight target roles excluding super_admin; optional dept/team/position/title/responsibilities |201 `{id,name,email,role}`;400 duplicate/schema;403 eligibility/target role/position/scope;500 recoverable onboarding error with operationKey/retryable | protect + H + validatedBody; approved ordinary HR recruiters Member/Member only, no Coordinator title/responsibilities; existing department predicates retained. super_admin assignments preserved. Optional X-Recruitment-Operation UUID retains durable intent/stable banned Auth UUID → atomic profile/copies → activation/completed; retry reauthorizes/reconciles same identity, no compensating account deletion |
| DELETE `/api/users/:id` → deleteUser | id | `{message:'User removed'}`;404,403 H/partition/eligibility/roster scope,500 | Existing action eligibility plus isInOrganizationalScope; HR Head sensitive HR-only; CO/TL roster boundary; non-root roster excludes super_admin. Existing own-account/other target-role policy not broadened. Auth admin delete/cascades |
| PUT `/api/users/avatar` → updateAvatar | avatar required, may be null; no MIME/type/size schema | Profile; 400 missing avatar, 500 | protect, self ID; profiles.avatar UPDATE. Profile upload/remove |
| DELETE `/api/users/avatar` → updateAvatar | Same body requirement as PUT; request with no avatar gets400 | Same Profile/errors | Same handler; no current client DELETE consumer |
| GET `/api/users/leaderboard` → getLeaderboard | No params | `{topUsers:[{id,name,department,hoursApproved}],currentUserRank:number|null}`; X-Cache HIT/MISS; 500 with detail | protect, F, Member + not highboard + dept nonnull; profiles sorted minutes DESC, top5; real-user ranking-data 15s cache with caller rank computed per request. Leaderboard |
| GET `/api/users/warnings-insights` → getWarningsInsights | No params | `[{id,name,department,warningCount,warnings}]` with >0 warnings, descending count; 403 R,500 | R(HR,GP,VP,Head,Vice Head,super_admin), F, non-HR Heads dept restriction only. profiles SELECT; Warnings page |
| POST `/api/users/:id/warning` → addWarning | id, optional raw reason (default violation label); no schema | `{message,warnings}`; 404 target; 400 non-Member target; 403 H/CO/HR-head/I;500 | H + controller; profiles SELECT then compare-and-set JSONB append (up to five checked retries);409 on exhausted contention. Users warning dialog |
| DELETE `/api/users/:id/warning/:index` → deleteWarning | id; safe nonnegative integer index; malformed/out-of-range400 | `{message,warnings}`;404/403/400/500 | H + same scope, no target Member-only check; conditional removal of the checked array position;409 when stale, no blind retry against shifted indices; no issuer ownership. Users dialog |
| GET `/api/users/:id/history` → getMemberHistory | id; null/undefined literal/missing rejected400; no UUID schema | `{profile:Profile,logs:[{id,amount,description,status,date}],tasks:[{id,title,status,deadline,createdAt}]}`;404 profile,403 partition/organizational scope,500 | Existing route admission retained; target intersected with isInOrganizationalScope, including Director roster departments, CO/TL existing roster and HR Head HR-only. profiles/logs/tasks SELECT; Departments modal |

Recruitment copies distinct title/description missions from the creator partition and matching department/team/position. It carries score/resources/task_hours/target position; P3 explicitly retains omission of source group/deadline. Query/copy failure rolls back public finalization, keeps the durable operation and banned Auth identity for safe same-UUID retry; an incomplete account cannot sign in. Schema/evidence: [DATABASE_SUPABASE](DATABASE_SUPABASE.md).

## Administration

All global administration operations below additionally reject test profiles in both router and controller. Real-profile super_admin/IT Head authority, routes, requests and successful response shapes remain unchanged.

Ticket 3 (2026-10-15): cleanup count/enumeration/Auth/table SDK errors return the existing 500 envelope instead of a false successful response. Counts still describe the pre-operation snapshot, and partial deletion is possible; this endpoint is not the season-reset procedure. Hour status also returns its existing 500 if the prerequisite profile read or reward write fails, before changing the log status. No route/request/success-shape changes.

Router: [adminRoutes.ts](../server/src/routes/adminRoutes.ts) `authorizeAdmin`; handlers: [adminController.ts](../server/src/controllers/adminController.ts). Every endpoint uses protect + Admin and repeats Admin in handler. **General President alone is denied.** No active frontend calls found; [AdminPage](../client/app/dashboard/admin/page.tsx) redirects to dashboard.

| Method/path → handler | Input | Success / errors | Operations |
| --- | --- | --- | --- |
| GET `/api/admin/stats` → getSystemStats | None | `{timestamp,database:{provider,status},data:{users:{total,test},tasks:{total,pending,completed,test},hourLogs:{total,pending,test}},backup:{exists,lastBackup,totalBackups,totalBackupSizeMB},health:{checks,overall,status}}`;403/500 | Counts profiles/tasks/logs; “total” counts real partition, “test” separate. Local backup-prefixed filesystem metadata; query errors not individually checked |
| POST `/api/admin/cleanup-test-data` → cleanupTestData | None | `{success,message,before:{users,tasks,hourLogs},timestamp}`;403/500 | Deletes test Auth users and test tasks/logs; SDK errors checked; reported counts are from before, with no transaction or post-delete count verification |
| POST `/api/admin/trigger-backup` → triggerBackup | None | `{success,message,timestamp,tip}`;403/500 | Informational Supabase/pg_dump guidance only; **no backup created**, no configured scheduled job |
| POST `/api/admin/fix-task-approval-logs` → fixTaskApprovalLogs | query dryRun; only exact string `false` is live | No matched issues: `{success,message,buggedCount:0}`. Otherwise `{success,mode,buggedCount,affectedUsers,preview,timestamp,instructions?}`; live also profileFixes/errors?;403/500 | Select Approved description-suffixed logs; match task by title+assignee; compare raw reward vs parsed minutes; default preview, live uses separately owner-approved local repair_task_hour_logs_atomic for all selected log/profile/trigger changes; failure500 rolls back the batch. All existing partitions/selection predicates retained; successful profileFixes report actual totals |

Preview row fields: logId,userId,userName,taskTitle,rawTaskHours,loggedAmount,correctMinutes,difference. Live profileFixes: userId,name,reimbursed,hoursBefore,hoursAfter. Do not call these mutations for documentation validation.

## Public runtime endpoints

Handler: [health.ts](../server/src/routes/health.ts), [src/index.ts](../server/src/index.ts). No Auth/role requirement.

| Method/path | Success | Errors/operations |
| --- | --- | --- |
| GET `/` | Text `Enactus Portal API Running (Supabase)` | No DB query |
| GET `/api/health` | `{status:'ok',database:{provider,connected:true},timestamp,uptime}` | profiles id SELECT limit1;500 `{status:'error',database:{connected:false,error},timestamp}` |
| GET `/api/health/warm` | `{status:'warmed',duration,provider}` | profiles id SELECT limit1; resolved or thrown Supabase error500 `{status:'failed',error}` |

Public OPTIONS handled by wrapper/Express with204 before protected handlers. HTTP PATCH is allowed by CORS but no implemented PATCH route was found. Consumers, change impact and testing: [CODEBASE_MAP](CODEBASE_MAP.md), [DEVELOPMENT_GUIDE](DEVELOPMENT_GUIDE.md).

## Owner-confirmed local alignment — 2026-10-20

HR Head (role Head + department HR only) reads all department Missions and the organizational roster in the same test partition. New cross-HR roster rows include id/name/role/department/team/position/title only; private email/warnings/totals/responsibilities are omitted. Cross-HR Mission assignee email is omitted. HR Vice/Coordinator do not inherit global read. HR Head edit/delete/review/reopen/recruit remain HR-only; create uses own HR recipients and rejects a forged foreign department. Existing independent HR administrative API scopes (hours/history/warnings/removal) were not broadened or narrowed. New roster visibility does not expand the Hours grant picker or expose cross-HR history controls.

Approve/Reject is scoped Head/Vice only, plus unchanged super_admin review. Regular HR and both Directors cannot review; their existing Reopen is preserved. Creator status grants no review. HR Head/Vice and Coordinator may recruit ordinary Member/Member only, without Coordinator/TL/responsibility appointments; super_admin retains leadership provisioning. HR-role/TL-only recruiting branches require a separate owner decision. No role enum, session policy, RPC, RLS or grant changed in this alignment.

Evidence: [final master reports](../operations/final-master-stabilization/2026-10-20/MASTER_REPORT.md), [Mission matrix](../operations/final-master-stabilization/2026-10-20/GAP29_MISSION_REVIEW.md), [recruitment matrix](../operations/final-master-stabilization/2026-10-20/GAP31_RECRUITMENT.md), [visibility](../operations/final-master-stabilization/2026-10-20/HR_HEAD_VISIBILITY.md). Older source dates/findings below are historical wherever superseded here. Production remains unchanged.

Existing endpoint/success shapes remain; newly denied reviewed/recruitment requests return403 before RPC/journal/Auth writes. The new organizational projection applies only to newly visible cross-HR data. No new public endpoint or schema change.
