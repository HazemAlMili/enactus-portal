# Feature map

Source-verified **2026-10-09** (`18b9ec5`). All major accessible business subsystems below were traced through routes, handlers, query operations and consumers. “Verified” means source implementation, not production runtime. Exact navigation and likely impact: [CODEBASE_MAP](CODEBASE_MAP.md). Permissions are centralized in [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md), with exceptions preserved here by reference.

Local source corrections verified 2026-10-14; deployment remains unverified. See [gap remediation](../operations/gap-remediation/2026-10-14/REPORT.md).

## Identity, entry, recovery and shell

**Purpose/workflow:** user logs in, receives profile, enters dashboard; visitor button logs into a real account; logout clears Auth session and local state. Profile/self-password/recovery flows manage identity. Frontend: [LoginForm](../client/components/auth/LoginForm.tsx), [proxy](../client/proxy.ts), [DashboardLayout](../client/app/dashboard/layout.tsx), [Sidebar](../client/components/layout/Sidebar.tsx), [reset page](../client/app/reset-password/page.tsx). Auth controller getMe/mapProfile/changePassword and browser createClient connect Auth identity to profiles.

**Rules/scope:** Auth UUID is authority; profile is reloaded per API; page state is cached. Domain/length checks are local login constraints, not a backend login endpoint. Recovery requires hosted valid session; dashboard layout rebuilds a missing/invalid profile cache through authenticated /auth/me after recovery. Password change is self but does not verify current password. Login submits the exact entered password; the visitor retains its fixed demo flow. Server bootstrap credentials/history and stale snapshots remain documented risks; redirects retain cookie changes. Dependencies: every feature, API interceptor, notifications, role nav. No separate local demo simulation exists.

```mermaid
sequenceDiagram
    participant User
    participant Form as LoginForm
    participant Auth as Supabase Auth
    participant API as Express protect / getMe
    participant DB as profiles via service role
    User->>Form: Sign in or visitor entry
    Form->>Auth: signInWithPassword
    Auth-->>Form: Session or error
    Form->>API: GET /api/auth/me + bearer
    API->>Auth: getUser(token)
    API->>DB: SELECT profile by identity UUID
    DB-->>API: Role/dept/position/title/flags
    API-->>Form: mapProfile result
    Form->>Form: Save sessionStorage.user
    Form-->>User: Dashboard navigation
```

## Overview, gamification and notifications

**Purpose/workflow:** [Dashboard](../client/app/dashboard/page.tsx) shows fresh personal totals, Member warnings/completed counts and level. It loads cached profile then GET auth/me; `hoursEquivalent=floor(minutes/60)`, Member level=floor(hoursEquivalent/10)+1, leadership display99+. No DB level attribute is used.

**Dependencies/rules:** task/hour writes populate profile totals; warnings populate JSONB. [useTaskNotifications](../client/hooks/useTaskNotifications.ts) polls GET tasks30s for Members, counts Pending/Rejected and newer Pending tasks, saves last check and once-per-session toast flag. Sidebar/overview/Tasks instantiate separate pollers. No push/Realtime service. API failure retains overview snapshot or logs poll error; stale role state remains possible. Permission: own profile and role-dependent task list rows.

## Missions: assignment, execution, review, recall

**Purpose/workflow:** leader fills mission form; `createTask` validates and queries other Member/HR recipients in caller department, optionally team/target position and test partition, inserts one task each with group UUID. [TasksPage/TaskItem](../client/app/dashboard/tasks/page.tsx) show individual Member tasks or grouped leadership missions, status counts, incoming submissions, deployments/overdue/history. Assignee submits links; reviewer marks Completed/Rejected; assignee can recall Submitted to Pending.

**Backend/data:** [taskController](../server/src/controllers/taskController.ts) create/get/update handle profiles/tasks/hour_logs. getTasks role query + dedup prioritizes Completed>Rejected>Submitted>Pending. UI grouping uses group ID, computes group status, and keeps distinct Mission groups while legacy ungrouped content dedup remains. Completed transition converts pseudo-decimal task_hours to minutes, updates profile totals/count/points and task-linked Approved log; leaving Completed removes reward/log. On 2026-10-19 the owner approved local integration of `apply_task_status_atomic`: updateTask makes one service-role RPC after the existing checks, with a locked expected-task snapshot. The [final reviewed package](../operations/gap32-final/2026-10-19/10-install.proposal.sql) includes the original status behavior plus shared aggregate locking and atomic edit/delete. Profile/log/task writes, aggregate triggers and FK actions roll back together. **These functions are not applied to production; the local backend requires them and fails closed if absent.** No unique reward constraint was added.

**Rules/access/errors:** Head/Vice Head review in authorized departments; both HR Head/Vice review HR only, while HR Head alone observes all departments. HR role/Directors cannot Approve/Reject; their legacy Reopen is preserved. Other edit/delete/creator/TL rules are unchanged. GP/VP/HR Coordinator are view-only, including their own assignments (explicit owner decision). Member, including HR Team Leader with Member role, cannot administratively review/reset; personal submission/withdrawal remain for non-view-only assignees. No new self-review prohibition or reviewer hierarchy for other roles. Coordinator read scope is title-first, responsibility-array fallback; other HR Members retain historical responsible-view reads. TaskItem deadline lock applies to Pending; backend deadline/state-machine behavior is unchanged. Create description10..1000/reward0..100; deadline/resources persist. Errors400/403/404/500 retain existing shapes. A stale locked snapshot or RPC failure returns500 without a legacy-write fallback. A preexisting Approved log on a non-completed Mission requires explicit reconciliation rather than incrementing again; ambiguous transport loss after commit requires a fresh read, not assumed rollback. Dependencies: hours, ranks, overview/profile, Departments, recruitment copies, aggregate trigger, time parser.

## Mission detail/reward editing and group deletion

**Workflow:** task cards or Departments edit details/reward; `applyToAll` defaults true and updates group siblings; false handles one assignee. Completed reward edits update linked log and manually adjust profile totals; title changes update log descriptions. Delete rolls back completed siblings then deletes group (or ungrouped single assignment).

**Implementation:** TaskItem/TasksPage and Departments edit/delete call controller editTask/deleteTask. Every sibling passes authorization/partition checks before one trusted service-role RPC (`apply_task_edit_atomic` / `apply_task_delete_atomic`); groups have no parent table. Locked expected snapshots reject stale scope/state. Owner-approved view-only and Head scope checks apply; other creator/TL predicates are retained. Delete still has no blanket super_admin grant. Local integration and locking changes were explicitly approved; production installation is separately gated. Consult the Mission matrix and [isolated evidence](../operations/gap32-final/2026-10-19/REPORT.md).

**Rules/errors/dependencies:** only reward range validated on edit; link/deadline types can reach DB unvalidated and fail the whole transaction; completed sibling differences use each sibling old reward. Existing minute conversion, negative-half point rounding, title/log metadata and zero-reward behavior are preserved. Deletion removes matching completed rewards, keeps unrelated logs and existing FK SET NULL behavior, and adds no manual point reversal. Tasks/logs are locked before the shared transaction mutex and profiles; aggregate writers use the same mutex to prevent cross-profile department/squad lost totals. Errors retain existing response shapes; transport loss after commit requires reconciliation, not blind retry. Effects span history/ranking/squad totals. Do not edit only UI reward input without tracing both time implementations.

## Time grants, deductions, approval and synchronization

**Purpose/workflow:** [HoursPage](../client/app/dashboard/hours/page.tsx) lets selected management/HR profiles search Member targets, enter pseudo-decimal time, grant/deduct, approve/delete logs, or recalculate totals. API also permits self-log for every authenticated profile though ordinary Member page is hidden. Input parse occurs on browser; POST amount is signed total minutes, controller rounds it.

**Backend/data:** [hourController](../server/src/controllers/hourController.ts) submitHours/getHours/updateHourStatus/deleteHourLog/recalculateUserHours. Submission chooses self or qualifying target; target grants Approved, certain HR/Board self logs Approved, otherwise Pending. Creation/status/deletion call the owner-approved local `mutate_hour_log_atomic` after the existing permission checks, committing log/profile/trigger effects together; list selects joined owners by role/department/title/responsibility/F. Recalc sums Approved logs and Completed task counts/scores; optional trigger instead computes hour-only points.

**Access/rules/errors:** exact target HR restriction, CO/TL branches, Director read-only status guard, delete/recalc partition enforcement and existing super_admin controller exceptions are matrix time rows. Negative self logs accepted; unauthorized target falls back self. Inputs rounding to zero are rejected; the original ±120000 validation is additionally bounded by actual storage: rounded integer minutes must fit ±9999 (`numeric(6,2)`, freshly READ ONLY verified). Controller ignores optional minutes default. Invalid body/status400, missing log/recalc target404, permission/isolation403, DB500. Pending/Approved/Rejected validated in controller; leaving Approved reverses its reward. UI shows Approve only, no Reject handler. Dependencies: mission rewards, rankings/levels, member history, optional aggregate functions. Mission and independent-hour writers share the approved aggregate mutex. Recalc retains its separate formula/implementation; no points-policy unification is implied. Production RPC installation remains pending.

```mermaid
sequenceDiagram
    participant HR as User / HoursPage
    participant API as protect + submitHours
    participant DB as Supabase admin
    HR->>HR: Parse pseudo-decimal; apply deduction sign
    HR->>API: POST /api/hours amount/description/targetUserId
    API->>API: Validate body; resolve self or grant predicate
    opt Qualifying target
        API->>DB: Fetch target; check isolation/dept exceptions
    end
    API->>DB: Atomic RPC: profile delta and INSERT hour log
    Note over DB: Existing trigger recalculates totals in the same transaction
    DB-->>API: Raw row / error
    API-->>HR: 201 or failure
    HR->>API: Refetch filtered hour list
```

## Squad, recruitment and removal

**Purpose/workflow:** [UsersPage](../client/app/dashboard/users/page.tsx) requests `GET /users?view=squad` for scoped Member profiles with is_highboard=false, filters name/dept/team and sorts by approved time. Heads/Vice Heads retain their department; GP/VP retain all; the approved HR Head organizational observation exception remains. Other consumers keep the default profile list. Empty/filtered rosters show NO MEMBERS FOUND. Recruit form gathers role/dept/team/position/title/responsibilities, constructs @enactus.com identity and title presets, then POST users. Delete removes Auth identity and related data via schema cascades.

**Backend/data:** user controller getUsers maps full selected profiles, excluding super_admin targets; roleOrder is presentation sorting. createUser validates parsed body, checks recruitment dept, duplicate email, creates confirmed Auth identity and upserts profile; then copies unique department templates in the creator partition with matching team/position, preserving reward/target position. The locally approved stabilization now freezes those templates first, reserves a service-only recruitment journal, creates a banned Auth identity with a stable UUID, and finalizes profile/all copies in one checked RPC before activation. Auth remains a separate system; retry reconciles journal/UUID rather than deleting accounts. Copies still omit group identity and source deadline, retaining fresh-assignment availability until deadline policy is established. deleteUser requires H+I but broad permission OR means CO/TL can remove out-of-responsibility targets by ID.

**Access/rules/errors/dependencies:** H+controller matrix rows, server accepts any of eight schema target roles regardless of UI disabled role selector; no existing-role editor. Required name/domain/password and TL title/array fields differ in client/server enforcement. Duplicate/schema400, target404, H/scope/I403, Auth/profile500; Auth creation remains external to PostgreSQL; the public finalization is atomic and recoverable, with optional X-Recruitment-Operation for the same intent. Failed finalization leaves a banned skeleton. Existing role/department predicates remain unchanged. Depends on Auth/profile trigger, mission copy/group UI, hour selector, department/history, cascade rules and flags. Exact source symbols: [CODEBASE_MAP](CODEBASE_MAP.md).

```mermaid
sequenceDiagram
    participant Recruiter as UsersPage
    participant API as H + createUser
    participant Auth as Auth admin
    participant DB as PostgreSQL via admin
    Recruiter->>API: POST /api/users validated identity/role/dept
    API->>API: H + recruitment department checks
    API->>DB: Duplicate profile email query
    API->>Auth: Create confirmed identity
    Note over Auth,DB: Repository trigger may insert skeleton profile
    API->>DB: Upsert requested profile and caller test flag
    API->>DB: SELECT same-partition department templates
    API->>DB: INSERT copied per-member tasks
    Note over API,DB: No transaction; copy errors not surfaced
    API-->>Recruiter: Minimal identity response
    Recruiter->>API: Refetch roster
```

## Departments and member history

2026-10-19 local browser correction: the already-visible Head/Vice Head Missions tab now renders its authorized returned cards. The contradictory `!isHead` render guard was removed; query scopes, backend checks and view-only management controls are unchanged. [Current QA evidence](../operations/full-system-e2e-qa/2026-10-19/REPORT.md).

**Workflow:** Departments members tab groups Member profiles by department/team and approved hours; missions tab groups responsible-view tasks by group/dept, offers detail edit/delete. User selects a member to open history standing/impact/missions tabs. Local department locks/filter lists differ by role; UI says guilds but no org membership entity.

**Implementation/data:** DepartmentsPage fetches GET users and GET tasks?view=responsible; group computations are React useMemo. [MemberHistoryModal](../client/components/modals/MemberHistoryModal.tsx) GET users/:id/history combines mapped profile + all target logs + all target tasks. Neither queries SQL departments/squads. Exact list/history access is matrix read table; Directors and HR Members may request broader history than their roster scope; super_admin API granted but missing from canViewHistory UI unless dept HR.

**Rules/errors/dependencies:** history invalid literal400, missing target404, I/non-HR Head dept403, DB500; modal shows error/retry. Departments fetch failures logged; local canManage shows edit/delete for Directors often denied backend. resourcesLink string-vs-array mismatch affects edit/display. Depends on user list, missions, rewards/time/warnings, and permission predicates.

## Warnings and disciplinary summary

**Workflow:** Squad warning dialog appends reason/date/issuer or removes index; overview shows own Member warning list. [WarningsInsightsPage](../client/app/dashboard/admin/warnings/page.tsx) shows counts and warning thresholds (watch/under review/critical). History shows same warnings plus a derived warnings*50 “Points Lost” label.

**Backend/data:** addWarning/deleteWarning replace `profiles.warnings` JSONB array after H/controller/CO/HR-head checks; getWarningsInsights selects warned Member rows in F with non-HR Head dept restriction. No actual point deduction, formal approval/escalation state or persistent warning audit table. Warning updates now compare the prior JSONB value: append re-reads/rechecks up to five times on conflict; deletion returns409 on a stale array so a shifted index cannot remove another warning. Success bodies and warning/point rules are unchanged.

**Access/errors/dependencies:** matrix warning rows document target Member requirement only for adding, symmetric test-partition restriction, missing TL responsibility scope, safe integer index bounds and list/history exposure. Default reason when absent, no schema.404 target,400 target type/index,403 scope/gate,500 query. Summary fetch failure becomes empty UI after console log; sidebar is role-only and page lacks local role check. Depends on profile mapping/privacy, roster, history and overview.

## Profile, avatar and password

**Workflow:** [ProfilePage](../client/app/dashboard/profile/page.tsx) GET auth/me, displays role/position/time/level, uploads4MB-max data URL or removes avatar using PUT null. `updateAvatar` updates own profile.avatar text then mapProfile; no external upload/storage. [ChangePasswordForm](../client/components/ChangePasswordForm.tsx) posts new/current after local checks, displays notification and redirects.

**Scope/errors/dependencies:** any authenticated identity may update self avatar/password; backend only requires avatar field and new-password length, current password ignored.400 missing/short,500 Auth/DB; profile401/403 clears cached profile and redirects. Session avatar copied locally; other role/total data may stay cached. Unused Server Action lacks token. Depends on Auth, mapProfile/types/session snapshot, root shell and time display; recovery is a distinct direct Auth flow.

## Leaderboard

**Purpose/workflow:** [LeaderboardPage](../client/app/dashboard/leaderboard/page.tsx) displays top five Member profiles sorted approved minutes and caller rank. `getLeaderboard` excludes highboard/null-dept profiles and separates test partition; all roles may read.

**State/rules/errors:** real-user ranking data cached15 seconds globally; caller rank is computed separately on every response. Initial fetch and retry both accept the object response and legacy array. Empty/error/retry states implemented;500 DB error. Depends on profile total writes/time formatting/cache behavior; no dept rank restriction in current query.

## Administration, runtime health and manual maintenance

**Purpose/implementation:** [adminController](../server/src/controllers/adminController.ts) exposes system counts/local backup metadata, test cleanup, backup guidance, and task-minute repair. Backend only IT Head/super_admin. [AdminPage](../client/app/dashboard/admin/page.tsx) redirects, so this is API capability without active dashboard UI. Backup endpoint provides information, no job or dump. Cleanup removes Auth test accounts + flagged tasks/logs; count/error checking incomplete. Repair is default preview, live query flag performs global mutations and can interact with optional aggregate trigger.

[health](../server/src/routes/health.ts) anonymous ping/warm use privileged profiles query; root text doesn't query DB. Manual scripts for admin sync/verification/conversion/repair are inventoried in [BACKEND](BACKEND.md), with risks in [KNOWN_ISSUES](KNOWN_ISSUES.md). None is automatic/background. No production/admin/database operations were run in this audit. Runtime/env/scripts: [DEVELOPMENT_GUIDE](DEVELOPMENT_GUIDE.md).
