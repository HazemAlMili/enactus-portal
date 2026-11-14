# Project memory

Source baseline **2026-10-09 / `18b9ec5`**, not a new audit. Entry: AGENTS → this memory → [CODEBASE_MAP](CODEBASE_MAP.md). Then classify actual impact, inspect mapped source/dependencies, and open additional docs only for unanswered questions or wider implications. Apply AGENTS' sufficiency check before each additional read; permission-sensitive work still requires relevant matrix sections and applicable enforcement verification.

## Mental model

Chapter member/task/time/warning/ranking management. **Missions = tasks; guilds = departments; squad = roster/team view; agents/players = users**, not additional entities.

Independent `client/` (Next.js 16.2.4 App Router, React 19.2.0, TypeScript/Tailwind 3) and `server/` (Express 5.2.1, TypeScript/Zod/Supabase SDK); root Zod package is not a workspace. `@/` means client root. Local React state + NotificationProvider; business logic in controllers, no separate service/ORM tier. [Architecture details](ARCHITECTURE.md).

**Flow:** direct browser Supabase Auth → `/auth/me` cached profile; proxy refreshes cookies. Axios bearer → `protect` verifies identity/reloads profiles → route/controller predicates → **service-role DB queries bypass RLS** → response/refetch. UI snapshot can remain stale. Member task polling is 30 seconds; no current Realtime, browser business-table queries, queue or cron.

2026-10-24 production continuation: exact atomic/journal/RLS package installed and verified; protected release6169452 includes member-only Squad and right-side mobile drawer. Owner accepts email-local-part initial passwords with optional change and excludes mail/OTP recovery from launch requirements. Demo button is retained by owner while a separate design is proposed; visitor identity remains absent. Hosted API/Auth/database acceptance49/49passed on3explicitly temporary Members,then exact cleanup restored original records/aggregate values. Launch request-budget correction is separately approved (verified-profile UUID100/15min;anonymous/failed IP budget retained) with in-flight notification deduplication; see operations/public-launch/2026-10-24/ for actual rollout/public-opening status. No public-ready claim should be inferred solely from local tests or a READY build.

Later2026-10-24 actual public opening:747f22a is live on both production projects. After explicit final owner acceptance, only the two temporary testing-IP rules were removed;firewallEnabled and all other actual settings remained unchanged. Post-opening HTTP/API/SQL-security checks PASS;signup remains OFF. Browser visual/second-network checks were not performed in this continuation;retained Demo is still unavailable as disclosed. [Execution and limitations](../operations/public-launch/2026-10-24/PUBLIC_OPENING_RESULT.md). Older local-only/maintenance statements below describe their original stages,not this subsequent release.

2026-10-24 approved local P4: reset-password explicitly imports a verified complete recovery fragment before updateUser, rejects invalid callbacks without old-session fallback, and retains shared SSR PKCE plus existing own-account paths. Real browser reset/subsequent password login and same-UUID Auth audit passed; [current evidence](../operations/final-master-stabilization/2026-10-24/P4_RECOVERY_RESULT.md). Production remained unchanged at that local stage.

Owner scope clarification later2026-10-24: email/OTP password recovery is not wanted for the production release. Recruitment creates confirmed Auth accounts without mail; SMTP,sender-domain setup and real-inbox delivery are not release gates. Existing password-change/session guards remain; no unauthenticated reset or new admin reset permission is implied. [Recorded scope](../operations/production-preflight/2026-10-24/OWNER_SCOPE.json).

| Module | Responsibility / key relationships |
| --- | --- |
| Identity/shell | Login/logout/profile/avatar/password/recovery; visitor entry is a real account, not a sandbox |
| Missions/recruitment | One task per assignee; `task_group_id` links siblings. Recruitment creates Auth/profile and copies department tasks |
| Time/ranking | Signed minute logs and task rewards change profile totals/counts; ranking uses minutes, display levels grant no permissions |
| Departments/warnings/history | Views group profiles/tasks locally; warnings are profile JSONB; history combines profile/logs/tasks; displayed warning penalty does not deduct points |
| Admin | Backend maintenance exists; admin page redirects, backup endpoint is guidance only |

Tables: profiles/tasks/hour_logs; optional SQL squads/departments aggregates are not read by current controllers. [Workflows](FEATURE_MAP.md).

## Authorization and constraints

2026-10-24 approved local continuation: ordinary HR-role/TL recruiters are Member/Member only with existing department rules; `organizationalScope.ts` intersects existing account/hour/private-history eligibility with backend roster scope (HR Head sensitive HR-only). Atomic `recalculate_hours_atomic` preserves fractional hours-only trigger points and shared writer lock. Normal own-password change now verifies currentPassword using a separate disposable session. P3/P3a API-only SQL removes recursive policies and browser grants; future postgres-owned function defaults are restricted globally, without changing existing Auth/extension ACLs or other owners' defaults. Explicit approvals/evidence: `operations/final-master-stabilization/2026-10-24/`. These are local dependencies, not production installation.

One profile role: General President, Vice President, Operation Director, Creative Director, HR, Head, Vice Head, Member, super_admin. guest is UI-only; Team Leader is a position; `HR Coordinator - <department>` is a title. HR role/department/title/responsibility are distinct; ownership/state/is_test also matter. No multirole/permission store, dynamic inheritance, organization membership or role-change API was found. List/write/UI/SQL scopes differ; email/super_admin middleware shortcuts do not bypass all controllers. Protected work requires relevant [matrix](ROLE_PERMISSION_MATRIX.md) roles/action scopes and current enforcement verification; use [security](AUTH_AND_SECURITY.md) for additional boundary questions, including director scopes.

- `hour_logs.amount` / `profiles.hours_approved` = minutes; `tasks.task_hours` = pseudo-decimal hours (`1.30` → 90 minutes, `1.5` → 110). Inspect both [time utilities](CODEBASE_MAP.md#shared-navigation).
- Lists generally camelCase, mutations raw snake_case; mapProfile omits points. Mission status/edit/delete now use owner-approved local atomic RPCs with shared aggregate locking; production installation is pending ([package](../operations/gap32-final/2026-10-19/RUNBOOK.md)). The separately approved local master stabilization also makes independent-hour mutations and administrative legacy repair atomic, and uses a service-only recruitment journal plus banned Auth UUID until public profile/Mission finalization. All new RPCs/journal remain production dependencies not installed there. Recalc and trigger/controller point formulas still differ. Reward edits affect logs/profiles/ranks/history/aggregates.
- Test isolation/credentials/policies have known gaps: [KNOWN_ISSUES](KNOWN_ISSUES.md). A fresh 2026-10-19/20 READ ONLY master catalog verifies current numeric types/RLS/ACL metadata and no new production RPCs; historical application order, visitor and backups remain distinct evidence gaps; [database reference](DATABASE_SUPABASE.md) is repository evidence.
- Existing Jest is smoke coverage, not role/reward validation; [development guide](DEVELOPMENT_GUIDE.md) holds commands/results.

Update memory only for material architecture/business-model changes; detailed rules stay in their dedicated references.

## Owner-confirmed local alignment — 2026-10-20

HR Head (role Head + department HR only) reads all department Missions and the organizational roster in the same test partition. New cross-HR roster rows include id/name/role/department/team/position/title only; private email/warnings/totals/responsibilities are omitted. Cross-HR Mission assignee email is omitted. HR Vice/Coordinator do not inherit global read. HR Head edit/delete/review/reopen/recruit remain HR-only; create uses own HR recipients and rejects a forged foreign department. Existing independent HR administrative API scopes (hours/history/warnings/removal) were not broadened or narrowed. New roster visibility does not expand the Hours grant picker or expose cross-HR history controls.

Approve/Reject is scoped Head/Vice only, plus unchanged super_admin review. Regular HR and both Directors cannot review; their existing Reopen is preserved. Creator status grants no review. HR Head/Vice and Coordinator may recruit ordinary Member/Member only, without Coordinator/TL/responsibility appointments; super_admin retains leadership provisioning. HR-role/TL-only recruiting branches require a separate owner decision. No role enum, session policy, RPC, RLS or grant changed in this alignment.

Evidence: [final master reports](../operations/final-master-stabilization/2026-10-20/MASTER_REPORT.md), [Mission matrix](../operations/final-master-stabilization/2026-10-20/GAP29_MISSION_REVIEW.md), [recruitment matrix](../operations/final-master-stabilization/2026-10-20/GAP31_RECRUITMENT.md), [visibility](../operations/final-master-stabilization/2026-10-20/HR_HEAD_VISIBILITY.md). Older source dates/findings below are historical wherever superseded here. Production remains unchanged.
