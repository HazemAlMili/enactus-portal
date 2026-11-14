# Secure Defaults

Use framework-native equivalents. Exact flags vary by stack.

## Authentication and account security
- Prefer mature identity/auth libraries or an external IdP over custom protocols.
- Require MFA/step-up for privileged/admin and other high-impact operations where appropriate.
- Rate-limit login, reset, verification, OTP, and registration abuse paths.
- Prevent account enumeration when it materially helps attackers.
- Passwords: use an approved password hashing API with current parameters; never reversible encryption.
- Rotate/revoke sessions after password reset or privilege change according to the product's policy.

## Sessions and browser credentials
- Prefer server-managed sessions or a BFF pattern for browser apps when suitable.
- Authentication cookies: `HttpOnly`, `Secure`, and the strictest `SameSite` compatible with required flows.
- Set narrow Domain/Path and bounded lifetime.
- Rotate session identifier after authentication and privilege elevation.
- Do not put long-lived access/refresh tokens in `localStorage` or `sessionStorage` by default.
- Protect cookie-authenticated state-changing requests against CSRF.

## Authorization
- Default deny.
- Enforce on server for every protected operation.
- Check action + object/resource + property/field when applicable.
- Derive principal/tenant from trusted auth context, not request body.
- Centralize reusable policy but keep final enforcement at the protected operation/data boundary.
- Add negative tests for another user, another tenant, and lower privilege.

## Input validation
- Validate type, length, range, format, cardinality, nesting/depth, and business invariants.
- Prefer allowlists for finite sets.
- Normalize/canonicalize only where required and do it consistently before relevant checks.
- Apply request body/header/query/file size limits.
- Treat third-party/internal service data as untrusted at the receiving boundary.

## Output and rendering
- Use auto-escaping templates/frameworks.
- Use context-specific encoding for HTML, attribute, JS, CSS, URL contexts.
- Sanitize with a maintained library only if accepting rich HTML is a product requirement.
- Avoid unsafe DOM APIs and direct HTML injection.
- Use a Content Security Policy appropriate to the application as defense-in-depth.

## Database/data access
- Parameterized queries/ORM safe APIs only.
- Allowlist dynamic identifiers/sort fields that cannot be parameterized.
- Dedicated least-privileged DB account; no application use of DB superuser.
- Enforce critical uniqueness/integrity rules in the DB as well as application logic.
- Use transactions/atomic updates for security/business invariants.

## CORS
- Default same-origin/no CORS.
- Allowlist exact trusted origins when cross-origin access is required.
- Never combine credentialed CORS with wildcard origins.
- Restrict methods/headers to necessary values.

## HTTP security
- HTTPS only in production; do not disable certificate validation.
- HSTS after confirming HTTPS-only deployment and subdomain implications.
- `Content-Type` correct and `X-Content-Type-Options: nosniff` where appropriate.
- `Content-Security-Policy` tailored to the application.
- `frame-ancestors` to prevent unwanted framing.
- Appropriate `Referrer-Policy` and permissions policy where applicable.
- Sensitive/private responses: explicit no-store/private caching as needed.

## Error handling
- Generic external error messages.
- No stack traces, secrets, SQL, filesystem paths, internal service topology, or raw provider errors to clients.
- Security checks fail closed.
- Timeouts, cancellations, partial failures, and retries must preserve authorization and business invariants.

## Logging and audit
Log, with structured fields where practical:
- authentication success/failure and lockout/throttling events;
- authorization failures;
- sensitive admin/security changes;
- suspicious validation failures;
- webhook signature/replay failures;
- critical business state transitions;
- security-relevant configuration changes.

Do not log raw:
- passwords;
- session identifiers;
- access/refresh tokens;
- API/private keys;
- reset/magic-link tokens;
- database connection strings;
- unnecessary sensitive personal records.

Protect log integrity and access. Correlation IDs must not themselves become secrets.

## Secrets and cryptography
- Secrets from secret manager/environment injection appropriate to platform; never committed to repo.
- Separate secrets per environment and service where feasible.
- Rotation and revocation must be possible.
- Use CSPRNG for security tokens.
- Use maintained crypto libraries and modern platform recommendations.
- Never create custom encryption/token/signature algorithms.

## File handling
- Allowlist required file types.
- Validate content independently of filename/Content-Type.
- Generated server-side filename/key.
- Size, count, dimension, archive expansion and processing time limits.
- Isolated/non-executable storage.
- Authorized download endpoint or short-lived signed URLs according to requirements.
- Malware/CDR scanning when risk/data type warrants it.

## Outbound requests / SSRF
- Prefer allowlisted destinations.
- Restrict schemes and ports.
- Resolve and reject disallowed internal/link-local/metadata IP ranges.
- Disable or revalidate redirects.
- Egress network controls where possible.
- Response size and timeout limits.

## Webhooks
Inbound:
- authenticate/signature verify;
- freshness/replay protection;
- idempotency;
- body/schema/size limits.

Outbound:
- sign + timestamp + unique event ID;
- SSRF-safe destination handling;
- bounded retries and dead-letter handling;
- no secret leakage in logs.

## Rate limiting and abuse resistance
- Limit by appropriate identity dimensions (account/API key/IP/device/tenant) rather than IP alone where possible.
- Protect login/reset/OTP, write-heavy operations, expensive search/export, uploads, verification endpoints, and business flows.
- Use hard server-side maximums in addition to rate limits.

## Dependency and supply-chain defaults
- Commit lockfiles where ecosystem supports them.
- Minimize dependencies and build plugins.
- Run dependency/SCA scan in CI.
- Run secret scanning in CI and pre-commit where feasible.
- Review new dependencies for maintenance/reputation/necessity.
- Pin CI actions/build images to trustworthy immutable versions/digests where feasible.
- Generate an SBOM for production artifacts when practical.

## Infrastructure/runtime defaults (when in scope)
- Private DB/cache/queue by default; expose only required network entry points.
- Run services/containers as non-root where possible.
- Read-only filesystem and dropped capabilities where practical.
- Separate environments/accounts/projects.
- Least-privileged cloud/IAM roles.
- Encrypt sensitive backups and test restore.
- No debug/admin consoles publicly exposed.
