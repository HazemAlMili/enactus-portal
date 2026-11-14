# High-Risk Flow Requirements

## Admin and privileged operations
- MFA/step-up where appropriate.
- Explicit privileged policy, not only hidden routes.
- Re-authentication for especially sensitive changes when warranted.
- Audit actor, action, target, timestamp, outcome; do not log secrets.
- Strong CSRF/session protection for browser admin panels.
- Consider approval/dual control for irreversible or high-value operations.

## Payments, credits, refunds, coupons, inventory
- Server calculates authoritative price/discount/tax/entitlement.
- Verify payment provider notifications cryptographically.
- Idempotency for create/capture/refund/credit operations.
- DB uniqueness/atomicity for one-time benefits.
- Reconcile provider state rather than trusting client "success" state.
- Protect race conditions and negative/overflow values.
- Audit value-changing events.

## Password/email/phone/security-setting changes
- Confirm current authentication or step-up according to risk.
- Notify existing verified channel when appropriate.
- Invalidate or bound existing sessions according to policy.
- Do not trust a newly supplied contact channel as proof of prior ownership.

## Data export/download
- Authorization at export creation and retrieval.
- Tenant/user scoping.
- Short-lived signed links or authorized streaming.
- Avoid predictable public object URLs.
- Limit export size/frequency and audit sensitive exports.

## Account deletion/destructive operations
- Strong authorization and deliberate confirmation/re-auth when warranted.
- CSRF protection for cookie-auth web.
- Idempotent semantics.
- Background deletion jobs preserve tenant/owner scope.
- Avoid accidental deletion via GET or link prefetch.

## OAuth/OIDC and third-party login
- Use maintained library.
- Exact redirect URI registration.
- `state` for request correlation/CSRF; `nonce` where OIDC requires it.
- PKCE for public clients/browser-based flows as appropriate.
- Validate issuer, audience, signature, time claims.
- Link external identities safely; avoid email-only account takeover assumptions.

## API keys and service credentials
- Generate with CSPRNG/high entropy.
- Show plaintext once if product requires.
- Store hashed form where only verification is needed.
- Scope permissions and tenant.
- Support rotation/revocation and last-used metadata.
- Never place in URL query string.
