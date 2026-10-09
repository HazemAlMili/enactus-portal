# Architecture

Verified repository architecture as of **2026-10-09**, source `18b9ec5`. Runtime/deployment and live Supabase state are unverified unless explicitly stated.

## Boundaries and entry points

One Git repository contains two independent npm packages. [client/package.json](../client/package.json) / lockfile establish Next.js 16.2.4, React 19.2.0, Supabase SSR/JS, Axios, Tailwind 3 and Radix. [server/package.json](../server/package.json) / lockfile establish Express 5.2.1, Supabase JS 2.98.0, Zod 4.2.1, Helmet, CORS and rate limiting. Root [package.json](../package.json) declares Zod only; no workspace or shared package definitions exist.

Next.js App Router starts at [app/layout.tsx](../client/app/layout.tsx), then [app/page.tsx](../client/app/page.tsx) or dashboard routes. Dashboard pages/layout are Client Components. Root layout and loading boundaries are server-renderable; [profile/actions.ts](../client/app/dashboard/profile/actions.ts) is an unused Server Action. No Next API route handler was found. Auth cookie/session refresh runs in [proxy.ts](../client/proxy.ts); its old comments say Edge, but no runtime declaration proves an Edge deployment.

Express app initialization/mounts/local listening are in [server/src/index.ts](../server/src/index.ts). [server/api/index.ts](../server/api/index.ts) is a Vercel request wrapper importing the same app; [server/index.ts](../server/index.ts) exports the wrapper. Routers lead directly to controllers; no separate service/repository/ORM layer is implemented.

```mermaid
flowchart LR
    Browser[Browser: React pages] --> Auth[Supabase Auth]
    Browser --> Axios[client/lib/api.ts]
    Cookies[Auth cookies] --> Proxy[client/proxy.ts: getUser]
    Proxy --> Auth
    Axios -->|Bearer access token| Express[Express /api routers]
    Express --> Protect[protect: validate token + load profile]
    Protect --> Auth
    Protect --> Gates[Route and controller predicates]
    Gates --> Admin[Service-role Supabase singleton]
    Admin -->|RLS bypass| DB[(PostgreSQL public tables)]
    DB --> SQL[Optional SQL log aggregate trigger]
    SQL --> Totals[Profile / squad / department totals]
    Express -->|JSON| Browser
```

Evidence: [LoginForm](../client/components/auth/LoginForm.tsx), [supabase browser client](../client/lib/supabase.ts), [Axios](../client/lib/api.ts), [proxy](../client/proxy.ts), [authMiddleware](../server/src/middleware/authMiddleware.ts), [admin client](../server/src/lib/supabaseAdmin.ts), [aggregate SQL](../server/scripts/aggregate_sync_trigger.sql). The trigger node means repository-defined, **not verified deployed**.

## Data/control flow

- Auth is direct from browser to Supabase: password sign-in, visitor sign-in, logout and recovery password update. Business data uses bearer-authenticated Express calls. No browser `.from`, RPC, bucket upload, or Realtime subscription was found in current client source.
- `protect` calls Auth `getUser(token)` then `profiles.select('*')`; fresh DB profile defines role/scope, not browser state or Auth role metadata. Request profile remains snake_case. `mapProfile` and list handlers map output to camelCase; most mutation handlers return raw database rows. See [API_REFERENCE](API_REFERENCE.md).
- UI uses local React state plus one notification context and cached profile in sessionStorage. Navigation/layout may have stale role data even while backend sees new profile values. No Redux, Zustand, React Query, SWR, or shared auth context is configured.
- Task creation inserts one row per matching assignee with a group UUID. Task completion creates/updates an approved hour log and adjusts profile time/count/points. Edits/deletion may span siblings. Recruitment copies existing missions independently. These are multiple SDK requests, not a transaction or atomic RPC.
- SQL optionally recalculates profile and team/department aggregates on log changes. Controllers also apply deltas. Their different point formulas and write ordering matter; see [DATABASE_SUPABASE](DATABASE_SUPABASE.md) and [KNOWN_ISSUES](KNOWN_ISSUES.md).

```mermaid
sequenceDiagram
    participant User
    participant Page as TasksPage / TaskItem
    participant API as Axios + Express
    participant Guard as protect + updateTask
    participant DB as Supabase admin / DB
    User->>Page: Submit or review mission
    Page->>API: PUT /api/tasks/:id with status/links
    API->>Guard: Validate identity; reload profile
    Guard->>DB: Fetch task; compare test flags
    Note over Guard: Owner guard only for Submitted to Pending;<br/>other status changes lack role/ownership guard
    opt Completed transition or rollback
        Guard->>DB: Adjust profile count/minutes/points
        Guard->>DB: Upsert/delete task-linked hour log
        Note over DB: Optional deployed SQL trigger recalculates aggregates
    end
    Guard->>DB: Update task
    Guard-->>Page: Raw task row
    Page->>API: Refetch task list; refresh notifications
```

Sequence reflects [taskController.updateTask](../server/src/controllers/taskController.ts) and [tasks page](../client/app/dashboard/tasks/page.tsx), including the current authorization limitation; it is not a desired approval policy.

## Caching, errors and integrations

[next.config.ts](../client/next.config.ts) enables React Compiler/compression/image formats and sets immutable static asset headers plus no-store dashboard/API headers. [api.ts](../client/lib/api.ts) adds no-cache headers, 30-second timeout, credentials and bearer token; there is no response interceptor. [server/src/index.ts](../server/src/index.ts) sends no-store headers. [getLeaderboard](../server/src/controllers/userController.ts) still caches a real-user response in process memory for 15 seconds; test users bypass cache, and the response includes caller-specific rank. Task hook polling is browser interval work, not a server background job.

Controllers generally catch errors into JSON 500 `message`; some also expose raw errors. Zod provides field-level 400 errors only where used. Express global errors preserve CORS for allowed origins; profile page/history modal have explicit retry/error UI, whereas several list pages only log failures. Logging uses `console`, with no centralized logger/trace/audit database found. [BACKEND](BACKEND.md) and [FRONTEND](FRONTEND.md) describe these differences.

External service verified in runtime source: Supabase Auth/PostgreSQL. Google fonts are configured via `next/font/google` in root layout; audio is synthesized via Web Audio in [sounds.ts](../client/lib/sounds.ts). Vercel hosting configuration and origin names are present, but current deployments/regions/network location are not confirmed. No active MongoDB, email sender, queue, cron, external storage, or monitoring integration is implemented in accessible application source; historical comments mentioning them are not runtime evidence.

## Deployment and constraints

[server/vercel.json](../server/vercel.json) builds the API wrapper with `@vercel/node`, rewrites all paths to `/api`, and specifies CORS headers. Wrapper and Express both handle CORS/OPTIONS. App listens locally only when VERCEL is unset and NODE_ENV is not test. Server build emits under dist while preserving source-root layout; `npm start` resolves exported wrapper and imported `dist/src/index.js`. Actual deployed behavior and settings are N.

Keep browser anon/session client separate from server service-role client. Treat route/controller scope as the Express security boundary; do not assume RLS protects service-role operations. Manual SQL scripts, incomplete partition/permission checks, duplicated client predicates, missing transactions and unverified optional triggers are material architecture constraints. See [AUTH_AND_SECURITY](AUTH_AND_SECURITY.md) and [KNOWN_ISSUES](KNOWN_ISSUES.md).
