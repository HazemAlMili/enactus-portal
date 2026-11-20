# Database and Supabase

2026-11-20 local recovery: [canonical install manifest](../server/migrations/manifest.json) and [bootstrap/incremental runbook](../server/migrations/README.md) now pin the complete application SQL chain. Fresh-stack tests match all72production column names/types/nullability from a read-only snapshot; Supabase's managed `rls_auto_enable` helper is not copied into standalone fixtures or removed from production. Current production has the old13public routines; two local lifecycle trigger functions are separate uninstalled dependencies. Exact cache data reconciliation remains a distinct unapproved production proposal. [Final schema evidence](../operations/stability-recovery/2026-11-19/SCHEMA_RESULT.md).

Local counter recovery2026-11-20: `server/migrations/20261120-aggregate-lifecycle/` adds profile OLD/NEW membership maintenance and statement-level coordination with the existing aggregate mutex. The owner separately approved the narrowly pinned postgres-owned SECURITY DEFINER sync trigger for Auth FK cascades; lock trigger remains invoker, clients get no EXECUTE/DML.15real-service cases and6scoped-repair SQL fixture cases pass. Existing minutes/points/Member-only cache conventions and original routines remain. Reconciliation of the three stale production cache UUIDs is a separately unapproved proposal, not executed. [Package and exact scope](../server/migrations/20261120-aggregate-lifecycle/README.md).

Local recovery2026-11-20: `server/migrations/20261119-pr-fr/` is the reviewed local PR-FR migration proposal, not a production installation.001commits the Enum prerequisite separately;002preserves Auth/profile identities, all immutable journal fields and legacy department/squad UUIDs, avoids unique-name renames, deduplicates responsibilities, maps exact Coordinator titles and reconciles only affected department/squad counters from Member profiles. Unfinished legacy recruitment or ambiguous Head scopes abort the data transaction. Fifteen real PostgreSQL fixture cases pass, including rollback/idempotence and unchanged security/constraints; Auth here is a controlled table fixture, not real-provider E2E. Local base SQL retains historical Enum labels but canonical seeds use PR-FR. No production migration/counter repair has occurred. [Runbook](../server/migrations/20261119-pr-fr/README.md).

Read-only revalidation **2026-10-14**: current production policies match the earlier operational catalog. Fifteen transaction-local authenticated SELECT simulations (Member, super_admin profile, test HR; five public tables) all returned **42P17** from recursive profile policies. See [RLS evidence](../operations/gap-remediation/2026-10-14/rls-results.json). Express service-role queries bypass these policies; direct authenticated business-table access fails in the tested contexts. No policies, grants, functions, triggers, structures or production data were modified. Other database definitions below remain repository evidence unless separately verified; numeric precision was subsequently inspected by the 2026-10-19/20 master ticket (see below).

**Repository SQL/source verified 2026-10-09 (`18b9ec5`); live schema, grants, policies, triggers, data and script application order are unverified.** No database queries, migrations or data repairs were executed for this documentation audit.

## Evidence and client boundaries

2026-10-19 [full-system QA](../operations/full-system-e2e-qa/2026-10-19/REPORT.md) used a disposable reconstruction of the saved catalog, not a fresh production catalog. It reproduced independent Hour Log partial writes, the accepted amount/storage mismatch, partial onboarding and concurrent warning loss. No production schema/RLS/grant change was made; the reconstruction's synthesized legacy ACLs do not establish current production privileges.

| Evidence | Meaning |
| --- | --- |
| [supabase-schema.sql](../server/scripts/supabase-schema.sql) | Base enums, tables, indexes, RLS and creation/timestamp triggers; manual SQL script, not migration-history proof |
| [add-task-id-to-hour-logs.sql](../server/scripts/add-task-id-to-hour-logs.sql) | Conditional task_id FK addition, index, description/user/completed-task backfill; base schema already includes task_id/index |
| [aggregate_sync_trigger.sql](../server/scripts/aggregate_sync_trigger.sql) | Optional squads/departments, aggregate functions, log trigger and seeds |
| [rls-member-history.sql](../server/scripts/rls-member-history.sql) | Replaces broad task/log SELECT policies with role/self policies |
| [super-admin.sql](../server/scripts/super-admin.sql) | Enum addition and replacement super_admin policies plus named authorized SELECT policies; overlaps history patch |
| [getSupabaseAdmin](../server/src/lib/supabaseAdmin.ts) | Singleton with SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY; no session persistence/auto-refresh; bypasses RLS |
| [browser createClient](../client/lib/supabase.ts) / [proxy](../client/proxy.ts) | Anon/public-key SSR clients used for Auth/session; no current business-table queries |

Auth UUID links to profile UUID. Backend Auth `getUser(token)` verifies identity; profile role/department fields determine application access. Auth metadata during recruitment contains name/role, but `handle_new_user` reads name only; the subsequent controller upsert assigns requested profile role.

## Enums

| Type | Values |
| --- | --- |
| user_role | General President, Vice President, Operation Director, Creative Director, HR, Head, Vice Head, Member, super_admin |
| user_department | General, IT, HR, PM, PR, FR, Logistics, Organization, Marketing, Multi-Media, Presentation |
| user_position | Member, Team Leader |
| task_target_position | Member, Team Leader, Both |
| task_status | Pending, Submitted, Completed, Rejected |
| hour_status | Pending, Approved, Rejected |

`guest`/`HR Coordinator` are not enum values. Role/title/responsibility details: [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md).

## Base tables: repository-verified columns

`?` below means SQL nullable; omitted NOT NULL means nullable even with a default. All timestamps are TIMESTAMPTZ. No additional hidden/live columns are assumed.

### public.profiles

| Columns | SQL type/default/constraint | Application meaning |
| --- | --- | --- |
| id | UUID PK, FK auth.users(id), ON DELETE CASCADE | One profile per identity |
| name, email | TEXT NOT NULL; email UNIQUE | Name and login/contact identity |
| role | user_role NOT NULL DEFAULT Member | Single role |
| title?, department?, team? | TEXT / user_department / TEXT | Job/responsibility convention, dept, free-text subgroup |
| position?, responsible_departments? | user_position DEFAULT Member; user_department[] DEFAULT empty | Position + HR responsibility modifier |
| hours_approved, tasks_completed, points | NUMERIC(8,2) / INTEGER / NUMERIC(10,2), NOT NULL DEFAULT 0 | Approved **minutes**, completed task count, points |
| avatar?, warnings? | TEXT; JSONB DEFAULT [] | Base64/data URL text; array of reason/date/issuer objects |
| is_test, is_highboard | BOOLEAN NOT NULL DEFAULT false | App partition and ranking exclusion flags |
| created_at?, updated_at? | DEFAULT NOW() | Lifecycle timestamps |

Indexes: department+role, dept+team+role, role, team, approved hours DESC, points DESC, is_test+role, and leaderboard role+is_test+hours DESC. No role/permission/membership join tables or column-level policy separation appear in SQL.

### public.tasks

| Columns | SQL type/default/constraint | Application meaning |
| --- | --- | --- |
| id | UUID PK DEFAULT gen_random_uuid() | One assignment row |
| title?, description | TEXT DEFAULT General Task; TEXT NOT NULL | Mission identity/briefing |
| assigned_to?, assigned_by? | UUID FK profiles; assignee DELETE CASCADE, creator DELETE SET NULL | Ownership/creator predicates; nullable joins |
| deadline?, department?, team? | TIMESTAMPTZ / user_department / TEXT | Optional deadline/scope fields |
| target_position? | task_target_position DEFAULT Both | Initial recipient-position filter |
| status | task_status NOT NULL DEFAULT Pending | Status; DB enum is not transition authorization |
| score_value?, resources_link?, submission_link? | INTEGER DEFAULT 50; TEXT[] DEFAULT empty; TEXT[] DEFAULT empty | Legacy/default points field and link arrays |
| task_hours?, task_group_id? | NUMERIC(5,2) DEFAULT 0; UUID | **Pseudo-decimal hours currently**, logical group with no parent/group table or FK |
| is_test | BOOLEAN NOT NULL DEFAULT false | Partition flag |
| created_at?, updated_at? | DEFAULT NOW() | Lifecycle timestamps |

Indexes: assignee+status, department+status, created_at DESC, creator+status, group+status, test flag, assignee+test+status. No unique constraint on assignee+mission/group or legal-transition constraint. Join selections rely on Supabase/PostgREST inferred FK names; deployed FK naming is N.

### public.hour_logs

| Columns | SQL type/default/constraint | Application meaning |
| --- | --- | --- |
| id | UUID PK DEFAULT gen_random_uuid() | Log identifier |
| user_id | UUID NOT NULL FK profiles, DELETE CASCADE | Owner |
| amount, description | NUMERIC(6,2) NOT NULL; TEXT NOT NULL | Signed total **minutes**; brief |
| status | hour_status NOT NULL DEFAULT Pending | Pending/Approved/Rejected |
| date?, approved_by?, task_id? | TIMESTAMPTZ DEFAULT NOW(); UUID FK profiles DELETE SET NULL; UUID FK tasks DELETE SET NULL | Activity date, approver, optional reward parent |
| is_test | BOOLEAN NOT NULL DEFAULT false | Partition flag |
| created_at?, updated_at? | DEFAULT NOW() | Record timestamps |

Indexes: owner+status, status+created_at DESC, created_at DESC, owner+test+status, task_id. `task_id` is not unique; application `maybeSingle` lookup is not a DB uniqueness guarantee. NUMERIC(6,2) supports magnitude below 10,000; API allows up to 120,000 minutes, so valid API amounts may overflow repository column precision. Profiles NUMERIC(8,2) has its own accumulated-total ceiling.

## Optional aggregate tables and relationships

Defined only in [aggregate_sync_trigger.sql](../server/scripts/aggregate_sync_trigger.sql):

| Table | Columns/constraints | Relationship confidence |
| --- | --- | --- |
| squads | UUID PK; name TEXT NOT NULL; department user_department NOT NULL; total_hours NUMERIC(10,2) NOT NULL DEFAULT 0; member_count INTEGER NOT NULL DEFAULT 0; updated_at DEFAULT NOW(); UNIQUE(name, department); department index | Aggregate by profile.team + department, **no FK/membership table** |
| departments | UUID PK; name user_department NOT NULL UNIQUE; total_hours NUMERIC(10,2) NOT NULL DEFAULT 0; member_count INTEGER NOT NULL DEFAULT 0; updated_at DEFAULT NOW() | Aggregate by profile.department enum, **no FK from profiles** |

Current controllers/pages do not query these aggregate tables. Departments page groups returned profiles/tasks locally. “Squad” UI is not evidence of a database membership model.

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : "id FK, cascade"
    PROFILES o|--o{ TASKS : "assigned_to, cascade"
    PROFILES o|--o{ TASKS : "assigned_by, set null"
    PROFILES ||--o{ HOUR_LOGS : "user_id, cascade"
    PROFILES o|--o{ HOUR_LOGS : "approved_by, set null"
    TASKS o|--o{ HOUR_LOGS : "task_id, set null"
    AUTH_USERS { uuid id PK }
    PROFILES { uuid id PK string role string department string team string position string title string_array responsible_departments numeric hours_approved jsonb warnings boolean is_test }
    TASKS { uuid id PK uuid assigned_to FK uuid assigned_by FK uuid task_group_id numeric task_hours string status boolean is_test }
    HOUR_LOGS { uuid id PK uuid user_id FK uuid approved_by FK uuid task_id FK numeric amount string status boolean is_test }
```

Diagram represents repository FKs only. squads/departments are deliberately outside FK diagram because their relationships are aggregate conventions, not constraints. A profile is optional relative to Auth because SQL alone does not prove trigger deployment.

## Functions/triggers, not assumed live

| SQL symbol / trigger | Behavior | Evidence/limitations |
| --- | --- | --- |
| handle_new_user / on_auth_user_created | SECURITY DEFINER, search_path public; inserts minimal profile id/name/email after Auth INSERT, ignores conflicts | Base schema; role defaults Member; no custom Auth hook found |
| set_updated_at / set_profiles_updated_at, set_tasks_updated_at, set_hour_logs_updated_at | BEFORE UPDATE updates timestamp | Base schema; no timestamp update triggers defined for aggregates (functions explicitly set updated_at) |
| sync_hour_log_aggregates / on_hour_log_change | AFTER INSERT/UPDATE/DELETE; sum Approved log amounts for affected user; recompute profile time/points, upsert Member-only squad/dept totals | Aggregate script; handles changed user_id through helper; no tasks_completed update |
| sync_single_user_aggregates(p_user_id) | Recalculate same profile + current team/dept aggregates | SECURITY DEFINER helper; no client `.rpc()` consumer, explicit EXECUTE grants/revocations not in repo |
| apply_task_status_atomic (local integration only, 2026-10-19) | One locked status/submission/reward/log transaction, including existing aggregate triggers; unchanged pseudo-decimal minutes and point formulas | New SECURITY INVOKER RPC, EXECUTE only service_role. Original status behavior retained; [final package](../operations/gap32-final/2026-10-19/10-install.proposal.sql) adds log-row locks and the shared transaction mutex. **Not present/applied in production** |
| apply_task_edit_atomic / apply_task_delete_atomic (local integration only, 2026-10-19) | One transaction per checked single/group operation, including rewards, logs, aggregate triggers and FK actions. Stale snapshot/group aborts. Existing deletion point semantics retained | SECURITY INVOKER, fixed search_path, service_role EXECUTE only; no browser RPC access. Owner approved local integration of the [final package](../operations/gap32-final/2026-10-19/10-install.proposal.sql), not production installation |

The final local GAP-32 package adds `pg_advisory_xact_lock(20261019,32)` to the two existing aggregate functions above, preserving their definitions otherwise, ownership, search_path, SECURITY DEFINER and ACLs. Mission RPC lock order is sorted task rows, sorted affected log rows, shared mutex, sorted profiles. Real isolated concurrency tests reproduced profile225 versus department/squad180 minutes before the correction and consistent225 afterward. No table/column/constraint/policy/trigger-definition or existing grant changes. Installation and definitions-only rollback are isolated-tested; production application remains separately authorized and pending.

Aggregate points = rounded `(approvedMinutes / 60) * 10` to two decimals, clamped >=0. Historically manual controller/recalculation paths used integer points and score_value; the approved local atomic package and P2 recalculation now consistently use the existing fractional hours-only trigger formula. Production still needs separate installation. Trigger on logs does not independently refresh aggregates when profiles move team/department, flags change, or count-only members are added/deleted. Seeds aggregate all Member profiles without is_test filtering; optional totals mix partitions. Legacy script repeatability is partial: table/function/trigger creation is guarded/replaced, but policy CREATE names can already exist.

## RLS policy inventory

Base script enables RLS for three main tables. All shown policies are for `authenticated`; no anon application policy or grants audit is available.

| Resource | Base SQL | Additional script evidence |
| --- | --- | --- |
| profiles | `profiles_select_authenticated`: SELECT true; `profiles_update_own`: own row or profile role super_admin USING/WITH CHECK; `profiles_super_admin_all`: role subquery | super-admin script replaces ALL policy with EXISTS; broad SELECT remains; no column privilege restrictions supplied |
| tasks | SELECT/INSERT/UPDATE/DELETE `*_authenticated` true; super_admin ALL | history patch drops broad SELECT and creates own-assignee OR eight privileged-role SELECT; super-admin script creates same named authorized SELECT without dropping broad SELECT |
| hour_logs | SELECT/INSERT/UPDATE true; super_admin ALL (no ordinary base DELETE) | history patch drops broad SELECT and creates own-owner OR eight privileged-role SELECT; super-admin script replaces same named policy without dropping broad SELECT |
| squads / departments | SELECT true; super_admin ALL | Aggregate script only |

The privileged SELECT list is super_admin, HR, GP, VP, both Directors, Head, Vice Head. It has no department, title/responsibility, test partition or highboard restrictions. Policies referencing profiles from profiles policies may cause recursion; live policy/grant testing is required. Own-row UPDATE does not itself restrict sensitive columns such as role/is_test/warnings. These are **repository risks**, not confirmed deployed exploits.

Multiple permissive policies combine by OR; adding a narrow policy does not negate retained broad access. Running `rls-member-history.sql` after a script that already created `*_select_authorized` may collide, since it only drops the old broad name. Base schema is not an idempotent migration runner. See [AUTH_AND_SECURITY](AUTH_AND_SECURITY.md) and [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md) for plane distinctions.

## Operation map and units

| Operation | Tables/services |
| --- | --- |
| protect / getMe / lists / leaderboard | Auth getUser + profiles; mapProfile filters output keys, not warning content by role |
| createUser | Auth admin create → profile upsert → department mission copies |
| deleteUser / cleanupTestData | Auth admin delete → schema cascades; cleanup also deletes flagged tasks/logs |
| createTask / getTasks | profiles recipient query → task INSERT; task SELECT + assignee/creator joins |
| updateTask / editTask / deleteTask | tasks + linked hour_logs + profile total/count changes; optional aggregate trigger |
| submit/update/delete hours, recalculate | hour_logs + profiles; recalculate also SELECT Completed tasks |
| warnings/avatar | profiles JSONB/TEXT updates |
| admin stats/repair | profiles/tasks/hour_logs counts or repair; filesystem backup metadata |

Client hours `"1.30"` → 90 minutes → log amount/profile aggregate; tasks taskHours `1.30` → stored pseudo-decimal → server parser at completion → 90-minute log. `1.5` is 1h50, not 1h30; converting numbers loses trailing zero formatting but current parser restores one-digit tens. Types/constraints are numeric, not integer storage declarations. Never convert all task_hours as though already minutes. Links are TEXT[]; some UI edit paths pass/render strings instead.

No views, explicit permission tables, buckets/storage policies, Realtime subscriptions, custom client RPC calls, scheduled DB jobs, extensions configuration or complete Supabase project config were found. SQL default gen_random_uuid() presumes availability; deployed extension state is N. Live verification would require read-only schema/grant/policy/trigger/function catalogs and deployed Auth configuration, without exposing credentials or running scripts.

## Master stabilization — local approvals, 2026-10-19/20

The new [master evidence](../operations/master-stabilization-e2e/2026-10-19/MASTER_REPORT.md) includes a fresh production **READ ONLY** catalog: numeric(6,2) log amounts, all five business-table RLS flags enabled,16 policies, current routine/default ACL metadata, six Auth/profile records and zero tasks/logs. No production write occurred. Browser grants/default grants remain broad in production; the aggregate SECURITY DEFINER helper is executable there by browser roles. The new RPCs/journal are absent from that production inventory.

Separately approved **local-only** additions: `mutate_hour_log_atomic(text,jsonb,jsonb)`; `recruitment_operations` service-only journal plus `reserve_recruitment_operation`/`finalize_recruitment_operation`; `repair_task_hour_logs_atomic(jsonb)`. All new RPCs use SECURITY INVOKER, fixed search_path and explicit browser EXECUTE revocation. Existing Mission/aggregate mutex(20261019,32) coordinates hour/repair/public recruitment finalization. No existing table column or enum change. Auth ban/create/unban remains outside SQL, reconciled by a predetermined UUID/admin app-metadata marker and journal lease. No password/token/hash is stored in the journal.

2026-10-24 P3 supersedes the earlier local ACL-only containment: business-table policies are nonrecursive false policies; browser public function/sequence/DDL access and future postgres-owned public grants are revoked. Service-role privileges/Auth remain. P2 adds service-only SECURITY INVOKER `recalculate_hours_atomic(uuid)` with the established advisory lock(20261019,32), profile row lock, existing aggregate helper and actual completion count. Canonical points follow the existing trigger: round(approvedMinutes/6,2), clamped nonnegative, without score_value. API raw-minute return remains signed. Exact SQL and approvals are in `operations/final-master-stabilization/2026-10-24/`. These dependencies are installed in a disposable local fixture only; production requires separately authorized SQL before dependent backend release.
