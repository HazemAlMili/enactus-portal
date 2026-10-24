# Member-only Squad correction — 2026-10-24

The owner requested that Squad show members rather than highboard, keep Heads/Vice Heads within their departments and allow GP/VP all departments with filters. The owner separately reaffirmed HR Head's approved global observation exception with foreign private-field minimization.

Root cause: Squad requested the shared `/users` list, whose role/test/department scoping intentionally includes leadership for other consumers. UI name/department/team filtering did not limit target roles. A blanket change to the shared list would affect Departments and the Hours picker.

Minimal correction: add optional `view=squad` to getUsers, intersecting the existing backend scope with `role=Member` and `is_highboard=false`. All three Squad fetch/refresh calls use this view. Frontend defensively excludes leadership/flagged highboard, retains name/department/team filters and approved-time sorting, and shows NO MEMBERS FOUND for empty/filtered lists. Department Select now reflects its actual state, including a Director's default department. Default getUsers and all action/recruitment/role/department permissions remain unchanged. No SQL/schema/RLS/account/password change is required.

While deployment was in progress, the owner supplied a production screenshot confirming the old highboard rows and reported the right-side mobile menu button opening a left-side drawer. That screenshot predates this follow-up deployment. The minimal mobile correction changes only the layout Sheet side to right and border to left; desktop navigation,role visibility,accessible labels,controlled open state and navigation-close behavior remain intact. It is included in the ongoing authorized release.

Verification:

-414/414backend tests across23suites importing the updated test dependency PASS. The helper gained a strict parser for existing department(s)-OR-self filters, enabling genuine predicate evaluation for Coordinator/TL fixtures. Initial sandbox run failed43local socket tests with EACCES; the identical suite reran outside that restriction and passed. This was not a production/database failure.
-15/15new actual-TSX offline render/handler checks PASS (including mobile drawer side/animation/close);29/29existing focused permission/recruitment UI regressions PASS. React/API are mocked; these are not browser E2E.
-Client TypeScript (noEmit,incremental false) and changed-file ESLint PASS; server lint/typecheck PASS; client production build PASS. Backend build result is captured in checks.json.
-Positive fixtures cover Member/team rows in IT/HR/PR/Marketing, all leadership roles including stale false highboard flags, flagged Member exclusion, real/test partition, forged query parameters, all approved representative actor scopes, HR Head projection, default-list compatibility and read-error500.

Current hosted data at the last authorized account inventory contains6leadership identities and no members. A successful new production Squad query is therefore expected to return an empty array. No synthetic member is created on production to make the page nonempty.

The owner explicitly approved this follow-up Commit/Push and same-SHA frontend/backend production release, plus a normal Youssef login and read-only API verification. The approved tester-only firewall remains. No SQL,account change or administrative permission change is included. Execution/deployment receipts establish completion separately. Browser automation remains unavailable due its automatic approval review usage limit; production UI interactions must not be labelled PASS based on unit/HTTP checks.

No unrelated local change,private backup,credential material or SKILLS directory will be included in a release. There is no database migration and no new action permission.
