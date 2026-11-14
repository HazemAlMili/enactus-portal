# Security Gates

## Gate A — Before implementation
The agent must be able to state:
1. Who can call this feature?
2. Which resource/tenant is affected?
3. Which input crosses a trust boundary?
4. Which sensitive state/data can change or leak?
5. Which threat packs apply?
6. Which server-side rules are security invariants?

If any answer is unknown and cannot be inferred from the repository/product behavior, record the assumption instead of silently choosing an insecure default.

## Gate B — Before code completion
For every applicable item mark PASS / N/A / BLOCKED:

### Access control
- Authentication requirement explicit.
- Function-level authorization explicit.
- Object-level authorization explicit.
- Property/field-level authorization considered.
- Tenant isolation verified.
- Default deny preserved.

### Input and sinks
- Server-side validation present.
- Query construction safe.
- Command/process execution safe or absent.
- Paths/URLs/files handled safely.
- Output encoding/sanitization appropriate to context.
- Parser/decompression/nesting limits defined.

### Session and request integrity
- CSRF considered for cookie authentication.
- Session/token storage/lifetime/revocation considered.
- Replay/idempotency considered.
- Concurrency/race condition considered.

### Data and secrets
- Sensitive data minimized in response/log/cache.
- Secrets not hardcoded or exposed client-side.
- Cryptography uses approved library/platform primitive.
- Data retention/encryption requirements considered.

### Abuse and availability
- Rate limits/quotas considered.
- Request/pagination/file/query size limits present where needed.
- Timeouts/cancellation/retry bounds present.
- Expensive work queued or bounded.

### Errors and observability
- Security failures fail closed.
- Client errors do not disclose internals.
- Relevant security events are logged.
- Logs do not contain secrets.

### Supply chain/deployment
- New dependencies justified and scanned.
- Lockfile updated intentionally.
- Configuration uses secure production defaults.
- Required environment/IAM/network controls documented.

## Gate C — Verification
Minimum negative testing for a sensitive feature:
- anonymous caller if authentication required;
- authenticated but unauthorized role;
- another user's object;
- another tenant's object when multi-tenant;
- extra protected fields in request body;
- malformed/boundary/oversized input;
- duplicate/replayed request if side effectful;
- concurrent requests if one-time/limited resource;
- dependency timeout/failure path;
- safe logging/error behavior.

Add feature-triggered tests from `TESTING.md`.

## Severity handling
- **Critical/High applicable control missing:** block completion and fix before declaring done.
- **Medium:** fix in the change when practical; otherwise document explicit residual risk and compensating control.
- **Low/Hardening:** implement when low-cost or track explicitly.

The agent must not downgrade severity solely because exploitation appears inconvenient without evidence.
