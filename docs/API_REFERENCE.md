# API reference

Verified **2026-10-09**, source `18b9ec5`. **28 implemented `/api` method/route operations plus public `/`**. This is current code, not a versioned OpenAPI specification. All handlers live in `server/src/controllers/` except health/root. No login/register/reassignment/role-edit API exists in accessible routes.

Local source corrections verified 2026-10-14; deployment remains unverified. See [gap remediation](../operations/gap-remediation/2026-10-14/REPORT.md).

## Common transport/contracts

[client/lib/api.ts](../client/lib/api.ts) uses NEXT_PUBLIC_API_URL, default `http://localhost:5000/api`, 30-second timeout, bearer Supabase session token, withCredentials and no-cache headers. Routes mount in [server/src/index.ts](../server/src/index.ts). Business routes require [protect](../server/src/middleware/authMiddleware.ts): 401 missing/invalid token or missing profile. Role gates give 403; controller checks can reject after a gate passes. DB operations use service-role access (RLS bypass); scopes and exceptions are normative **implementation facts** in [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md).

Success is 200 unless row says 201. Most controller failures return 500 `{message:'Server Error'}`; some also return error details. Auth middleware returns `{message}`, R denial additionally includes `{debug:{role,dept,required}}`. Validation failures give 400 `{message,errors:[{field,message}]}`. IDs are not generally UUID-validated; `.single()` fetch errors are often returned as 404. Unknown routes have no custom JSON 404 handler.

- **Profile** (`mapProfile`): id, name, email, role, title, department, team, position, responsibleDepartments, hoursApproved, tasksCompleted, avatar, warnings, isTest, isHighboard. No points/level field.
- **Task list row:** id, title, description, status, department, team, targetPosition, deadline, scoreValue, taskHours, resourcesLink, submissionLink, createdAt, taskGroupId, assignedTo `{id,name,email}`, assignedBy `{id,name}` (joins can be null).
- **Hour list row:** id, user `{id,name,role,department}`, userId, amount, description, status, createdAt. Not date/taskId/approver.
- **Raw row:** DB snake_case fields, unlike list/profile shapes. Tasks and hour mutations commonly return these; current consumers usually refetch instead of merging.

Permission shorthand here: **R** = authorize with per-route roles; **H** = authorizeHROnly; **Admin** = IT Head or super_admin; **I/F** = resource/list test partition, all fully defined in matrix. No shorthand implies live secure RLS.

## Authentication

Router: [authRoutes.ts](../server/src/routes/authRoutes.ts). Handler/business logic: [authController.ts](../server/src/controllers/authController.ts).

| Method/path → handler | Inputs / validation | Success / errors | Access / DB / consumers |
| --- | --- | --- | --- |
| GET `/api/auth/me` → getMe | No params/body | Profile; 404 if handler lacks user (normally protect returns 401 earlier) | Authenticated self; already-fetched request profile; LoginForm, overview, profile, Users, unused cache refresh utility |
| POST `/api/auth/change-password` → changePassword | newPassword required, length >=6. currentPassword is ignored; newPassword must be a string; no maximum check | `{message:'Password changed successfully',success:true}`; 400 missing/non-string/short; 500 `{message:'Server error during password change',error}` | Any authenticated profile self; Auth admin updateUserById; ChangePasswordForm; unused profile Server Action sends no bearer and would receive 401 |

Login/visitor entry uses Supabase Auth directly; recovery page calls Auth `updateUser`, not these API endpoints.

## Tasks

Router: [taskRoutes.ts](../server/src/routes/taskRoutes.ts). All service/business logic: [taskController.ts](../server/src/controllers/taskController.ts). Consumers: [tasks page](../client/app/dashboard/tasks/page.tsx), [Departments](../client/app/dashboard/departments/page.tsx), [task hook](../client/hooks/useTaskNotifications.ts).

| Method/path → handler | Inputs / validation | Success / important errors | Auth/scope / DB / consumer |
| --- | --- | --- | --- |
| POST `/api/tasks` → createTask | createTaskSchema: description 10..1000; title optional 3..100; resourcesLink optional max10 each string min3; deadline optional ISO datetime; taskHours number 0..100; team optional string; targetPosition Member/Team Leader/Both default Both | 201 raw task array; 400 invalid input, missing caller dept, no eligible members; 403 R; 500 DB | protect + R(HR, Head, Vice Head, super_admin), controller denies view-only GP/VP/CO; same-dept other Member/HR recipients + team/position/F. profiles SELECT, tasks INSERT. Tasks create form. Validated resourcesLink/deadline are persisted |
| GET `/api/tasks` → getTasks | Optional view; only exact `responsible` changes HR Member scope | Task list array, dedup by assignee/group/title/description and status priority; legacy ungrouped content dedup remains; 500 DB | protect + role-specific query + F; tasks SELECT with profile joins. Tasks/hook, Departments with responsible view |
| PUT `/api/tasks/:id` → updateTask | id; updateTaskSchema optional status enum Pending/Submitted/Completed/Rejected; optional submissionLink max5 strings min3. Empty object accepted; submitTaskSchema min-one-link is unused | Raw updated task; 404 task, 403 I or nonowner submission/links/Submitted→Pending, 400 invalid schema; 500 | protect, I; GP/VP/CO view-only (including personal work), Member administrative review denied; Head/Vice Head scoped, HR Head HR-only; submission/link changes and personal recall require assignee. Other reviewer roles and deadline/state-machine behavior unchanged. tasks/profiles/hour_logs SELECT/write; Tasks updateStatus; no strict transition machine |
| PUT `/api/tasks/:id/edit` → editTask | id; optional title, description, resourcesLink, deadline, taskHours, team, applyToAll (default true). Only taskHours numeric conversion 0..100 checked. `applyToAll === false` means single | Raw anchor task; 404 task; 403 I/authority; 400 reward range; 500 with detail, possible partial profile/log edits | protect + view-only denial + scoped Head/Vice Head (HR Head HR-only) or preserved creator/super_admin/responsible TL predicates. Task/group update, completed reward/log sync, profile updates. Tasks/Departments |
| DELETE `/api/tasks/:id` → deleteTask | id, no body | `{message:'Task deleted successfully'}`; 404, 403 I/authority, 500 | protect + view-only denial + scoped Head/Vice Head (HR Head HR-only) or preserved creator/responsible TL predicates; **no blanket super_admin grant**. All group siblings or single; reverse completed counts/time, delete linked logs and tasks. Tasks/Departments |

Rewards parse task_hours as HR pseudo-decimal to minutes; point reward rounds minutes/60*10. Leaving Completed reverses stats/log. Reentering Completed uses task_id + user_id lookup to reduce duplicate reward logs, but no unique constraint or transaction guarantees idempotency under concurrency. Editing group rewards computes each sibling delta from its own old reward, including title-only edits. See [KNOWN_ISSUES](KNOWN_ISSUES.md).

## Time

Router: [hourRoutes.ts](../server/src/routes/hourRoutes.ts). Business logic: [hourController.ts](../server/src/controllers/hourController.ts). Current consumer: [HoursPage](../client/app/dashboard/hours/page.tsx).

| Method/path → handler | Inputs / validation | Success / errors | Auth/scope / database |
| --- | --- | --- | --- |
| POST `/api/hours` → submitHours | createHourLogSchema: amount numeric -120000..120000 nonzero; description 3..500; minutes optional integer 0..59 default0. Controller additionally reads raw date/targetUserId, rounds amount; minutes unused | 201 raw log; 400 middleware validation or amount rounding to zero minutes; 403 target I/HR/CO/TL scope; 500 FK/precision/other failure | protect only at route. Self or qualifying target grant; self autoapproval rules differ; profile SELECT/update then hour log INSERT. Negative self submissions not separately gated; unauthorized target silently becomes self-log |
| GET `/api/hours` → getHours | Optional department, ignored for most role-scoped branches | Hour list array with user join; 500 | protect + role/profile query scope + F; profile IDs then hour_logs SELECT. HR prefix/title/responsibility differ by role |
| PUT `/api/hours/:id` → updateHourStatus | id + status Pending/Approved/Rejected, checked in controller | Raw updated log; 404, 403 Directors/I/Member/responsibility, 500 DB enum/type | protect + broad R including Member/Directors, then controller. Approved entry adds totals; Approved→Rejected/Pending subtracts the old reward. profiles/log SELECT/update |
| DELETE `/api/hours/:id` → deleteHourLog | id | `{message:'Hour log deleted successfully'}`; 404, 403 controller/route/I, 500 | R(HR, GP, VP, Head, Vice Head, super_admin) then role/dept check; I enforced; no additional target scope, super_admin outside HR denied. Approved totals reverse, log DELETE |
| POST `/api/hours/recalculate/sync` → recalculateUserHours | userId required; no UUID schema | `{message,totalHours,tasksCompleted,totalPoints}`; totalHours is **minutes**. 400 missing; 404 target; 403 I/role; 500 | Same R then role HR/GP/VP or HR Head/Vice Head; target profile and I checked, no additional dept/ownership rule. Sum Approved logs, count Completed tasks/add score_value to hour points, update profile. super_admin/HR Members normally controller-denied |

Validation middleware stores parsed result in `req.validatedBody`; submitHours reads `req.body`, so schema defaults/stripping do not define all fields actually consumed. Amount limits exceed repository NUMERIC(6,2) precision. SQL trigger may independently recompute totals; live activation N.

Post-reset local correction (2026-10-19): hour submission returns its existing 500 error envelope before log insertion if target-profile lookup or target/own balance update fails. Successful 201 bodies and calculations remain unchanged; the separate balance and log writes are not atomic.

## Users, warnings and history

Router: [userRoutes.ts](../server/src/routes/userRoutes.ts). Business logic: [userController.ts](../server/src/controllers/userController.ts). Main consumers: [UsersPage](../client/app/dashboard/users/page.tsx), [Departments](../client/app/dashboard/departments/page.tsx), [profile](../client/app/dashboard/profile/page.tsx), [warnings insights](../client/app/dashboard/admin/warnings/page.tsx), [history modal](../client/components/modals/MemberHistoryModal.tsx), [leaderboard](../client/app/dashboard/leaderboard/page.tsx).

| Method/path → handler | Inputs / validation | Success / important errors | Access / DB / consumer |
| --- | --- | --- | --- |
| GET `/api/users` → getUsers | No query filters honored | Profile array sorted by display role order/name; 500 | protect + role/email/title/responsibility scope + F; excludes super_admin targets. profiles SELECT '*' then mapProfile **including warnings**; Squad/Departments/hour selector |
| POST `/api/users` → createUser | createUserSchema: name3..50, email valid @enactus.com 5..100, password6..50, required role (eight roles, excluding super_admin); optional dept enum, team<=50, position Member/TL default Member, responsibleDepartments array (no General), title<=100 | 201 `{id,name,email,role}`; 400 duplicate email/schema; 403 H/recruitment dept; 500 Auth/profile error detail (partial creation possible) | protect + H + validatedBody; controller target dept/responsibility, no target-role ceiling. Auth admin create with confirmed email → profile upsert → task copy. Users form |
| DELETE `/api/users/:id` → deleteUser | id | `{message:'User removed'}`; 404, 403 H/I/permission, 500 | H then broad controller dept/role; no CO/TL target-scope restriction. Auth admin delete; schema cascades. Squad delete |
| PUT `/api/users/avatar` → updateAvatar | avatar required, may be null; no MIME/type/size schema | Profile; 400 missing avatar, 500 | protect, self ID; profiles.avatar UPDATE. Profile upload/remove |
| DELETE `/api/users/avatar` → updateAvatar | Same body requirement as PUT; request with no avatar gets400 | Same Profile/errors | Same handler; no current client DELETE consumer |
| GET `/api/users/leaderboard` → getLeaderboard | No params | `{topUsers:[{id,name,department,hoursApproved}],currentUserRank:number|null}`; X-Cache HIT/MISS; 500 with detail | protect, F, Member + not highboard + dept nonnull; profiles sorted minutes DESC, top5; real-user ranking-data 15s cache with caller rank computed per request. Leaderboard |
| GET `/api/users/warnings-insights` → getWarningsInsights | No params | `[{id,name,department,warningCount,warnings}]` with >0 warnings, descending count; 403 R,500 | R(HR,GP,VP,Head,Vice Head,super_admin), F, non-HR Heads dept restriction only. profiles SELECT; Warnings page |
| POST `/api/users/:id/warning` → addWarning | id, optional raw reason (default violation label); no schema | `{message,warnings}`; 404 target; 400 non-Member target; 403 H/CO/HR-head/I;500 | H + controller; profiles SELECT then JSONB array replacement. Users warning dialog |
| DELETE `/api/users/:id/warning/:index` → deleteWarning | id; safe nonnegative integer index; malformed/out-of-range400 | `{message,warnings}`;404/403/400/500 | H + same scope, no target Member-only check; removes matching array position, no issuer ownership. Users dialog |
| GET `/api/users/:id/history` → getMemberHistory | id; null/undefined literal/missing rejected400; no UUID schema | `{profile:Profile,logs:[{id,amount,description,status,date}],tasks:[{id,title,status,deadline,createdAt}]}`;404 profile,403 I/non-HR Head scope,500 | R(HR,GP,VP,both Directors,Head,Vice Head,super_admin); other admitted callers any profile in I. profiles/logs/tasks SELECT. Departments modal |

Recruitment copies distinct title/description missions from the creator partition and matching department/team/position. It carries score/resources/task_hours/target position; group identity and source deadline remain omitted. Reusing expired deadlines for fresh Pending assignments needs a separate policy decision. Query/copy errors return the existing 500 envelope; Auth/profile creation may already have completed. Schema and live effect details: [DATABASE_SUPABASE](DATABASE_SUPABASE.md).

## Administration

All global administration operations below additionally reject test profiles in both router and controller. Real-profile super_admin/IT Head authority, routes, requests and successful response shapes remain unchanged.

Ticket 3 (2026-10-15): cleanup count/enumeration/Auth/table SDK errors return the existing 500 envelope instead of a false successful response. Counts still describe the pre-operation snapshot, and partial deletion is possible; this endpoint is not the season-reset procedure. Hour status also returns its existing 500 if the prerequisite profile read or reward write fails, before changing the log status. No route/request/success-shape changes.

Router: [adminRoutes.ts](../server/src/routes/adminRoutes.ts) `authorizeAdmin`; handlers: [adminController.ts](../server/src/controllers/adminController.ts). Every endpoint uses protect + Admin and repeats Admin in handler. **General President alone is denied.** No active frontend calls found; [AdminPage](../client/app/dashboard/admin/page.tsx) redirects to dashboard.

| Method/path → handler | Input | Success / errors | Operations |
| --- | --- | --- | --- |
| GET `/api/admin/stats` → getSystemStats | None | `{timestamp,database:{provider,status},data:{users:{total,test},tasks:{total,pending,completed,test},hourLogs:{total,pending,test}},backup:{exists,lastBackup,totalBackups,totalBackupSizeMB},health:{checks,overall,status}}`;403/500 | Counts profiles/tasks/logs; “total” counts real partition, “test” separate. Local backup-prefixed filesystem metadata; query errors not individually checked |
| POST `/api/admin/cleanup-test-data` → cleanupTestData | None | `{success,message,before:{users,tasks,hourLogs},timestamp}`;403/500 | Deletes test Auth users and test tasks/logs; SDK errors checked; reported counts are from before, with no transaction or post-delete count verification |
| POST `/api/admin/trigger-backup` → triggerBackup | None | `{success,message,timestamp,tip}`;403/500 | Informational Supabase/pg_dump guidance only; **no backup created**, no configured scheduled job |
| POST `/api/admin/fix-task-approval-logs` → fixTaskApprovalLogs | query dryRun; only exact string `false` is live | No matched issues: `{success,message,buggedCount:0}`. Otherwise `{success,mode,buggedCount,affectedUsers,preview,timestamp,instructions?}`; live also profileFixes/errors?;403/500 | Select Approved description-suffixed logs; match task by title+assignee; compare raw reward vs parsed minutes; default preview, live updates logs then increments profiles. All partitions; optional trigger can affect reimbursement |

Preview row fields: logId,userId,userName,taskTitle,rawTaskHours,loggedAmount,correctMinutes,difference. Live profileFixes: userId,name,reimbursed,hoursBefore,hoursAfter. Do not call these mutations for documentation validation.

## Public runtime endpoints

Handler: [health.ts](../server/src/routes/health.ts), [src/index.ts](../server/src/index.ts). No Auth/role requirement.

| Method/path | Success | Errors/operations |
| --- | --- | --- |
| GET `/` | Text `Enactus Portal API Running (Supabase)` | No DB query |
| GET `/api/health` | `{status:'ok',database:{provider,connected:true},timestamp,uptime}` | profiles id SELECT limit1;500 `{status:'error',database:{connected:false,error},timestamp}` |
| GET `/api/health/warm` | `{status:'warmed',duration,provider}` | profiles id SELECT limit1; resolved or thrown Supabase error500 `{status:'failed',error}` |

Public OPTIONS handled by wrapper/Express with204 before protected handlers. HTTP PATCH is allowed by CORS but no implemented PATCH route was found. Consumers, change impact and testing: [CODEBASE_MAP](CODEBASE_MAP.md), [DEVELOPMENT_GUIDE](DEVELOPMENT_GUIDE.md).
