# Authentication and security boundaries

Source-verified **2026-10-09**, baseline `18b9ec5`. See [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md) for exact predicates and per-action allow/deny/scope rules. This document records current behavior and risks without changing security.

Local source corrections verified 2026-10-14; deployment remains unverified. See [gap remediation](../operations/gap-remediation/2026-10-14/REPORT.md).

Ticket 3 local correction (2026-10-15): the manual bootstrap script requires an operator-supplied `ENACTUS_BOOTSTRAP_PASSWORD` (at least 6 characters), fails before SDK access if absent/short, and no longer embeds or logs its password. Existing bootstrap identity/role are unchanged. Historical exposure still requires separately authorized production rotation and global session revocation; no account/session changes were performed. RLS cycle removal alone would retain broad direct profile writes, so the isolated draft is not deployment-ready. See [security readiness](../operations/security-readiness/2026-10-15/REPORT.md).

## Identity and sessions

1. [LoginForm.handleLogin](../client/components/auth/LoginForm.tsx) normalizes email and preserves the exact typed password, checks email domain/length locally, and calls browser Supabase Auth `signInWithPassword`. All ordinary/admin logins require their typed password and display the password input; visitor entry keeps its fixed demo credentials. Values are deliberately not reproduced. Live account existence/password state is N.
2. [client/lib/supabase.ts](../client/lib/supabase.ts) uses `createBrowserClient` with public Supabase URL/anon key. [client/proxy.ts](../client/proxy.ts) uses `createServerClient`, exchanges cookie updates, calls getUser, and redirects anonymous dashboard requests. Missing env values return an unguarded continuation. Refresh-token errors attempt cookie clearing; redirect responses copy accumulated cookie cleanup/refresh changes. Hosted cookie/runtime behavior needs verification.
3. Login calls `/api/auth/me`, saving a camelCase profile in sessionStorage. [DashboardLayout](../client/app/dashboard/layout.tsx) uses a valid cached profile or rebuilds missing/invalid cache through authenticated /auth/me; pages/sidebar duplicate role predicates. Browser storage is editable and is not authority.
4. [Axios request interceptor](../client/lib/api.ts) gets the current session access token, adds bearer authorization, no-cache headers and credentials. It has no global 401 handling/response interceptor.
5. [protect](../server/src/middleware/authMiddleware.ts) rejects missing token, calls `supabase.auth.getUser(token)`, loads full profile by Auth UUID, attaches it to req.user, and returns 401 on invalid identity or missing profile. It does not trust browser role values or role metadata. OPTIONS is exempt; CORS middleware generally handles it first.
6. Logout [Sidebar.handleLogout](../client/components/layout/Sidebar.tsx) signs out and clears selected storage keys. Root [Home](../client/app/page.tsx) clears all session/local storage on mount without explicitly signing out Auth cookies.

Role/department changes become visible to backend on the next protected request. Dashboard layout/sidebar hold mount-time profile state; overview/users refresh selected snapshots, so instant UI role refresh/revocation is not established. There is no role-management/revocation endpoint or realtime auth-profile subscription.

## Authorization resolution

`authorize` grants listed roles, super_admin, a special profile-email bypass, and all HR-department callers whenever HR is listed. `authorizeHROnly` has a different set of HR/head/coordinator/team-position rules. Controller checks vary independently. Global Admin routes require a real-profile super_admin or IT Head; test profiles are rejected in both routes and controllers. There is no universal hierarchical permission utility, permission table, tenant membership middleware, or resource scope service. Exact branch order and overlapping CO/TL predicates are important; matrix contains current exceptions.

## End-to-end enforcement traces

| Action | Identity/role → frontend → router/controller → DB → UI |
| --- | --- |
| Mission create/assign | Auth + fresh profile → create controls → protect + R gate + controller rejects view-only GP/VP/CO → existing own-dept recipients/F → service-role grouped inserts. Other HR-department route expansion remains unchanged |
| Mission submit/review | protect + fresh profile + I → GP/VP/CO view-only denial (including personal work); submission/link edits and personal recall require assignee; Member administrative review denied; Head/Vice Head scoped, HR Head HR-only → checked reward/log writes. No new self-review or deadline policy |
| Mission edit/delete | protect + I + view-only denial + scoped Head or preserved creator/TL predicates → check every sibling → checked-ID writes. Existing trusted super_admin edit remains; no new blanket delete grant |
| Time target grant/approval | canGrant and Member selector → protect (+ Zod for submit, R for status) → target/self/dept/I exceptions in hour controller → admin logs/profile mutations → list refetch. Delete/recalculate enforce target isolation; same-partition target scope remains unchanged; controller may deny roles admitted by router |
| Recruitment/role assignment | Recruit UI, disabled role selectors → protect + H + validated body + department checks → Auth admin create + profile upsert + task copy → refresh Squad. Server does not enforce UI target-role ceiling |
| Account deletion | Delete button for each visible profile → protect + H + broad controller permission + I → Auth admin delete/cascades → list refresh. Responsibility scope not enforced; listing scope does not protect a known target ID |
| Warnings | UI role/target controls → protect + H + controller Member/CO/HR-head/symmetric partition checks → profile JSONB write via admin → overview/history/insights. TL UI responsibility is absent from write checks |
| History/insights | Sidebar/Departments visibility → protect + R → I for history / F for insights + non-HR Head department restriction → admin SELECT sensitive profile/log/task data → tabs/counts. HR Member/director history scope broader than list scope |
| Password/avatar | Own identity form → protect → own Auth admin update or profile update → response. Password endpoint ignores currentPassword; reset is direct Auth, governed by hosted session/recovery configuration |
| Admin cleanup/repair | Active admin UI absent → protect + repeated Admin predicate → global admin Auth/DB operations; repair live only with exact dryRun=false. DB RLS does not further limit these operations |

Frontend references: [tasks](../client/app/dashboard/tasks/page.tsx), [hours](../client/app/dashboard/hours/page.tsx), [users](../client/app/dashboard/users/page.tsx), [departments](../client/app/dashboard/departments/page.tsx), [history modal](../client/components/modals/MemberHistoryModal.tsx). Backend exact symbols and routes: [API_REFERENCE](API_REFERENCE.md).

## Service-role and direct database planes

All accessible application controllers use [getSupabaseAdmin](../server/src/lib/supabaseAdmin.ts). Caller JWT is used for identity verification, **not set as the database query session**. SQL RLS therefore does not supply missing Express ownership/role checks. Browser client currently uses only Auth; an authenticated caller's possible direct database access depends separately on actual hosted grants/policies.

Repository SQL [base schema](../server/scripts/supabase-schema.sql) permits all authenticated task writes and log INSERT/UPDATE, broad profiles SELECT, and own-profile UPDATE without policy column restrictions. History patch narrows SELECT only and does not implement department/test/CO/TL scope. Self-referencing profile-policy queries can recurse. These are verified SQL definitions; live applicability/exploitability requires deployed catalogs/grants and runtime checks. Full inventory: [DATABASE_SUPABASE](DATABASE_SUPABASE.md#rls-policy-inventory).

## Additional controls and practical limits

[server/src/index.ts](../server/src/index.ts) installs Helmet, origin-whitelist CORS, public preflight handling, no-store headers, API IP rate limit (100/15 min production, 1000 otherwise), 50 MB body parsing, and a regex script-tag removal pass. Wrapper/vercel config also set CORS. CORS is not an identity/resource permission check. Regex stripping is not a complete XSS defense or URL protocol validator; `urlSchema` only checks string minimum length. No explicit CSRF token verification, general request-ID audit log, atomic write service, or resource-policy test matrix was found. X-CSRF-Token in allowed headers does not establish validation.

Backend logs include profile names/emails/roles and some raw errors. Warnings page text promises access logging; there is no corresponding persistent audit mechanism in accessible code. Avatar has client size checking but no backend mime/size validation beyond generic body limit. API health is public and can expose query error strings. These findings are recorded with consequences in [KNOWN_ISSUES](KNOWN_ISSUES.md).

## What future changes must verify

Preserve intended identity ownership and scope across browser UI, router gates, controller branches, test flags, and direct SQL access. Establish desired permission behavior before fixing a mismatch; documentation of a gap is not an instruction to grant more access. Do not print credentials, Auth tokens, service-role keys or connection strings. Do not execute account sync, migration, cleanup or repair commands as a discovery shortcut. Hosted Auth recovery/session settings, live RLS/column grants and visitor role are N.
