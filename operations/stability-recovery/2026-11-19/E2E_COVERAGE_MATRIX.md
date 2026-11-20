# Final risk-based verification matrix —39existing feature areas

Inventory is retained from the latest October24matrix and checked against the current12pages/28API method-path pairs; no new public feature/endpoint/role. PASS below applies to the stated finite assertions, not complete branch/role/state/browser coverage. Unit/handler mocks, actual services and actual browser checks are distinguished. Earlier evidence is reused only for unchanged behavior and is not counted as new execution.

Evidence keys: U=phase-8-final/server-jest.json(612); UI=phase-1/2/3/7focused TSX/helper checks; B=phase-8/browser-e2e.json(8); A=phase-8/real-regression.json(18); R=phase-5/real-recruitment.json(18); C=phase-6/counter-after.json(15); E=phase-7/real-errors.json(3); L=phase-8/alias-hours-before/after.json(2); SQL=phase-3migration15+phase-6proposal6+phase-9stack6. These scenario sets overlap features and are not per-feature coverage percentages.

| ID | Feature | Current actors/scope | Result / evidence | Coverage limit |
|---|---|---|---|---|
|F01|Login|Nine roles and HR modifiers|PASS:A21seed identities;Bhead/vice/member/root/director/recruited user|All email/length variations not browser-exhaustive|
|F02|Visitor/Demo|Retained owner-deferred button|OUT OF SCOPE:existing unavailable identity disclosed|No new visitor identity/permission invented|
|F03|Sessions/logout|Authenticated self|PASS:Areal signout/relogin;Bpassword/logout/new login|Multi-device expiry timing/load not exhaustive|
|F04|Password change|Own verified account,including observer eligibility|PASS:Uwrong password/boundaries;A401;Bactual change/relogin/restore|Local synthetic only;no real account modification|
|F05|Email/OTP recovery|Owner excluded from required workflow|OUT OF SCOPE:previous evidence retained,not newly certified|No SMTP/external inbox requirement|
|F06|Shell/navigation/mobile|Role menus,1440px/390px|PASS:Bright drawer/select/back-forward/reload;visual screenshots inspected|Not every page/modal at every width|
|F07|Overview/totals|Own profile versus leadership|PASS:Aprofile/rank source;Cminute/point invariants;Blogin/Mission refresh|All stale/network permutations not browser-tested|
|F08|Mission notifications|Member own tasks|PASS:unchanged hook's7baseline unit checks;Buses actual hook during lifecycle|Badge arrival/polling timer not newly asserted in browser|
|F09|Mission creation|Ordinary scoped Head/Vice/eligible HR;root denied|PASS:Urecipient/group/dept/forgery;BHead deployment;Rtemplate creation|Full deadline/recipient cross-product not browser-tested|
|F10|Member execution|Own assigned Mission|PASS:Bsubmit→reload;Csubmission/reopen;Uwithdrawal and unauthorized peers|Every historical/deadline state not browser-retested|
|F11|Mission review|Scoped Head/Vice;HR-only HR leadership;root observer|PASS:Ufocused matrix;BHead approve;Director/Member negatives|Existing Director/HR Reopen explicitly preserved,not new review|
|F12|Mission edit/rewards|Existing eligible scoped actor|PASS:Cactual110→120minute edit/reopen;Uatomic failure cases|Edit form's every variation not browser-tested|
|F13|Mission deletion|Existing scope/group/creator boundaries|PASS:Cactual group deletion/counters;Urollback/no fallback|No production deletion|
|F14|Mission groups|Grouped assignments and historical copy semantics|PASS:Cgroup lifecycle;Rcopy omission/dedup;Uatomic siblings|Copied group/deadline omission intentionally retained|
|F15|Independent self-log|Own API;ordinary Member UI remains hidden|PASS:Cpending/repeat/approval;Erollback;Uminimum/overflow/rounding|Not a new exactly-once creation contract|
|F16|Grants/deductions|Existing HR/Board eligibility intersect scope|PASS:B90min grant;Cconcurrent/rollback;LPR-FR legacy grants;Usigned bounds|All signed UI cases not replayed in browser|
|F17|Hour review/reversal|Existing reviewer plus department/test guards|PASS:Cactual Pending/Approved/repeated/Rejected transitions|All actors'positive UI combinations not exhaustive|
|F18|Hour deletion|Existing eligible scoped actors|PASS:Cactual deletion/cascade;Uatomic failure/foreign guards|No real user log mutation|
|F19|Hour recalculation|Existing HR/Board/HR Head/Vice eligibility|PASS:Aactual HR recalculation twice,no formula drift;Udenials|No production recalc or repair|
|F20|Derived points|Approved hour sources|PASS:C110min18.33points;SQLformula;Awarnings preserve points|No new score/penalty formula|
|F21|Mission rewards|Authorized completion/edit/reopen|PASS:Cactual totals/logs/completions;Bsubmit/approve refresh|Whole-system load not certified|
|F22|Squad roster|Member-only,department/test/privacy scopes|PASS:AHead/Vice/CO/Director/HR Head;UIlegacy filters;Bdesktop/mobile|No theoretical all-role-all-department product|
|F23|Recruitment|HR Head/Vice Member-HR specialties;other approved recruiters ordinary targets|PASS:R18real failures/retries/concurrency;BHeadCoordinator/ViceTL|Original developer files unavailable;new implementation authorized|
|F24|Account removal|Existing HR eligibility intersect roster|PASS:Cactual API/Auth cascade/caches;Uforeign/root denials|Only synthetic identities deleted|
|F25|Departments/guild view|Existing role scopes,canonical choices|PASS:UIguild/department/Director choices;U/Ashared data scopes|Guild interactions not separately current-browser replayed|
|F26|Private history|Existing route eligibility plus sensitive scope|PASS:AHead own-department read;Uforeign/HR Head constraints|Modal error variants not fully browser-tested|
|F27|Warnings|Existing eligibility/Member targets/scope|PASS:Atwo simultaneous appendspersist,remove,foreign/root denial;Uretry409|Repeated intentional warnings remain distinct|
|F28|Warning insights|Existing route roles/test scopes|PASS:Aactual insights;Uscoped/filter cases|Insights browser page not newly replayed|
|F29|Profile/avatar|Authenticated self;root avatar denied|PASS:Aactual avatar put/clear;Uavatar/body guards;BHRresponsibilities|Avatar upload compression not current-browser tested|
|F30|Leaderboard/rank|Existing Member/non-highboard/partition rules|PASS:Apersisted source/rank;BMember page;Ucache rules|15sec cache freshness timing not exhaustively tested|
|F31|Roles/positions/responsibilities|Stored role;HRtitle/position distinct|PASS:Uforged roles/flags/scopes;R/Bactual persistence+identity|Leadership provisioning is outside portal,not executed|
|F32|Test partition|is_test true/false|PASS:Aseparate lists;Ucross-write/review/admin denials;Cexisting private-cache convention|Private caches still combine Member partitions by existing model|
|F33|System stats|Real observer only|PASS:Astats200/root;Head403;Utest observer403|No broader diagnostic data grants|
|F34|Test cleanup|No in-portal maintenance actor after approved separation|PASS:U/Aobserver403beforedependency;old implementation retained|Positive maintenance execution is separately authorized operator work|
|F35|Backup guidance|No observer mutation|PASS:UPOST403;informational implementation retained|NOT TESTED:current hosted backup/PITR/restore|
|F36|Task-log repair|No in-portal maintenance actor|PASS:Uall portal callers denied;atomic SQL dependency retained/test-installs|Current positive repair not executed;historical October evidence only|
|F37|Admin redirect|Existing dashboard redirect|PASS:unchanged implementation/retained dated browser evidence|NOT RETESTED in current browser pass|
|F38|Runtime/CORS/errors/limiter|Existing protected Express/Auth boundaries|PASS:Bactual cross-origin API;Econtrolled failures;Uparser/limits/CORS|No current Vercel wrapper deployment/load test|
|F39|Direct access/RPCs|anon/authenticated denied;trusted service path|PASS:Adirect table/RPC denial+Authworks;SQLRLS/defaults;Ctrigger ACLs|Official Supabase Advisors/provider settings not certified|

Risk-based role summary: backend33suites cover allnine actual roles, scoped Heads/Vices, HR Head/Vice/Coordinator/TL, Directors, root, ordinary Member, forged session metadata and test partition. Real services seed21representative actors;browser journeys use HR Head/Vice,IT Head,root,Operation Director,Member/TL and newly recruited Coordinator. CreativeDirector/GP/VP positive browser flows are not all rerun;their relevant API/unit boundaries are tested.

No mocked provider response is counted as actual E2E. External inbox,production smoke on these unreleased files,current hosted backup/PITR,provider Advisors and every theoretical combination remain NOT TESTED/outside this local scope. The retained Demo exception is visible,not presented as working.
