# Backend

Source-verified **2026-10-09** (`18b9ec5`). Express 5.2.1 + TypeScript + Supabase JS 2.98.0 + Zod 4.2.1 are established by [manifest](../server/package.json)/lockfile. No separate backend repository, model directory, controller service tier or ORM implementation was found.

## Initialization and middleware

[src/index.ts](../server/src/index.ts) configures dotenv, creates app, then installs:

1. Helmet.
2. CORS whitelist: localhost/127.0.0.1 on3000/3001, repository-listed Vercel client/server origins, optional FRONTEND_URL; no-Origin tools allowed.
3. OPTIONS handling and additional CORS headers for accepted origins.
4. No-store/cache-busting headers.
5. express-rate-limit on `/api`: 15 minutes, production100 / other1000, standard headers.
6. JSON/urlencoded parsing with50mb limit.
7. Recursive regex `<script>` stripping for body object string fields (not general HTML/URL sanitation).
8. Auth/task/hour/user/health/admin router mounts, public root text, global500 handler retaining accepted-origin CORS.

Local listen uses PORT or5000 unless VERCEL is set or NODE_ENV test. Importing app with ordinary environment can open a listener. [api/index.ts](../server/api/index.ts) wraps it for Vercel, handles preflight and catches synchronous invocation errors; Express own error handler handles propagated middleware errors. [server/index.ts](../server/index.ts) exports wrapper. [vercel.json](../server/vercel.json) adds build/rewrites/CORS headers. Hosted runtime and configuration are unverified.

## Modules and business logic

| Router / controller | Symbols and responsibility | Dependencies |
| --- | --- | --- |
| [authRoutes](../server/src/routes/authRoutes.ts) / [authController](../server/src/controllers/authController.ts) | getMe, changePassword, mapProfile | Fresh request profile; Auth admin password update; mapProfile shared by user responses |
| [taskRoutes](../server/src/routes/taskRoutes.ts) / [taskController](../server/src/controllers/taskController.ts) | createTask, getTasks, updateTask, editTask, deleteTask | Zod task schemas, randomUUID, time parser, profiles/tasks/hour_logs; rewards and group logic directly in controller |
| [hourRoutes](../server/src/routes/hourRoutes.ts) / [hourController](../server/src/controllers/hourController.ts) | submitHours, getHours, updateHourStatus, deleteHourLog, recalculateUserHours | Hour router validation, role/department predicates; profiles/hour_logs/tasks; totals/deductions |
| [userRoutes](../server/src/routes/userRoutes.ts) / [userController](../server/src/controllers/userController.ts) | getLeaderboard, getUsers, createUser, deleteUser, updateAvatar, addWarning, deleteWarning, getWarningsInsights, getMemberHistory | Auth admin, profile mapping; recruitment/task copies; JSONB warnings; in-process leaderboard cache |
| [adminRoutes](../server/src/routes/adminRoutes.ts) / [adminController](../server/src/controllers/adminController.ts) | authorizeAdmin; getSystemStats, cleanupTestData, triggerBackup, fixTaskApprovalLogs | Repeated IT Head/super_admin predicate; profiles/tasks/logs, Auth deletes, fs/path backup metadata, reward parser |
| [health router](../server/src/routes/health.ts) | Anonymous health and warm checks | Admin client profile ping |

All endpoint inputs, responses, errors, consumers and effective scopes are in [API_REFERENCE](API_REFERENCE.md). Use [CODEBASE_MAP](CODEBASE_MAP.md) for feature-to-symbol navigation.

## Authentication/authorization and validation

[authMiddleware](../server/src/middleware/authMiddleware.ts) validates bearer tokens with Auth then reads profiles. `authorize` expands HR-department callers and special email/super_admin exceptions; `authorizeHROnly` is different; Admin does neither. Controllers contain target/ownership/state conditions and omissions. Effective rules and UI mismatches: [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md), [AUTH_AND_SECURITY](AUTH_AND_SECURITY.md).

[validation.ts](../server/src/lib/validation.ts) exports credentials/login, task links/create/submit/update, user create, hour create and generic parsing/middleware. `createTask`/`updateTask` call validate directly. User create/hour submit routes use middleware setting validatedBody. User create consumes parsed body; hour submit consumes raw body. submitTaskSchema, loginSchema, taskLinkSchema/urlArraySchema are not attached to active submit/login routes. URL validation is string length only. Task detail edits/hour status/warnings/password/avatar/admin inputs use lightweight checks or no schema; do not claim universal Zod protection.

The server type augmentation [index.d.ts](../server/src/types/index.d.ts) references missing legacy `../models/User`; runtime uses `(req as any).user`. skipLibCheck explains why type checking can pass without establishing this declaration's correctness.

## Database, caching, errors, background work

[supabaseAdmin](../server/src/lib/supabaseAdmin.ts) validates required env at module import, creates one admin client on first use, disables autoRefreshToken/persistSession, and bypasses RLS. All business SQL is SDK table operations; no active RPC or transaction wrapper. Multi-write failures can leave partial Auth/profile/task/log changes, and some intermediate SDK errors are ignored. Optional SQL trigger changes aggregate outcomes; [DATABASE_SUPABASE](DATABASE_SUPABASE.md) distinguishes source/live state.

The only business cache is leaderboardCache in user controller (TTL15000ms); it caches currentUserRank together with uniform ranking data, across real callers. Process memory is instance-local and temporary under serverless hosting. Most endpoints send no-store HTTP headers; this does not disable the controller cache.

Controllers use console.log/warn/error; mostly JSON500, with extra raw error details in selected routes. Missing `.single()` targets frequently map all query errors to404. No typed centralized domain-error model, persistent audit trail, monitoring SDK or scheduled worker was found.

Maintenance [createSuperAdmin](../server/src/scripts/createSuperAdmin.ts), [verify-admin](../server/src/scripts/verify-admin.ts), [migrateHoursToMinutes](../server/src/scripts/migrateHoursToMinutes.ts), [fixTaskApprovalLogs](../server/src/scripts/fixTaskApprovalLogs.ts) are manual scripts, not jobs. First script modifies credentials/role; conversion and repair write under live flag. Do not execute during a documentation audit. Admin backup endpoint is guidance only.

## Validation scope

[security.test.ts](../server/src/tests/security.test.ts) contains four smoke tests: public root, header count, unauthenticated profile401, and rate-header check that calls database health. No role, scope, reward, transaction, RLS or feature test suite exists. This audit used only the three offline tests and no-emit TypeScript checks; see [KNOWN_ISSUES](KNOWN_ISSUES.md#coverage-and-verification) for results and [DEVELOPMENT_GUIDE](DEVELOPMENT_GUIDE.md) for commands.
