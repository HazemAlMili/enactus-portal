# Project overview

Repository-verified on **2026-10-09** (`18b9ec5`). The chapter identification “Enactus CIC Zayed” is stated in the preserved [root README](../README.md); application metadata describes a chapter management system in [root layout](../client/app/layout.tsx).

## Implemented capabilities

| Capability | Source entry point | Analysis |
| --- | --- | --- |
| Login, visitor entry, logout, recovery/password change | [LoginForm](../client/components/auth/LoginForm.tsx), [authController](../server/src/controllers/authController.ts) | Verified source flows; hosted Auth behavior unverified |
| Overview/levels/personal warnings | [dashboard](../client/app/dashboard/page.tsx) | Verified display calculations |
| Per-member missions, group views, submissions, recall, review, edits/deletion | [tasks page](../client/app/dashboard/tasks/page.tsx), [taskController](../server/src/controllers/taskController.ts) | Verified; authorization/state gaps documented |
| Time submission/grants/deductions, approval, deletion/synchronization | [hours page](../client/app/dashboard/hours/page.tsx), [hourController](../server/src/controllers/hourController.ts) | Verified; UI/API access differs |
| Squad list, recruitment, user deletion | [users page](../client/app/dashboard/users/page.tsx), [userController](../server/src/controllers/userController.ts) | Verified Auth/profile/task workflow |
| Department/team member and mission views | [departments page](../client/app/dashboard/departments/page.tsx) | Verified aggregation in React |
| Warnings and disciplinary summary | [warnings page](../client/app/dashboard/admin/warnings/page.tsx), `addWarning`, `deleteWarning`, `getWarningsInsights` | Verified; warnings are profile JSONB |
| Member history tabs | [MemberHistoryModal](../client/components/modals/MemberHistoryModal.tsx), `getMemberHistory` | Verified combined profile/log/task response |
| Profile/avatar | [profile page](../client/app/dashboard/profile/page.tsx), `updateAvatar` | Verified base64-in-profile storage |
| Top-five leaderboard/current rank | [leaderboard](../client/app/dashboard/leaderboard/page.tsx), `getLeaderboard` | Verified query/cache; current-rank cache issue |
| System stats/test cleanup/backup guidance/time repair | [adminController](../server/src/controllers/adminController.ts) | API implemented; active admin UI absent |

Detailed rules, dependencies, failures, and sequences: [FEATURE_MAP](FEATURE_MAP.md). Navigation: [CODEBASE_MAP](CODEBASE_MAP.md).

## Business/data concepts

- **Profile:** one row per Auth identity with one role, department, optional team/title, position, responsible departments, approved time, completed task count, points, avatar, warnings, and test/highboard flags.
- **Department:** enum: General, IT, HR, PM, PR, FR, Logistics, Organization, Marketing, Multi-Media, Presentation. UI recruitment usually excludes General. This is one chapter data model; no organization/tenant table was found.
- **Team/squad:** a free-text `profiles.team` / `tasks.team` subgroup. UI presets include IT Frontend/UI/UX, Multi-Media Graphics/Photography, Presentation Presentation/Script Writing. Optional SQL squad aggregates group by team + department, without membership FKs.
- **Mission/task:** assigned to one profile and created by another; group UUID ties copies together. Status enum Pending/Submitted/Completed/Rejected. Target position affects initial assignment.
- **Time log:** signed minute amount, description, status, owner, optional approver/task reference. Approved totals support standings/ranking.
- **Warnings:** JSON array on profiles containing reason/date/issuer; no separate approval/escalation/disciplinary record table.
- **Highboard/test:** stored flags, not additional roles. Leaderboard excludes highboard and selects Members. Test flag is a query/check convention with known incomplete enforcement.

The roles, positions, title conventions and actual scope rules are catalogued in [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md). UI grouping/sorting and gamified levels do not confer permission inheritance.

## Scope boundaries

No implemented project portfolio, meetings, attendance, file-upload bucket, messaging, scheduled processing, dynamic role editor, or multiorganization memberships were found. The repository is the complete accessible local source boundary, not evidence that no other chapter services exist. Live Supabase state, visitor profile, historical migrations, backups, deployment settings, and product intent remain unverified.
