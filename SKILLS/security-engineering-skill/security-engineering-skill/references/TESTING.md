# Security Verification and Testing

Testing must verify security invariants, not reproduce real-world destructive exploitation.

## Baseline automated checks
When supported by the project/tooling:
- unit/integration tests for authorization policy;
- negative API tests;
- SAST/linter security rules;
- dependency/SCA scan;
- secret scan;
- IaC/container scan when infrastructure is part of the repository;
- production build with debug/dev-only features disabled.

## Authorization test matrix
For each protected operation test at least:
- anonymous;
- correct user/role;
- wrong user same role;
- lower privilege;
- another tenant;
- stale/deleted/disabled account if applicable;
- resource in non-editable lifecycle state.

## Input boundary tests
Test:
- empty/null/missing values;
- minimum/maximum lengths and numeric ranges;
- invalid enum/type;
- unexpected fields;
- nested/large collections;
- unicode/normalization edge cases when identifiers/paths/security comparisons depend on them;
- oversized body/header/query/file;
- malformed parser input.

## Injection-safe implementation tests
Do not depend on blocklisting malicious strings. Verify structurally that:
- query values remain parameters;
- dynamic identifiers are allowlisted;
- shell is not invoked with concatenated input;
- templates do not execute user-provided source;
- logs/headers use structured safe APIs.

## XSS/content tests
- rendered user content remains data, not executable markup/script;
- rich-text sanitization strips disallowed active content;
- URL fields enforce accepted schemes/origins;
- unsafe rendering APIs are absent or narrowly wrapped and tested.

## CSRF/session tests
When cookie auth is used:
- state-changing requests reject missing/invalid anti-CSRF proof according to framework design;
- GET/HEAD do not mutate state;
- cookies carry required security attributes in production;
- session ID rotates on login/privilege elevation if the framework/session model requires it.

## File tests
- unsupported type rejected;
- extension/MIME mismatch handled safely;
- oversized file rejected;
- archive expansion/decompression bounded;
- filename/path cannot select arbitrary server path;
- unauthorized user cannot retrieve private upload;
- failed scanner/parser does not default to "safe".

## SSRF/outbound-request tests
- unsupported schemes rejected;
- internal/private/link-local/metadata destinations rejected unless explicitly allowlisted;
- redirects cannot escape destination policy;
- response size/timeouts enforced.

## Business logic/concurrency tests
- repeated operation remains idempotent where required;
- simultaneous requests cannot exceed coupon/credit/inventory/limit invariant;
- invalid state transition rejected;
- stale version/state rejected when optimistic concurrency is used;
- retry after timeout cannot create duplicate side effects.

## Webhook tests
- invalid signature rejected;
- expired/replayed event rejected/deduplicated;
- duplicate valid event is idempotent;
- payload size/schema limits enforced;
- secrets not logged.

## OAuth/OIDC tests
When applicable:
- exact registered redirect URI policy;
- state/nonce validation as protocol requires;
- PKCE for public/browser clients where appropriate;
- issuer/audience/signature/time claims validated;
- tokens are not accepted for the wrong client/resource.

## Resource-consumption tests
- pagination has a hard maximum;
- expensive queries have cost/timeout limits;
- bulk operations have count limits;
- uploads and parsers have size/time/depth limits;
- rate limit behavior is deterministic and does not fail open.

## Error/exception tests
Force safe failure for:
- DB unavailable;
- cache unavailable;
- auth/permission service timeout;
- third-party timeout;
- queue publish failure;
- partial transaction failure.

Confirm the failure does not bypass authorization, duplicate irreversible effects, expose secrets, or leave an invalid privileged state.
