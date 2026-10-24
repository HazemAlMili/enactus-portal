# Shared-network request limit — proposed minimum correction

Fresh hosted health headers confirm `RateLimit-Policy:100;w=900`. Current Express middleware applies that budget per IP to all API requests before authentication. The Member notification hook polls every30seconds; both mobile and desktop Sidebar trees can mount their own hooks. Even at a conservative one request/member/30seconds,four users behind one Wi-Fi can generate120requests/15minutes before normal interactions. Existing RUN-04 documents this issue. No production load flood was performed.

Proposed production policy keeps the number100and15-minute window,changes no organizational permission,and adds no database/cache service:

-Authenticated protected requests:100per verified stored-profile UUID per15minutes. Derive the key only after the existing Supabase getUser+profile validation; never trust an unsigned JWT claim,body,role header or client snapshot. Existing route/controller authorization remains.
-Anonymous,invalid-token and missing-profile requests retain the existing100/IP budget. The global limiter reserves a slot,then releases it only for requests whose profile was verified by protect. Public health calls still count as anonymous even when given a meaningless Bearer header. Failed authentication is not treated as a successful request.
-Every authenticated request still performs the existing Auth/profile validation before the per-user check. No identity/permission cache or JWT/session lifetime change is introduced. The existing in-memory/serverless store behavior remains; this is not a claim of globally distributed quotas or unlimited capacity. Vercel protections remain.
-Deduplicate simultaneous notification fetches for the same signed-in UI identity,in memory only; preserve the30-second cadence,explicit refresh,and discard results after account switch. No cross-user reusable task cache.

Validate with isolated HTTP tests:multiple verified identities behind one IP succeed within their individual budgets;a single identity reaches429atits boundary;anonymous/invalid tokens remain limited;forged identifiers do not choose a budget;role/profile checks and ordinary APIs still work. Use small test-only budgets to avoid flooding production. Test notification concurrency,explicit refresh,account switch,failure retry and interval cleanup. Run affected regression,types,lint/build,then same-SHA protected rollout and a few normal hosted checks.

Required owner approval:the precise abuse/request-budget policy change and its production deployment. Do not implement server rate-limit changes or alter public exposure before that decision. Credential convention remains accepted and is not a blocker. No paid service,SQL,new role or schema change is proposed.
