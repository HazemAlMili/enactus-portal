# Frontend

Verified **2026-10-09** (`18b9ec5`). Stack from [client/package.json](../client/package.json)/lockfile: Next.js16.2.4 App Router, React/ReactDOM19.2.0, TypeScript5.9.3, Tailwind3.4.17, Axios1.13.x, Supabase SSR0.9.0/JS2.98.0, Radix primitives, Framer Motion12.x, Lucide, CVA/clsx/tailwind-merge. Dependency ranges are declarations; lockfile versions are the reproducible package evidence. No Redux/Zustand/query-cache/form-schema framework is configured.

Local source corrections verified 2026-10-14; deployment remains unverified. See [gap remediation](../operations/gap-remediation/2026-10-14/REPORT.md).

## Route and component inventory

All page modules below and dashboard layout declare `use client`; root layout/loading boundaries do not. This does not mean the app has no Next server rendering: initial Client Component rendering and root layout still participate in Next's render pipeline. Business fetching is browser effects/events, not server page data loading.

| Route | Entry, hierarchy/state | Data and guard | Loading/error behavior |
| --- | --- | --- | --- |
| `/` | [app/page.tsx](../client/app/page.tsx) → [LoginForm](../client/components/auth/LoginForm.tsx); email/password/visibility/error/pending | Clears all browser storage at mount; direct Auth sign-in, GET auth/me; visitor account Auth sign-in | Form validation/errors, pending/access animation, delayed navigation |
| `/reset-password` | [page](../client/app/reset-password/page.tsx); password/confirmation/status | Direct Auth updateUser, local >=8/confirmation; recovery session external | Status/errors; dashboard layout rebuilds missing/invalid sessionStorage profile via authenticated /auth/me |
| `/dashboard` | [page](../client/app/dashboard/page.tsx); cached then refreshed user, levels/counts/warnings | GET auth/me, local profile redirect; task hook | Cached display or Loading; refresh failure logged, cached profile retained |
| `/dashboard/tasks` | [TasksPage + memo TaskItem](../client/app/dashboard/tasks/page.tsx); task/form/dialog/group/status state | Task list/create/update/edit/delete; UI canCreate/creator/owner/deadline predicates | Local loading/list groups, notifications for writes; fetch failure logs |
| `/dashboard/hours` | [HoursPage](../client/app/dashboard/hours/page.tsx); amount/description/target/search/deduct/filter/sync | GET users/hours; POST/PUT/DELETE hours, recalculate; management role redirect + canGrant | Mutation notifications/confirmation, sync busy; list failures logged; no Reject handler |
| `/dashboard/users` | [UsersPage](../client/app/dashboard/users/page.tsx); roster/form/filter/delete/warning state | users/auth-me fetch; create/delete/warning endpoints; management redirect, recruiter predicate | Field checks/errors/notifications, dialogs; fetch failures logged |
| `/dashboard/departments` | [DepartmentsPage](../client/app/dashboard/departments/page.tsx) → [MemberHistoryModal](../client/components/modals/MemberHistoryModal.tsx); member/mission tabs, selected dept/team, group/edit/delete/history state | users + responsible-view tasks; task edit/delete; management redirect, local locks/filters | [loading boundary](../client/app/dashboard/departments/loading.tsx), local LoadingSpinner; write notifications, fetch failures logged |
| `/dashboard/leaderboard` | [LeaderboardPage + memo LeaderboardRow](../client/app/dashboard/leaderboard/page.tsx); users/rank/loading/error | GET users/leaderboard; profile-presence redirect | [loading boundary](../client/app/dashboard/leaderboard/loading.tsx); explicit error/retry/empty states; retry handles the same object/legacy-array response as initial load |
| `/dashboard/profile` | [ProfilePage](../client/app/dashboard/profile/page.tsx); profile/upload/error/confirm/toast | GET auth/me; base64 PUT users/avatar; any signed-in user via shell | Local loading/error panel; auth errors clear session and delayed redirect; upload errors shown |
| `/dashboard/change-password` | [page](../client/app/dashboard/change-password/page.tsx) → [ChangePasswordForm](../client/components/ChangePasswordForm.tsx); controlled fields/useTransition | POST auth/change-password; shell identity, local confirm/difference checks | Pending controls and success/error overlay; redirect through onSuccess |
| `/dashboard/admin` | [AdminPage](../client/app/dashboard/admin/page.tsx) | Always router.replace dashboard | Renders null; backend administration still exists |
| `/dashboard/admin/warnings` | [WarningsInsightsPage](../client/app/dashboard/admin/warnings/page.tsx); summary/insights/loading | GET users/warnings-insights; **no page-local role check** | Local spinner/empty display; denial/fetch failure only console logged |

No page-level `error.tsx`, Next `route.ts`, or active use of server actions was found. [profile/actions.ts](../client/app/dashboard/profile/actions.ts) exports `changePassword(FormData)`, validates inputs and calls Express without bearer token; no active caller found.

## Layout and shared state

[app/layout.tsx](../client/app/layout.tsx) is root layout: metadata, Inter/Press Start2P `next/font/google`, globals, NotificationProvider, CloudBackground, children. [dashboard/layout.tsx](../client/app/dashboard/layout.tsx) reads `sessionStorage.user` once; if missing/invalid, fetches authenticated /auth/me and caches it, redirecting on failure; renders WelcomeScreen and desktop/sidebar or mobile Radix Sheet. Sidebar receives that mount-time snapshot; it is not automatically refreshed by child updates.

[NotificationProvider/useNotification](../client/components/ui/notification.tsx) is the sole global React context found: toast-like timed messages, confirmation callback and alerts. Page data/form state is local `useState`; expensive task/roster/department grouping uses `useMemo`; tasks use callbacks/memoized TaskItem, leaderboard memoized rows. There is no shared authenticated-user provider.

[useTaskNotifications](../client/hooks/useTaskNotifications.ts) checks only role Member, GETs tasks every30s, counts Pending/Rejected as active and newer Pending rows as new, writes lastTaskCheck. Sidebar, overview and Tasks independently instantiate it; there is no shared poller. Manual refresh after submit refetches. WelcomeScreen uses hasShownWelcome to show a1700ms overlay once per session. Notification/role flags are local UI state, not permissions.

[cache.ts](../client/lib/cache.ts) defines clearAllCache/refreshUserData/CACHE_VERSION/initCacheManagement; no active initializer/import was found. Do not describe its five-minute interval as a running refresh service. Avatar changes update local storage's avatar only; overview/Users refresh auth-me, while several other pages use cached profile.

## API/Auth and authorization

[api.ts](../client/lib/api.ts) is an Axios singleton with baseURL env/default, credentials/timeout, async token injection and no-cache headers. It does **not** intercept demo operations or globally handle unauthorized responses. [supabase.ts](../client/lib/supabase.ts) provides one browser SSR Auth client. [proxy.ts](../client/proxy.ts) handles cookie identity/refresh and dashboard redirect; missing vars skip check. No direct business-table read/write, bucket storage, RPC or Realtime code was found.

Sidebar's Overview/Tasks/Identity/Leaderboard are universal. Hours/Squad/Departments are visible to Head/Vice Head/HR/GP/VP/super_admin, Directors, HR title coordinators, HR Member Team Leaders, guest. Warnings nav uses listed roles only, hiding some HR Member profiles that backend admits. Users/Hours/Departments also perform local redirect checks; Tasks/profile rely on shell/proxy. These are UI controls. Full effective rules and exceptions: [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md).

## Forms and business presentation

- **Login:** lowercases/trims email and preserves the exact typed password; all ordinary/admin logins show the password input and apply the same validation. Visitor credentials/flow remain unchanged. Supabase remains identity verifier; credential values must never be copied into docs.
- **Tasks:** title/description/resources/deadline/reward/team/targetPosition fields; create sends arrays and ISO deadline; server persists resource/deadline on insertion. Resource editors use one link per line and send arrays; display renders separate anchors. UI groups per-assignee rows by group UUID and computes statusCounts/status priority. Non-view-only assignees can submit Pending/Rejected and recall Submitted; GP/VP/CO have no mutation controls, even for personal tasks. Review controls remain for Head/Vice Head/HR/super_admin, with backend authority enforced separately. Deadline lock is UI only: page-level overdue includes Pending/Rejected, but TaskItem submission lock checks only Pending. TaskItem edit/delete UI excludes view-only profiles and follows scoped Head authority or preserved creator/responsible TL predicates. Head responsibility filters and title-first Coordinator scope use existing profile fields.
- **Hours:** pseudo-decimal string input → total minutes, deduction toggles sign, requires description and selected target for canGrant; user selector includes Members only. Form/action gating is narrower than backend for Board/Heads and ordinary Members. UI filters returned logs to Member/guest owners, potentially excluding other legitimate logs.
- **Recruitment:** name/username/password checks, appends @enactus.com, presets department/team/title, coordinator responsibility stored in title, TL responsibilities array locally required. Role/department selectors can be disabled by creator type; backend does not enforce all UI target-role ceilings.
- **Avatar:** FileReader data URL, client4MB limit, PUT string/null; storage is profile TEXT, no Supabase Storage. Backend lacks comparable per-image validation.
- **Password:** required current/new/confirm with >=6, new!=current and confirm match; backend ignores current. Reset page independently uses >=8. Unused Server Action has different transport.
- **Warnings/history:** warning dialog shows JSONB array and removes by index; summary thresholds1/2/3 are display categories. History “Points Lost” = warnings*50 is presentation; issuing warning does not deduct points in controller.

Detailed workflows: [FEATURE_MAP](FEATURE_MAP.md); API schemas/contracts: [API_REFERENCE](API_REFERENCE.md).

## Shared components and design

All reusable primitives are in `client/components/ui/`: [avatar](../client/components/ui/avatar.tsx), [badge](../client/components/ui/badge.tsx), [button](../client/components/ui/button.tsx), [card](../client/components/ui/card.tsx), [dialog](../client/components/ui/dialog.tsx), [input](../client/components/ui/input.tsx), [label](../client/components/ui/label.tsx), [select](../client/components/ui/select.tsx), [sheet](../client/components/ui/sheet.tsx), [table](../client/components/ui/table.tsx), [textarea](../client/components/ui/textarea.tsx), [visually-hidden](../client/components/ui/visually-hidden.tsx), [loading-spinner](../client/components/ui/loading-spinner.tsx), [notification](../client/components/ui/notification.tsx). Radix handles dialog/select/avatar/label/slot semantics; `cn` merges clsx/Tailwind classes in [utils.ts](../client/lib/utils.ts). [components.json](../client/components.json) declares generator aliases/style.

[globals.css](../client/app/globals.css) and [tailwind.config.ts](../client/tailwind.config.ts) define dark purple/yellow pixel theme, HSL CSS variables, pixel font/corners, animations, responsive text and scrollbars. [CloudBackground](../client/components/layout/CloudBackground.tsx) builds client random cloud positions; [WelcomeScreen](../client/components/layout/WelcomeScreen.tsx) uses Framer Motion. [sounds.ts](../client/lib/sounds.ts) exports playClick/playSuccess/playError/playNotification/playHover/playWin/playLoss using synthesized Web Audio. [AnimatedMascot](../client/components/auth/AnimatedMascot.tsx) and [UnderDevelopment](../client/components/layout/UnderDevelopment.tsx) exist but are not actively rendered/imported.

## Configuration and limitations

[next.config.ts](../client/next.config.ts) enables React Compiler/compression/image formats and static caching/no-store dashboard patterns. [tsconfig.json](../client/tsconfig.json) strict/noEmit/bundler resolution and `@/*` root alias; [eslint.config.mjs](../client/eslint.config.mjs) Next vitals/typescript with generated-output ignores; [postcss.config.mjs](../client/postcss.config.mjs) Tailwind/autoprefixer. Manifest Next16.2.4 but eslint-config-next16.0.7 is older; record actual validation, not assumed compatibility.

`client/types/index.ts` is partial; pages mostly use local interfaces/any. Departments/resources edits now match the API array contract. Focused offline TSX-handler regressions live under operations/gap-remediation/2026-10-14; no browser test framework is declared; type checks and baseline lint were run, full browser/visual/Auth recovery flows were not. Findings: [KNOWN_ISSUES](KNOWN_ISSUES.md).
