# Project memory

Source baseline **2026-10-09 / `18b9ec5`**, not a new audit. Entry: AGENTS → this memory → [CODEBASE_MAP](CODEBASE_MAP.md). Then classify actual impact, inspect mapped source/dependencies, and open additional docs only for unanswered questions or wider implications. Apply AGENTS' sufficiency check before each additional read; permission-sensitive work still requires relevant matrix sections and applicable enforcement verification.

## Mental model

Chapter member/task/time/warning/ranking management. **Missions = tasks; guilds = departments; squad = roster/team view; agents/players = users**, not additional entities.

Independent `client/` (Next.js 16.2.4 App Router, React 19.2.0, TypeScript/Tailwind 3) and `server/` (Express 5.2.1, TypeScript/Zod/Supabase SDK); root Zod package is not a workspace. `@/` means client root. Local React state + NotificationProvider; business logic in controllers, no separate service/ORM tier. [Architecture details](ARCHITECTURE.md).

**Flow:** direct browser Supabase Auth → `/auth/me` cached profile; proxy refreshes cookies. Axios bearer → `protect` verifies identity/reloads profiles → route/controller predicates → **service-role DB queries bypass RLS** → response/refetch. UI snapshot can remain stale. Member task polling is 30 seconds; no current Realtime, browser business-table queries, queue or cron.

| Module | Responsibility / key relationships |
| --- | --- |
| Identity/shell | Login/logout/profile/avatar/password/recovery; visitor entry is a real account, not a sandbox |
| Missions/recruitment | One task per assignee; `task_group_id` links siblings. Recruitment creates Auth/profile and copies department tasks |
| Time/ranking | Signed minute logs and task rewards change profile totals/counts; ranking uses minutes, display levels grant no permissions |
| Departments/warnings/history | Views group profiles/tasks locally; warnings are profile JSONB; history combines profile/logs/tasks; displayed warning penalty does not deduct points |
| Admin | Backend maintenance exists; admin page redirects, backup endpoint is guidance only |

Tables: profiles/tasks/hour_logs; optional SQL squads/departments aggregates are not read by current controllers. [Workflows](FEATURE_MAP.md).

## Authorization and constraints

One profile role: General President, Vice President, Operation Director, Creative Director, HR, Head, Vice Head, Member, super_admin. guest is UI-only; Team Leader is a position; `HR Coordinator - <department>` is a title. HR role/department/title/responsibility are distinct; ownership/state/is_test also matter. No multirole/permission store, dynamic inheritance, organization membership or role-change API was found. List/write/UI/SQL scopes differ; email/super_admin middleware shortcuts do not bypass all controllers. Protected work requires relevant [matrix](ROLE_PERMISSION_MATRIX.md) roles/action scopes and current enforcement verification; use [security](AUTH_AND_SECURITY.md) for additional boundary questions, including director scopes.

- `hour_logs.amount` / `profiles.hours_approved` = minutes; `tasks.task_hours` = pseudo-decimal hours (`1.30` → 90 minutes, `1.5` → 110). Inspect both [time utilities](CODEBASE_MAP.md#shared-navigation).
- Lists generally camelCase, mutations raw snake_case; mapProfile omits points. Writes are nontransactional; optional trigger/controller point formulas differ. Reward edits affect logs/profiles/ranks/history/aggregates.
- Test isolation/credentials/policies have known gaps: [KNOWN_ISSUES](KNOWN_ISSUES.md). Manual SQL order, live schema/grants/triggers/Auth/visitor/deployment/backups remain unverified; [database reference](DATABASE_SUPABASE.md) is repository evidence.
- Existing Jest is smoke coverage, not role/reward validation; [development guide](DEVELOPMENT_GUIDE.md) holds commands/results.

Update memory only for material architecture/business-model changes; detailed rules stay in their dedicated references.
