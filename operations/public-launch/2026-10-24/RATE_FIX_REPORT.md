# Approved shared-network request correction

Owner approved the precise request-budget correction, testing, Commit/Push and protected production deployment on2026-10-24. This approval does not remove the temporary public-opening gate.

The previous global100requests/IP/15minutes made users on one Wi-Fi share a single allowance. Simultaneous hidden desktop/mobile notification hooks also issued duplicate task requests. Hosted headers established the current limit; an isolated HTTP fixture reproduced exhaustion. No production load flood was used.

The global limiter now reserves an IP slot and releases it only after the existing Supabase identity and stored-profile validation succeeds. A separate allowance uses that verified profile UUID. Invalid tokens, missing profiles and public requests retain the IP allowance. No client-selected identity, role cache, proxy trust change, session change, database migration or permission change is introduced. Threshold/window remain100/15minutes in production and1000/15minutes otherwise. The existing process-memory store and transient protection against simultaneous pending requests remain; this is not a distributed capacity claim.

Notification hooks share only an in-flight same-account request. Explicit refresh still fetches fresh data, later intervals refetch, rejected requests clear the entry, and switched-account responses are discarded. Cadence remains30seconds. Error logging no longer prints request objects containing bearer headers.

## Verification

- Full offline/isolated backend Jest:434PASS,0FAIL,27suites (`backend-all.json`); includes9request-limit HTTP cases and existing permission/business regressions.
- Focused request-limit/auth tests:17PASS (`rate-unit.json`). SDK identity/profile operations are mocked in these HTTP tests; real hosted identity checks remain separate.
- Actual notification hook with mocked React/API:7PASS (`notification-after.json`). Before correction, two mounts issued two requests (`notification-before.json`).
- Server lint/type checks and build:PASS. Client full lint, TypeScript without incremental state, production build:PASS.
- Existing hosted actual Auth/Express/Postgres acceptance:49PASS with exact3synthetic-account cleanup (`hosted-acceptance.json`); not rerun merely for this middleware correction.
- Current candidate hosted deployment and small normal-auth read checks are recorded separately in `promotion.json` and `hosted-verification.json` after rollout. These files, not this pre-rollout report, establish installation.
- Browser visual interaction:NOT TESTED in this continuation because local browser use is disabled in Work settings. HTTP/static artifact checks do not substitute for visual interaction.

No production role, password, business data, SQL, RLS, signup or firewall change belongs to this correction. Demo button remains unchanged as explicitly requested. Unrelated existing working-tree edits and private archives are excluded from the commit.
