# Development guide

Repository commands/configuration verified **2026-10-09** (`18b9ec5`). Do not run account sync, migrations, cleanup, data repair or deployment while merely inspecting/documenting the project.

## Prerequisites and installation

Two independently installed Node packages, no root workspace/dev/build script. Use package lockfiles for reproducible dependencies. Local audit host has Node25.3.0/npm11.19.0; these are observed tooling versions, **not** a repository-supported engines declaration. No .nvmrc/engine contract was found. Installed Next lockfile metadata requires Node >=20.9.0; use a compatible environment and verify package engines if upgrading. TypeScript is installed in both packages.

For initial setup (dependency installation is not part of the completed documentation audit):

```powershell
# Run each block in its respective directory.
# client/
npm ci
npm run dev

# server/
npm ci
npm run dev
```

Client defaults to Next's development port3000; backend PORT defaults5000. Configure local Supabase projects/credentials according to the verified env names below; no env file contents should be copied to docs or tool output. Browser URL and server URL must point at the intended environment. Do not assume production schema matches SQL files.

## Environment variable names

Source evidence: [browser client](../client/lib/supabase.ts), [API client](../client/lib/api.ts), [proxy](../client/proxy.ts), [server entry](../server/src/index.ts), [admin client](../server/src/lib/supabaseAdmin.ts), [Vercel wrapper](../server/api/index.ts).

| Name | Where / requirement / default |
| --- | --- |
| NEXT_PUBLIC_SUPABASE_URL | Client browser/proxy Auth; required for functioning Auth; browser defaults empty, proxy skips guard when missing |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Client public-key Auth; same behavior; never substitute service-role key |
| NEXT_PUBLIC_API_URL | Client Axios and unused Server Action; defaults http://localhost:5000/api; include `/api` in base URL |
| SUPABASE_URL | Server admin client; required at import; dotenv reads server working-directory .env |
| SUPABASE_SERVICE_ROLE_KEY | Server-only privileged client; required; bypasses RLS; never print/expose/browser-bundle |
| FRONTEND_URL | Optional additional backend/wrapper CORS allowed origin |
| PORT | Local backend listen; default5000 |
| NODE_ENV | Startup suppression during tests, rate limits, error detail |
| VERCEL | Presence suppresses local listen; serverless environment signal |
| SUPABASE_DIRECT_URL | Mentioned only in backup guidance string; no runtime env read/query dependency found. Live presence N |

Ignored `client/.env.local` and `server/.env` exist locally, but values were not read. No committed env template was found. Root/server/client ignore files and package scripts are current setup evidence; no production settings changed.

## Commands and validation

| Directory | Command | Meaning / caveat |
| --- | --- | --- |
| client | npm run dev / npm run build / npm start | Next dev/build/production serve; build may need network for Google font fetching; hosted build not verified |
| client | npm run lint | ESLint Next core vitals/typescript; no `--fix` for an audit |
| client | .\node_modules\.bin\tsc.cmd --noEmit --incremental false | Windows no-write type check; disable build-info writes |
| server | npm run dev | nodemon --exec ts-node src/index.ts; server listen + live-config DB access possible |
| server | npm run build | tsc emits dist; for a docs audit prefer noEmit below |
| server | npm start | node dist/index.js; root export imports API wrapper + dist/src/index.js which controls listen; build beforehand |
| server | .\node_modules\.bin\tsc.cmd --noEmit | Type check without generating dist |
| server | npm test -- --runInBand | Full Jest suite; includes `/api/health` which performs a Supabase query |
| server | npm test -- --runInBand --testNamePattern='API Health Endpoint\|Security Middleware\|Protected route' | Three current smoke tests without DB calls; the health-name test actually uses public `/`, not `/api/health` |

When running selected offline tests, set process-local placeholder SUPABASE_URL (loopback URL) and SUPABASE_SERVICE_ROLE_KEY before Jest so imported admin client accepts configuration, and leave production env files untouched. Jest sets NODE_ENV=test. The selected three tests call public `/` and unauthenticated `/api/auth/me` only; do not include the rate-limiter health test with a live URL. Local ephemeral sockets may need environment permission. Shell syntax differs outside PowerShell; POSIX uses local binaries without `.cmd`.

No client automated test script; no functional role/reward/state/RLS tests were found. Audit type checks and three offline smoke tests passed; existing client lint fails with 96 errors and 40 warnings (no fixes applied). Detailed results/limits are in [KNOWN_ISSUES](KNOWN_ISSUES.md#coverage-and-verification). Passing TypeScript/smoke tests does not establish security correctness.

## Privileged/manual commands

| Existing script | Behavior; do not run as discovery |
| --- | --- |
| server npm run auth:sync | createSuperAdmin.ts creates/updates fixed privileged Auth account credentials and profile role |
| server npm run migrate:hours | migrateHoursToMinutes.ts default preview; `--live` converts all nonzero logs then profile totals, not proven idempotent |
| server/src/scripts/fixTaskApprovalLogs.ts | Default preview; live flag edits logs/profile reimbursements by description/task match |
| server/src/scripts/verify-admin.ts | Privileged read of Auth/profile account state; may print identity details |
| server/scripts/*.sql | Manual schema/policy/trigger/backfill scripts; no applied migration log/order verified |

`auth:sync` now requires the operator-held `ENACTUS_BOOTSTRAP_PASSWORD` (minimum 6 characters) in the process environment and never prints it. Inject it privately; do not place a secret in commands, logs, commits or reports. This remains a real administrative mutation, not a test command; the Ticket 3 tests extract its main function with mocked dependencies and never execute the live CLI.

No CI workflow, deployment command, automated documentation maintenance service or scheduled jobs were added. Existing Vercel config: [server/vercel.json](../server/vercel.json), [server/api/index.ts](../server/api/index.ts), [client/next.config.ts](../client/next.config.ts), [client/proxy.ts](../client/proxy.ts). Vercel project linking/deployed settings/regions are external and N. Proxy region setting is source config, not proof of deployed location; comments about DB/network regions are not measured facts.

## Debugging by boundary

| Symptom | Inspect first |
| --- | --- |
| Login/cookie/session fails | browser supabase client, proxy getUser/cookies, required public env names; never log token values |
| Dashboard redirect despite Auth session | sessionStorage profile presence; login/auth-me fetch; reset route does not populate profile |
| API401 | Axios bearer injection, protect getUser/profile; no global response interceptor |
| API403/visible button fails | matrix row, route gate then controller target/dept/title/is_test checks; do not infer authority from UI |
| CORS/fetch failure | API base URL includes api, wrapper + Express + Vercel header lists, allowed origin; controller500 can also be masked at network boundary |
| Task resources/deadline lost | createTask validates but omits insert fields; contract mismatch tracked, do not fix during docs task |
| Time/points/rank discrepancy | units, manual delta writes, optional aggregate trigger, recalc score formula, leaderboard response cache |
| Missing mission after recruitment | createUser copy omission, real template filter, team/target-position/group fields |
| Warning/history privacy | API target scope and mapProfile + live profiles SELECT/column grants; Express service-role bypass |

Follow [AGENTS.md](../AGENTS.md) navigation-first workflow and update only affected docs after materially changing a contract or implementation.

## Final local quality gates (2026-10-20)

2026-10-24 continuation: current full isolated Jest run includes the rate-limit test (406 passed, none skipped); do not use the old name exclusion when safe loopback env is configured. Compiler invocations through the restricted Windows npm shell stalled; direct `node node_modules/typescript/bin/tsc` outside that restriction completed normally. A fresh-build mtime guard prevents fixture use of stale compiled controllers. Production-mode rate exhaustion has a separate ephemeral local probe, so it does not consume the browser fixture's rate budget.

Reviewed dependency update: server @vercel/node5.10.2 with scoped undici7.30.1/path-to-regexp6.3.0 and static-config AJV8.18 overrides; no force upgrades. Client retains Tailwind3 with reviewed nesting/parser overrides; generated CSS was byte-identical. The unused client devDependency `npm` was removed; actual commands use the installed global npm. Both complete package audits have zero findings in the saved execution; this is dated registry evidence, not a perpetual guarantee. Node24/Linux builder smoke is recorded separately from a Windows25 child-shutdown assertion. [Continuation artifacts](../operations/final-master-stabilization/2026-10-24/).

Client `npm run lint` uses the existing ESLint configuration (no blanket suppressions). Server now has `npm run lint`: TypeScript noEmit/noUnusedLocals/noUnusedParameters; this is a compiler-based type/unused gate, not a claim of server ESLint coverage. Run commands in the corresponding package, use `.cmd` on Windows, and override production-pointing Supabase env for any tests/builds. Exclude the existing live rate-limiter health test unless a safe isolated target is explicitly configured. [Current execution evidence](../operations/final-master-stabilization/2026-10-20/TEST_RESULTS.md).
