# Codebase map

20November observer login continuation: [observerSession](../client/lib/observerSession.ts): verifyObserverSession validates Auth.getUser against protected /auth/me and the expected UUID/email/current super_admin role. [LoginForm](../client/components/auth/LoginForm.tsx) uses it for an existing same-account session and rechecks before continuing. Ordinary/first login still requires a password.

2026-11-20 recovery navigation: [schema/dependency manifest](../server/migrations/manifest.json), [fresh versus incremental runbook](../server/migrations/README.md), [SQL stack test](../server/migrations/test-schema-stack.cjs). Authorization helpers: `server/src/lib/observerAuthorization.ts`, `hrRecruitmentPolicy.ts`, `departments.ts`; safe diagnostics:`errorDiagnostics.ts`. Browser presentation helpers:`client/lib/hrIdentity.ts`, `departments.ts`, `apiError.ts`. [Local recovery reports](../operations/stability-recovery/2026-11-19/BASELINE_AND_PLAN.md).

Navigation baseline **2026-10-09 / `18b9ec5`**, not a new audit. Search aliases, select a row, classify actual impact, then inspect mapped source/dependencies first. Documentation links are optional question routes, not a list to load. Use AGENTS' sufficiency check before each additional file; expand for new risks/dependencies without a file-count limit. Impact hints are not exhaustive. API paths omit `/api`; family names resolve to exact routers/controllers below (no separate services).

Business calls: [Axios](../client/lib/api.ts) → [protect/authorize/authorizeHROnly](../server/src/middleware/authMiddleware.ts) → [service-role client](../server/src/lib/supabaseAdmin.ts), bypassing RLS. Protected work requires relevant matrix roles/read/action scopes and applicable backend/SQL verification; UI guards separately. FRONTEND, BACKEND, FEATURE_MAP, API_REFERENCE and AUTH_AND_SECURITY are not all required merely because a feature spans those layers.

## Feature lookup

| Feature / UI terminology / route | Frontend entry / useful symbols | Backend family, data, selective references |
| --- | --- | --- |
| Login / visitor / demo `/` | [Home](../client/app/page.tsx), [LoginForm](../client/components/auth/LoginForm.tsx): handleLogin/handleGuestLogin; [Auth client](../client/lib/supabase.ts) | Direct Auth + Auth `/auth/me`; profiles/session; [identity](FEATURE_MAP.md#identity-entry-recovery-and-shell), [sessions](AUTH_AND_SECURITY.md#identity-and-sessions) |
| Shell / logout / Overview `/dashboard` | [layout](../client/app/dashboard/layout.tsx), [Sidebar](../client/components/layout/Sidebar.tsx): handleLogout; [proxy](../client/proxy.ts), [Dashboard](../client/app/dashboard/page.tsx): fetchUserData | Auth + task polling; profiles; [state](FRONTEND.md#layout-and-shared-state), [UI rules](ROLE_PERMISSION_MATRIX.md#frontend-navigation-versus-authorization) |
| **Missions / Tasks / assignment / submission / review / recall / rewards** `/dashboard/tasks` | [TasksPage/TaskItem](../client/app/dashboard/tasks/page.tsx): handleCreateTask, processedTasks, updateStatus, handleEditTask/handleDeleteTask, canCreate/canEditDelete | Tasks `/tasks`, `/:id`, `/:id/edit`; profiles/tasks/hour_logs. [Workflow](FEATURE_MAP.md#missions-assignment-execution-review-recall), [edits](FEATURE_MAP.md#mission-detailreward-editing-and-group-deletion), [API](API_REFERENCE.md#tasks), [reads], [mission writes] |
| Hours / Time Log / Impact / grants / deductions `/dashboard/hours` | [HoursPage](../client/app/dashboard/hours/page.tsx): handleSubmit/handleApprove/handleDelete/handleRecalculate, canGrant | Hours `/hours`, `/:id`, `/recalculate/sync`; logs/profiles/tasks. [Workflow](FEATURE_MAP.md#time-grants-deductions-approval-and-synchronization), [API](API_REFERENCE.md#time), [reads], [time writes] |
| Squad / members / recruitment / agents `/dashboard/users` | [UsersPage](../client/app/dashboard/users/page.tsx): fetchUsers, handleCreate/confirmDelete, formData/SUB_TEAMS | Users `/users?view=squad` (members only), `/:id`; Auth/profiles/copied tasks. [Workflow](FEATURE_MAP.md#squad-recruitment-and-removal), [reads], [member writes] |
| Departments / guilds / teams / MISSIONS tab `/dashboard/departments` | [DepartmentsPage](../client/app/dashboard/departments/page.tsx): groupedUsers/groupedTasks, handleEditTask/confirmDelete, canManage/canViewHistory | Users `/users`; Tasks `/tasks?view=responsible`, edit/delete; profiles/tasks, not SQL aggregates. [Workflow](FEATURE_MAP.md#departments-and-member-history), [reads], [mission writes] |
| Member history / standing / impact / missions | [MemberHistoryModal](../client/components/modals/MemberHistoryModal.tsx): fetchHistory, opened by Departments | Users GET `/users/:id/history`; profiles/logs/tasks. [Workflow](FEATURE_MAP.md#departments-and-member-history), [reads], [user API] |
| Warnings / disciplinary insights `/dashboard/admin/warnings` | Squad issueWarning/deleteWarning; [WarningsInsightsPage](../client/app/dashboard/admin/warnings/page.tsx): fetchInsights | Users warning/insights handlers; profiles.warnings; overview/history consumers. [Workflow](FEATURE_MAP.md#warnings-and-disciplinary-summary), [reads], [member writes], [user API] |
| Identity / avatar `/dashboard/profile` | [ProfilePage](../client/app/dashboard/profile/page.tsx): handleImageUpload/handleDeleteAvatar | Auth getMe + Users updateAvatar; own profiles.avatar text, no bucket. [Workflow](FEATURE_MAP.md#profile-avatar-and-password), [member writes] |
| Password `/dashboard/change-password`; recovery `/reset-password` | [password page](../client/app/dashboard/change-password/page.tsx), [ChangePasswordForm](../client/components/ChangePasswordForm.tsx), [reset page](../client/app/reset-password/page.tsx); [unused Server Action](../client/app/dashboard/profile/actions.ts) | Auth changePassword; recovery direct Auth updateUser. [Auth API](API_REFERENCE.md#authentication), [member writes] |
| Leaderboard / rankings / levels `/dashboard/leaderboard` | [LeaderboardPage/LeaderboardRow](../client/app/dashboard/leaderboard/page.tsx) | Users getLeaderboard; Member minutes/partition/cache. [Workflow](FEATURE_MAP.md#leaderboard), [reads], [user API] |
| Admin / maintenance `/dashboard/admin`; health | [AdminPage](../client/app/dashboard/admin/page.tsx) redirects; no active API consumer | Admin + public health; Auth/profiles/tasks/logs/filesystem. [Workflow](FEATURE_MAP.md#administration-runtime-health-and-manual-maintenance), [admin API](API_REFERENCE.md#administration), [member writes] |

[reads]: ROLE_PERMISSION_MATRIX.md#read-permissions-role--resource--scope
[mission writes]: ROLE_PERMISSION_MATRIX.md#mission-mutation-permissions
[time writes]: ROLE_PERMISSION_MATRIX.md#time-mutation-permissions
[member writes]: ROLE_PERMISSION_MATRIX.md#member-warning-identity-and-admin-mutations
[user API]: API_REFERENCE.md#users-warnings-and-history

## Backend entries

All handlers are in the linked controller; detailed contracts stay in API_REFERENCE.

| Family / mount | Router → controller / symbols |
| --- | --- |
| Auth `/api/auth` | [authRoutes](../server/src/routes/authRoutes.ts) → [authController](../server/src/controllers/authController.ts): getMe/changePassword/mapProfile |
| Tasks `/api/tasks` | [taskRoutes](../server/src/routes/taskRoutes.ts) → [taskController](../server/src/controllers/taskController.ts): createTask/getTasks/updateTask/editTask/deleteTask |
| Hours `/api/hours` | [hourRoutes](../server/src/routes/hourRoutes.ts) → [hourController](../server/src/controllers/hourController.ts): submitHours/getHours/updateHourStatus/deleteHourLog/recalculateUserHours |
| Users `/api/users` | [userRoutes](../server/src/routes/userRoutes.ts) → [userController](../server/src/controllers/userController.ts): getUsers/createUser/deleteUser/getLeaderboard/updateAvatar/addWarning/deleteWarning/getWarningsInsights/getMemberHistory |
| Admin `/api/admin` | [adminRoutes](../server/src/routes/adminRoutes.ts): authorizeAdmin → [adminController](../server/src/controllers/adminController.ts): getSystemStats/cleanupTestData/triggerBackup/fixTaskApprovalLogs |
| Runtime/health | [Express](../server/src/index.ts), [Vercel](../server/api/index.ts), [health](../server/src/routes/health.ts); [middleware](BACKEND.md#initialization-and-middleware), [public API](API_REFERENCE.md#public-runtime-endpoints) |

## Shared navigation

| Dependency | Source / anchors |
| --- | --- |
| Validation/mapping | [validation](../server/src/lib/validation.ts): createTaskSchema/updateTaskSchema/createUserSchema/createHourLogSchema/validate/validationMiddleware; mapProfile in Auth controller |
| Request budgets | [requestLimits](../server/src/lib/requestLimits.ts): coarseRequestLimiter/createRequestLimits; [protect](../server/src/middleware/authMiddleware.ts) marks the verified current profile before authenticatedRequestLimiter; no role/identity cache |
| Observer business boundary | [observerAuthorization](../server/src/lib/observerAuthorization.ts): rejectObserverRequest/rejectObserverMutation; middleware and all business mutation controllers reject super_admin writes, retaining existing own-password self-service. Head IT has no global admin inheritance |
| Time/rewards | [client parser/formatters](../client/lib/timeUtils.ts), [server parser](../server/src/lib/timeUtils.ts): parseHRInputToMinutes, formatMinutesToPseudoDecimal/formatMinutesToDisplay |
| State/notifications/errors | [NotificationProvider/useNotification](../client/components/ui/notification.tsx), [useTaskNotifications](../client/hooks/useTaskNotifications.ts), [missionClassification](../client/lib/missionClassification.ts): overview/Tasks/Sidebar; [apiError](../client/lib/apiError.ts): typed HTTP errors without request headers/config |
| Design | [cn](../client/lib/utils.ts), [components config](../client/components.json), [CSS](../client/app/globals.css), [Tailwind](../client/tailwind.config.ts), [sounds](../client/lib/sounds.ts), [CloudBackground](../client/components/layout/CloudBackground.tsx), [WelcomeScreen](../client/components/layout/WelcomeScreen.tsx); [primitives](FRONTEND.md#shared-components-and-design) |
| Types/dormant | [client types](../client/types/index.ts), [server types](../server/src/types/index.d.ts); [cache](../client/lib/cache.ts), [AnimatedMascot](../client/components/auth/AnimatedMascot.tsx), [UnderDevelopment](../client/components/layout/UnderDevelopment.tsx) have no active baseline callers; [limitations](FRONTEND.md#configuration-and-limitations) |

## SQL and operational entry points

[Schema](../server/scripts/supabase-schema.sql), [task-log FK/backfill](../server/scripts/add-task-id-to-hour-logs.sql), [aggregate trigger](../server/scripts/aggregate_sync_trigger.sql), [history RLS](../server/scripts/rls-member-history.sql), [super-admin policies](../server/scripts/super-admin.sql). [Database reference](DATABASE_SUPABASE.md): repository definitions, not live state.

Manual [account sync](../server/src/scripts/createSuperAdmin.ts), [verification](../server/src/scripts/verify-admin.ts), [minute conversion](../server/src/scripts/migrateHoursToMinutes.ts), [reward repair](../server/src/scripts/fixTaskApprovalLogs.ts); not background jobs or discovery commands. [Caution](DEVELOPMENT_GUIDE.md#privilegedmanual-commands).

## Change-impact routes

Follow the source chain for the requested effect; consult extra explanations only for distinct unresolved questions. If a create gate changes, check recipient scope, read visibility and downstream ownership authority rather than stopping at the route's role list.

| Change | Expand to |
| --- | --- |
| Access/scope | Relevant matrix role/action → middleware/router/controller → UI/Sidebar separately → applicable SQL; list scope does not prove write scope |
| Mission creation authority (e.g. Vice President) | POST taskRoutes gate → authorize exceptions → createTask profile-department recipients/team/position/test partition → getTasks PM versus profile-department visibility → assigned_by creator editTask/deleteTask and group/reward consequences → validation, SQL/client boundary and existing tests. Required matrix sections: [reads] + [mission writes]; other docs only for evidence gaps |
| Assignment/recruitment | createTask/createUser copying → schema/team/position/partition → task grouping/Departments |
| Reward/time | Both parsers → task/hour handlers → optional trigger → profile/overview/rank/history/aggregates + repair scripts |
| Status/recall/deadline | SQL enum → validation/updateTask → both grouping implementations/TaskItem → notification hook |
| Profile/warning/privacy | mapProfile/getUsers/history/insights/writes → roster/selectors/overview/modal → SQL/column grants |
| Transport/runtime/design/moves | Shared auth/API/CORS/UI/config → actual source imports/consumers; update moved paths |

[Smoke tests](../server/src/tests/security.test.ts) exclude the live DB-health test in safe runs. Focused mocked regressions: [hour isolation](../server/src/tests/hour-isolation.test.ts), [recruitment](../server/src/tests/recruitment.test.ts), [Mission integrity/ownership](../server/src/tests/task-integrity.test.ts), [correctness](../server/src/tests/correctness.test.ts), [Auth boundaries](../server/src/tests/auth-boundaries.test.ts); offline frontend handler coverage is in operations/gap-remediation/2026-10-14/frontend-regression.cjs. Choose relevant [validation](DEVELOPMENT_GUIDE.md); consult affected [issues](KNOWN_ISSUES.md) when claims disagree. Update only materially changed map rows.

Current broad QA navigation: [full-system report/coverage](../operations/full-system-e2e-qa/2026-10-19/REPORT.md), local-only runtime/scenarios beside it, and [avatar empty-body regression](../server/src/tests/avatar-body.test.ts). The report separates real isolated integration/browser execution from mocked tests and marks untested/blocked scopes explicitly; it is not production approval.

### Master stabilization implementation

- `server/src/lib/hourAmount.ts`: verified rounded-minute storage boundary shared by schema/controller.
- `server/src/lib/organizationalScope.ts`: owner-approved P1 target scope for account removal, hour mutations/recalculation and private history; action eligibility stays in controllers. `completion-authorization.test.ts` and `organizational-scope.test.ts` cover the new boundary. Approved local recalc/API-only SQL and continuation evidence: `operations/final-master-stabilization/2026-10-24/`.
- `server/src/lib/recruitment.ts`: `recruit` / `RecruitmentFailure`; service-only durable reservation, banned Auth UUID, atomic profile/Mission finalization and identity-preserving retry. Existing controller recruitment authorization remains before this helper.
- `server/src/controllers/hourController.ts`: create/status/delete call `mutate_hour_log_atomic`; `adminController.fixTaskApprovalLogs` live mode calls `repair_task_hour_logs_atomic`.
- `server/src/controllers/userController.ts`: warning JSONB compare-and-set; bounded append retry and stale-index409.
- `server/src/tests/{hour-storage,hour-atomic,warning-concurrency,recruitment-saga}.test.ts`: focused contract/failure regressions. Real database/Auth/SMTP/browser evidence and approved local SQL: `operations/master-stabilization-e2e/2026-10-19/`. Production dependencies are not installed.
- `server/src/tests/final-authorization.test.ts`: final owner-approved review, HR Head projection and Head/Vice/Coordinator recruitment cases. Current evidence and remaining policy maps: `operations/final-master-stabilization/2026-10-20/`; production operations remain separate.
