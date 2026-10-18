# Role and permission matrix

**Source-verified 2026-10-09, `18b9ec5`.** This describes implemented behavior, including gaps; it is not an approved security specification. Live Supabase policies/grants and hosted behavior are **Not verified**. Read [AUTH_AND_SECURITY](AUTH_AND_SECURITY.md) for enforcement traces and [KNOWN_ISSUES](KNOWN_ISSUES.md) for findings.

Local source corrections verified 2026-10-14; deployment remains unverified. See [gap remediation](../operations/gap-remediation/2026-10-14/REPORT.md).

## Legend and evidence

- **A — Allowed:** the named layer permits the action.
- **D — Denied:** an explicit check rejects it at that layer.
- **C — Conditionally allowed:** the stated predicate/scope/state must hold.
- **N — Not verified:** no verifiable implementation/live evidence. An absent route is “not implemented”, not proof of a secure denial.
- Every business API first requires `protect`: valid bearer identity **and** matching profile; otherwise 401. Validation/database errors can still prevent an authorized action.
- **I** means exact `currentUser.is_test === resource.is_test` check. **F** means list queries select caller's test partition. These are different and are not universally present.
- Controllers use [getSupabaseAdmin](../server/src/lib/supabaseAdmin.ts): service-role access bypasses RLS. Therefore **DB enforcement of these Express actions is bypassed**, not an additional permission check. Direct authenticated DB access is a separate SQL policy plane described below.

Primary enforcement sources: [authMiddleware](../server/src/middleware/authMiddleware.ts) (`protect`, `authorize`, `authorizeHROnly`); [task routes](../server/src/routes/taskRoutes.ts) + [task controller](../server/src/controllers/taskController.ts); [hour routes](../server/src/routes/hourRoutes.ts) + [hour controller](../server/src/controllers/hourController.ts); [user routes](../server/src/routes/userRoutes.ts) + [user controller](../server/src/controllers/userController.ts); [admin routes](../server/src/routes/adminRoutes.ts) + [admin controller](../server/src/controllers/adminController.ts).

## Roles, modifiers, and exact gate predicates

| Name | Definition/evidence | Authority model |
| --- | --- | --- |
| General President, Vice President | SQL `user_role`, recruitment schema | Single profile role; behavior differs by action |
| Operation Director | SQL role | List scope PR, FR, Logistics, PM; not universal write inheritance |
| Creative Director | SQL role | List scope Marketing, Multi-Media, Presentation, Organization |
| HR | SQL role | Distinct from `department === 'HR'`; email-prefix scoping in users/hours |
| Head, Vice Head | SQL roles | Missions: own department plus explicitly assigned responsibilities; HR Head remains HR-only |
| Member | SQL role/default | Own data ordinarily; HR modifiers expand selected capabilities |
| super_admin | SQL role, middleware, [account sync script](../server/src/scripts/createSuperAdmin.ts) | Broad middleware bypass; controller exceptions still apply; cannot be recruited via `createUserSchema` |
| guest | UI comparisons in [Sidebar](../client/components/layout/Sidebar.tsx) and pages | Not in SQL enum or recruitment schema; visitor button uses real Auth; actual visitor profile role N |
| Team Leader | SQL `user_position`, not role | Different handlers require different role/department/responsibility conditions |
| HR Coordinator | Convention `Member`, HR department, title prefix `HR Coordinator`; suffix after ` - ` identifies department | Not an enum/permissions record; some read/UI paths classify all other HR Members as coordinators |
| is_test / is_highboard | Profile flags | Data-filter/display modifiers; not independent roles |

Evidence: [schema](../server/scripts/supabase-schema.sql), [validation](../server/src/lib/validation.ts), [frontend types](../client/types/index.ts). There is one role per profile; no role assignment/permission/join table, dynamic inheritance, override store, expiry, or multirole membership was found. `roleOrder` in `getUsers` only sorts output.

Exact predicates used below:

- **R(S), `authorize(...S)`**: special configured profile-email bypass **or** role `super_admin` **or** role in S **or** department HR when S includes `HR`. Email bypass affects this middleware only; it does not replace `protect` or controller checks. Credential values are intentionally omitted.
- **H, `authorizeHROnly`**: special configured email **or** `super_admin` **or** department HR and at least one of: role Head/Vice Head; Member with coordinator title prefix; **position Team Leader (any role, responsibility array not required)**; role HR. Other profiles D. In particular HR role outside HR department is normally D.
- **CO**: Member + HR department + coordinator title prefix. **coordDept** is `title.split(' - ')[1]` (some UI paths trim; most controllers do not).
- **TL**: Member + HR department + position Team Leader + **nonempty** `responsible_departments`, unless a row explicitly says otherwise.
- **Admin**: real-profile (`is_test !== true`) role `super_admin` **or** Head + IT department, enforced in router and controllers. There is no email bypass or General President grant here.
- These predicates can overlap. Table rules are evaluated in source order, not combined into a presumed hierarchy.

## Read permissions: role × resource × scope

All rows C on authentication and **F**. Scope means implemented query scope; accessing a known resource ID in a mutation is separately evaluated.

| Role/modifier | `getTasks` default / `view=responsible` | `getUsers` | `getHours` |
| --- | --- | --- | --- |
| Member, non-HR | Own assignee rows / same | Own profile | Own logs |
| Member HR + TL | Own tasks / responsibility departments | Responsibility departments + self | Responsibility departments + self |
| Member HR + coordinator title | Responsible department in both views: title suffix first, then responsible_departments; no scope → empty | CO → title department + self, missing suffix self | CO → suffix department + self, missing suffix self |
| Other Member HR, not qualifying TL | Own tasks / historical title suffix department, otherwise own | Self | Self |
| Head / Vice Head, any dept | Own + explicit responsibility departments; HR Head HR-only / same | Own department | Profiles in own department |
| HR role | Own assignments OR created-by-self tasks in own department / same | `hr-<department>@…` prefix → resolved dept; otherwise all | Prefix → resolved dept; otherwise requested `department` or all |
| General President / Vice President | PM / same | All (except super_admin profiles) | Requested department or all |
| Operation Director | PR/FR/Logistics/PM | Same departments | Same departments |
| Creative Director | Marketing/Multi-Media/Presentation/Organization | Same departments | Same departments |
| super_admin | All tasks | All except super_admin profiles | All; department query ignored |
| guest/other hypothetical role | N as actual DB role; no fallback role-specific task filter in code | N; unrecognized role would retain base query | N; unrecognized role would retain base query |

HR email scoping normalizes tokens against known department names. It does not scope task reads. `getUsers` excludes super_admin targets even for super_admin callers. `getTasks` deduplicates by assignee + trimmed title + description, keeping the highest-priority status, so not every stored row is returned.

| Resource/action | Roles | Scope / additional checks | Enforcement |
| --- | --- | --- | --- |
| Own profile (`getMe`) | All valid profiles A | Self from authenticated request | `protect`, [authController](../server/src/controllers/authController.ts) |
| Leaderboard (`getLeaderboard`) | All valid profiles A | Same F; ranked targets only Member, `is_highboard=false`, nonnull dept; top five plus current rank | User controller; real-user cache computes caller rank per request |
| Warning insights (`getWarningsInsights`) | C on R(HR, GP, VP, Head, Vice Head, super_admin); Directors otherwise D | Non-HR Head/Vice Head → own dept; all other accepted profiles → all Member warnings in F, including HR Members admitted via R | User router + controller |
| Member history (`getMemberHistory`) | C on R(HR, GP, VP, both Directors, Head, Vice Head, super_admin); ordinary Member D | I; non-HR Head/Vice Head own dept; all other admitted profiles can request any profile in same partition; no director/CO/TL responsibility check, no target Member-only check | User router + controller |
| System stats | C on Admin | Counts both test/real; backup filesystem metadata | Admin router + repeated controller gate |
| Health/warm/root | Anonymous and authenticated A | Health queries profiles through admin client; warm ignores resolved query errors | [health routes](../server/src/routes/health.ts), [server entry](../server/src/index.ts) |

## Mission mutation permissions

Sources/symbols: `createTask`, `updateTask`, `editTask`, `deleteTask` in [taskController](../server/src/controllers/taskController.ts), gates in [taskRoutes](../server/src/routes/taskRoutes.ts). All Express DB operations bypass RLS.

| Action | Role/action permission | Resource/scope/state | UI enforcement/evidence |
| --- | --- | --- | --- |
| Create + initial assignment | C on R(HR, Head, Vice Head, super_admin); GP/VP and CO explicitly D in controller, including middleware exceptions | Existing request assigns other Member/HR profiles in caller department + team/position + F; no arbitrary assignee or department request field | `canCreate`: Head/Vice Head/HR/super_admin. Other HR-department route expansion remains unchanged, not a new grant |
| Submit links / set Submitted | C for assignee except GP/VP/CO (view-only) | I + ownership; no new deadline/state-machine rule | Own Pending/Rejected submission UI; view-only hides it even for own task, explicitly confirmed by owner |
| Approve / Completed; reject / Rejected; administrative Pending | Member (including HR TL), GP/VP/CO D; Head/Vice Head C within own + explicit responsibilities, HR Head HR-only; other reviewer roles retain prior checks | I; no new self-review prohibition or prior-Submitted rule. Reward/profile/log SDK errors stop before final task update; earlier successful writes are not rolled back | Head/Vice Head/HR/super_admin review controls. Do not infer another role's review authority from creation or position |
| Unsubmit Submitted → Pending | Assignee C except GP/VP/CO; other callers D | I + Submitted + assignee; clears links. Member personal withdrawal preserved | Own Submitted task button; view-only hides it |
| Links without status | Assignee C except GP/VP/CO | I + ownership, existing array contract | Same personal submission controls |
| Edit details/reward (single or group) | GP/VP/CO D even if creator. Head/Vice Head: authorized department only, HR Head HR-only. Otherwise creator or super_admin or existing responsible HR TL predicate | Every sibling must pass I and authority before mutation; checked-ID writes. Reward0..100 unchanged; prerequisite SDK errors now stop | Controls match view-only and Head scope; original creator/TL management retained outside view-only profiles |
| Delete task/group | GP/VP/CO D. Head/Vice Head: authorized department only, HR Head HR-only. Otherwise creator or existing responsible HR TL predicate | Every sibling checked; completed reward/log errors stop before deleting tasks. **No new standalone super_admin grant** | Same scoped/view-only controls; no unrelated Director permission expansion |

No implemented API for explicit reassignment, changing assigned_by/assigned_to/department, or editing targetPosition was found; those capabilities are N/not implemented, rather than an inferred allow/deny rule.

Mission changes above were explicitly owner-approved in the 2026-10-19 session: issuance/viewing rules, Member administrative-review restriction without a new TL exception, view-only including personal work, and title-first Coordinator scope while preserving other HR Members' historical responsible-view read. Recruitment rules below are separate and unchanged. Source changes remain local until the release is verified; see operations/security-release/2026-10-19.

## Time mutation permissions

Sources: [hourRoutes](../server/src/routes/hourRoutes.ts), [hourController](../server/src/controllers/hourController.ts). See [API_REFERENCE](API_REFERENCE.md#time) for units and validation behavior.

| Action | Role × permission | Scope/state/ownership and exceptions | UI |
| --- | --- | --- | --- |
| Submit own minutes (positive or negative) | All valid profiles A on auth + valid body | No ownership issue: owner self. Auto-Approved only HR/GP/VP or CO/TL; all other profiles Pending, including ordinary super_admin self-log. No separate permission for negative amount | Hours page redirects ordinary Members; form only `canGrant` or Member/guest; non-HR GP/VP/Heads/Directors lack form |
| Grant/deduct to target | C if super_admin or role HR/GP/VP or department HR (`canGiveHours`) | I when target fetched. CO restricted to coordDept or self; TL restricted to responsibility depts or self. HR target additionally requires Head/Vice Head/GP/VP/HR or CO assigned HR or TL. **super_admin alone is not in this extra HR-target predicate**. Ordinary HR Members can target non-HR users without a responsibility check. No target Member-only rule. Missing target handled indirectly by DB FK | `canGrant` = HR role/HR dept/super_admin; member dropdown filters role Member; VP not fetched for assignment; GP/VP API broader than form |
| Unauthorized target supplied | Non-granting caller A to self-log | Handler silently falls back to caller's own log; target request is not explicitly rejected | UI usually does not offer target |
| Approve/reject/update log | C on R(HR, GP, VP, both Directors, Head, Vice Head, Member, super_admin) **then** controller | Directors explicitly D even if HR dept. Known log + I. CO gets dept restriction unless coordDept HR (global exception) or self. Else HR Member Team Leader with **truthy** responsibility array (empty array qualifies) restricted to array depts or self. Other Member D. Other admitted roles A for any log in I; Head/Vice Head have no dept restriction. Body status is not Zod-validated here | Only `canGrant` sees action column; only Approve handler/button implemented, no Reject UI handler |
| Delete log | C on R(HR, GP, VP, Head, Vice Head, super_admin) **and** controller role in HR/GP/VP/Head/Vice Head **or** dept HR | I enforced; ownership, target-dept and CO/TL responsibility restrictions remain absent. super_admin outside HR **D in controller**, despite router grant; HR-dept profiles admitted via R may pass controller regardless of role | `canGrant` action button; its availability does not prove successful API permission |
| Recalculate target totals | C on R(HR, GP, VP, Head, Vice Head, super_admin) **and** role HR/GP/VP or HR Head/Vice Head | Required userId and existing target profile + I; no additional target ownership/dept check. Non-HR Head/Vice Head D. HR Member CO/TL D. super_admin D unless satisfying controller predicate through HR Head/Vice role is impossible for same single role; special email does not bypass this controller | Shown inside HR grant form; UI can expose it to callers rejected by controller |

Status changes are not an enforced state machine. Controller validates Pending/Approved/Rejected; either departure from Approved reverses its old reward. SQL aggregate trigger, if deployed, changes resulting totals independently.

## Member, warning, identity, and admin mutations

Sources: [userController](../server/src/controllers/userController.ts), [userRoutes](../server/src/routes/userRoutes.ts), [authController](../server/src/controllers/authController.ts), [adminController](../server/src/controllers/adminController.ts).

| Resource/action | Role × action status | Scope/ownership/state | UI / other layer |
| --- | --- | --- | --- |
| Recruit + assign initial role | C on H; super_admin skips controller recruitment restrictions | HR target department requires creator Head/Vice Head/GP/VP unless super_admin; non-HR target: HR TL with nonempty responsibilities restricted, else coordinator title restricted (missing suffix unconstrained), else ordinary HR Member D. Otherwise H-admitted caller passes. **No server restriction to low target role**: any of eight schema roles can be selected. Creator test flag copied | Users page recruiter gate roughly H without email shortcut; disables role selector for HR Head/Vice Head and CO, but API does not enforce that role ceiling |
| Remove member/account | C on H then controller (`super_admin` or GP/VP/Head/Vice Head or dept HR) | I. All ordinary H-admitted profiles pass broad controller predicate; coordinator “matching dept” is OR-ed with already-true HR permission. No TL responsibility limit, target-role protection, own-account protection or dept limit | Squad displays a delete button on every returned row, including read-only Directors/non-HR Heads that H denies |
| Issue warning | C on H then controller (super_admin/HR/Head/Vice Head/GP/dept HR) | Target must be Member. I enforced in both directions. CO → coordDept if present; HR Head/Vice Head → HR targets only. TL has **no backend responsibility scope**. Missing reason gets default | UI Head HR → HR Member; CO → assigned dept; TL → responsibility depts; HR role → Member. super_admin has no explicit warning-button branch |
| Remove warning by index | C on same H/controller | Same I and dept rules. Target need not be Member. Only safe nonnegative integer indices in bounds are accepted. No individual warning ownership/issuer check | Warning dialog delete controls are UI only |
| Set/remove avatar | All valid roles A | Updates own profile only; avatar must be present in body; falsey → null. DELETE route uses same handler and still requires body `avatar` | Profile upload 4 MB client limit; base64 stored in profile text; no bucket/RLS upload layer |
| Change own password | All valid roles C | Backend requires string newPassword and length >=6; uses Auth admin on caller ID; **does not validate currentPassword** | Form checks confirmation/difference locally; reset page instead calls Supabase Auth directly with >=8 characters |
| Cleanup all test data | C on Admin | Auth deletes test identities; direct deletes test tasks/logs; no restriction to caller partition | No active admin UI |
| Backup guidance | C on Admin | Returns informational response; does not create a backup | No active admin UI |
| Fix task approval logs | C on Admin | Default dry-run; query dryRun exactly `false` performs global mutations, description-based task lookup; no test partition restriction | No active admin UI |

Existing role changes/revocation APIs, permission editing, membership management, expiry and permission inheritance are N/not implemented. Profile role is assigned at recruitment (or privileged script/DB change); `protect` reloads profile next request, but existing dashboard/sidebar local state can remain stale until refreshed/relogin.

## Role summary: how to navigate without assuming hierarchy

| Role | Main effective distinctions |
| --- | --- |
| Member | Own lists; can self-log by API despite hidden page; same-partition task status changes broadly pass; ordinary hour approval D |
| Member HR CO/TL | Different read and write responsibility rules; H permits specified modifiers; task creation admitted via dept expansion despite hidden form; warning/deletion/history scopes can be broader than lists |
| Head / Vice Head | Dept lists; task detail edits/group deletion do not restrict dept; hour updates/deletion broad; member mutations H usually restrict to HR dept; recalculation only HR Head/Vice Head |
| HR | Email may restrict user/hour lists; task lists creator/self; H requires actual HR dept for member management; own hours autoapprove |
| General President | PM task list; creates only own-dept assignments; all users/hours; own hours autoapprove; not system Admin; H normally denies member mutation outside HR TL/email exception |
| Vice President | PM task list, UI creation control but route normally D; all users/hours; same H/Admin restrictions; may create through HR-dept expansion |
| Operation / Creative Director | Defined dept list scopes; hour updates D; task status updates still pass I; Departments shows edit/delete that usually fail creator/authority checks; history broader than list scope |
| super_admin | Broad reads, task create/edit, H and system Admin; deleteTask needs creator, deleteHourLog needs HR dept, recalculate controller denies, own self-log normally Pending, HR target grant can fail |
| guest | UI-only role references; real visitor Auth flow verified; current read-only evidence identifies HR/HR/Team Leader/is_test=true; do not promise local simulation or zero DB footprint |

## Frontend navigation versus authorization

[Sidebar](../client/components/layout/Sidebar.tsx) always offers overview/tasks/identity/leaderboard. Hours/Squad/Departments appear for management roles, CO/TL, Directors and guest. Warnings link appears for role HR/GP/VP/Head/Vice Head/super_admin, excluding HR Members that API may admit. The dashboard [layout](../client/app/dashboard/layout.tsx) checks only local profile presence, while [proxy](../client/proxy.ts) checks Auth identity. Role checks on Users/Hours/Departments are client redirects, not backend enforcement. Warnings page has no local role gate. See [FRONTEND](FRONTEND.md).

## Database plane: repository policy versus live state

| Plane/resource | Repository-verified rule | Live/effective status |
| --- | --- | --- |
| Express controller queries, all tables | Service-role client with no caller session | RLS bypass verified from initialization; hosted credential identity N |
| Direct authenticated profiles SELECT | Base `USING(true)` | Repo A all rows, no warning/email/test column filtering; grants/deployed policy N |
| Direct authenticated profiles UPDATE | Own row or super_admin; no column restriction in policy | Repo C row ownership; potential role/flag edits and self-referencing policy recursion require live grant/policy verification |
| Direct authenticated tasks writes | Base INSERT/UPDATE/DELETE true | Repo A all authenticated rows; no scope/I/creator restriction |
| Direct authenticated hour_logs INSERT/UPDATE | Base true | Repo A all authenticated rows; base delete has only super_admin ALL policy |
| Direct task/hour reads | Base true; history patch replaces SELECT with own or eight privileged roles | Applied order N; patch does not enforce departments/test partition; HR department Member modifiers are absent from SQL role list |
| squads/departments | Authenticated SELECT true; super_admin ALL | Defined by aggregate script only; deployed existence/grants N |

Policies are permissive and overlapping; a narrower added SELECT policy does not cancel a retained broad one. [super-admin.sql](../server/scripts/super-admin.sql) and [rls-member-history.sql](../server/scripts/rls-member-history.sql) reuse policy names and can conflict by order. Full SQL evidence and ER relationships: [DATABASE_SUPABASE](DATABASE_SUPABASE.md).

## End-to-end verification checklist for a change

Identity/Auth cookie → bearer token → fresh profile → role + dept + title/position/responsibility → frontend predicate → router gate → controller target/state/I check → service-role query or direct RLS → response mapping → refreshed UI. Match the relevant row above, inspect exact source order, and test intended allowed **and** denied scopes. Findings record observable gaps; changing them requires establishing desired behavior, not treating this matrix as approval to broaden access.
