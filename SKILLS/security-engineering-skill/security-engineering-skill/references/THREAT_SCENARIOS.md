# Dynamic Threat Scenario Catalog

Use this catalog to generate feature-specific attacker stories. Do not apply every item blindly; trigger categories based on actual data flow, trust boundaries, and business behavior.

## 1. Access control and isolation

### Object-level authorization (BOLA / IDOR)
Trigger: a request references an object by ID, slug, key, filename, URL, or opaque identifier.

Attacker stories:
- A normal user substitutes another object's identifier.
- A user enumerates predictable identifiers.
- A user accesses a soft-deleted, archived, draft, or private object.
- A user obtains metadata through a secondary endpoint even if the primary endpoint is protected.

Required controls:
- authorize the specific object and action server-side;
- scope data access to the authenticated principal/tenant where possible;
- do not treat UUID/opaque IDs as authorization;
- test horizontal and vertical privilege escalation.

### Function-level authorization
Trigger: admin/moderator/manager/internal operations or role-specific routes.

Attacker stories:
- A normal user calls an admin endpoint directly.
- A user changes method/path/version to reach an equivalent privileged function.
- A stale token retains privilege after role removal.

Required controls:
- centralized role/policy checks;
- default deny;
- immediate or bounded privilege revocation behavior;
- audit sensitive administrative actions.

### Property-level authorization / mass assignment
Trigger: request body maps to entity/model fields.

Attacker stories:
- Caller adds `role`, `isAdmin`, `ownerId`, `tenantId`, `status`, `price`, `credit`, `approved`, or hidden fields.
- Caller reads fields that should be internal-only.

Required controls:
- dedicated input/output DTOs;
- allowlist mutable and visible fields;
- derive protected values server-side;
- field-level tests.

### Multi-tenant isolation
Trigger: SaaS or tenant/workspace/organization scoped data.

Attacker stories:
- Cross-tenant ID substitution.
- Cache key omits tenant ID.
- Search/export/job/object storage query omits tenant scope.
- Background job executes with wrong tenant context.

Required controls:
- tenant context from trusted identity/session;
- query-level tenant scoping or DB isolation strategy;
- tenant included in cache/object-storage keys and authorization;
- cross-tenant negative tests.

## 2. Injection and interpreter boundaries

### SQL/NoSQL/search/LDAP injection
Trigger: untrusted input influences query structure.

Attacker stories:
- Input changes operators, filters, projection, sorting, aggregation, or query syntax.
- Dynamic column/table/property names bypass parameterization.

Required controls:
- parameterized APIs/ORM query builders;
- allowlist identifiers that cannot be parameterized;
- strong typing and input bounds;
- least-privileged DB account.

### OS command injection
Trigger: process execution, CLI tools, media converters, system utilities.

Attacker stories:
- Arguments are interpreted as shell syntax or flags.
- Filename begins with a dangerous option.

Required controls:
- avoid shell invocation;
- use process APIs with separated arguments;
- fixed executable allowlist;
- sandbox/least privilege;
- input and path constraints.

### Server-side template / expression / code injection
Trigger: user content enters executable template/expression/eval context.

Required controls:
- never evaluate user-controlled template/code source;
- use logic-less or safely configured templates;
- sandbox only as defense-in-depth, not primary trust boundary.

### Header/CRLF/log injection
Trigger: untrusted values enter headers or logs.

Required controls:
- platform header APIs;
- reject control characters where applicable;
- structured logging and safe encoding.

## 3. Browser and content security

### XSS / HTML injection
Trigger: user/third-party content is rendered in HTML, attributes, URLs, JS, CSS, SVG, Markdown, rich text.

Attacker stories:
- Stored content executes for another user/admin.
- URL or attribute context bypasses generic HTML escaping.
- "safe HTML" feature allows active content.

Required controls:
- auto-escaping templates/framework rendering;
- context-specific output encoding;
- sanitize only when HTML must be accepted;
- strong CSP as defense-in-depth;
- avoid unsafe DOM sinks.

### CSRF
Trigger: browser automatically sends authentication credentials (especially cookies) on state-changing requests.

Attacker stories:
- Another origin causes a logged-in browser to change state.
- Sensitive operation is exposed through GET or accepts form-compatible content unexpectedly.

Required controls:
- framework CSRF defense/tokens for cookie-authenticated state changes;
- SameSite cookies as defense-in-depth;
- verify Origin/Fetch Metadata where appropriate;
- never use GET for state changes.

### Clickjacking / UI redress
Trigger: sensitive web UI can be framed.

Required controls:
- CSP `frame-ancestors` and/or equivalent frame protections;
- explicit exceptions for legitimate embedding.

### Open redirect
Trigger: redirect destination is user-controlled.

Required controls:
- local path redirects or destination allowlists;
- never rely on substring/domain-suffix tricks.

## 4. Authentication, account recovery, and sessions

### Credential attacks
Trigger: login or credential verification.

Attacker stories:
- brute force, password spraying, credential stuffing;
- username/account enumeration;
- automated registration abuse.

Required controls:
- rate limits and adaptive controls;
- MFA/step-up for privileged/high-risk accounts;
- generic externally visible failure messages where enumeration matters;
- security event logging.

### Password storage
Required controls:
- use framework/library password hashing with a modern memory-hard/password KDF (prefer Argon2id when supported; otherwise an approved platform default such as bcrypt/PBKDF2 with current parameters);
- unique salt managed by library;
- rehash on login when parameters are outdated.

### Reset/verification/magic-link flows
Attacker stories:
- predictable or reusable tokens;
- token leaks through URLs/referrers/logs;
- reset does not revoke sessions when policy requires;
- enumeration through timing/message differences.

Required controls:
- cryptographically random, single-purpose, short-lived, single-use tokens;
- bind to account and intended action;
- invalidate safely after use/change;
- throttle issuance and verification.

### Session/token theft and replay
Trigger: session cookie, bearer token, refresh token, JWT, API key.

Required controls:
- secure transport;
- cookies `HttpOnly`, `Secure`, appropriate `SameSite`;
- rotate session identifiers after authentication/privilege changes;
- bounded lifetime and revocation strategy;
- do not put sensitive claims in signed-but-unencrypted tokens;
- validate issuer/audience/algorithm/time claims for structured tokens;
- avoid long-lived browser-accessible credentials.

## 5. Files, paths, parsers, and storage

### File upload
Trigger: upload/import/attachment/avatar/document/media/archive.

Attacker stories:
- executable/active content upload;
- parser exploit;
- huge file/storage exhaustion;
- zip/decompression bomb;
- overwrite/path manipulation;
- public retrieval leaks private files.

Required controls:
- allowlist business-required types;
- inspect content/signature, not only extension/Content-Type;
- generated storage name;
- size/count/dimension/decompression limits;
- store outside executable webroot or in isolated object storage;
- malware/CDR scanning when risk warrants;
- authenticated/authorized retrieval.

### Path traversal / object key abuse
Trigger: user-controlled filename/path/storage key/archive entry.

Required controls:
- resolve/canonicalize then enforce allowed base directory/bucket namespace;
- avoid direct filesystem mapping when IDs can map server-side;
- reject absolute paths and traversal semantics;
- protect symlink/race cases where relevant.

### Unsafe deserialization
Trigger: untrusted serialized objects, polymorphic JSON/XML/binary formats.

Required controls:
- deserialize into explicit schemas/DTOs;
- disable arbitrary type activation;
- validate size/depth/count;
- avoid native object serialization formats for untrusted traffic.

### XML / entity expansion
Trigger: XML/SVG/office/document parsers.

Required controls:
- disable external entities/DTDs unless explicitly required and safely configured;
- parser resource limits;
- no network/file resolution from untrusted documents.

## 6. Network and server-side request behavior

### SSRF
Trigger: server fetches or connects to a URL/host supplied directly or indirectly by user data.

Attacker stories:
- requests to loopback/private/link-local/cloud metadata/internal services;
- redirect chain escapes validation;
- DNS resolution changes target;
- alternate IP representations bypass filter.

Required controls:
- prefer destination allowlist;
- validate scheme/host/port and resolved IP;
- block internal/link-local/metadata networks unless explicitly needed;
- revalidate redirects or disable them;
- outbound network segmentation/egress rules;
- tight time/size limits.

### Webhook receiver
Required controls:
- verify provider signature/authentication using raw body as required;
- freshness/replay protection;
- idempotency/deduplication;
- strict schema and payload size limits;
- queue slow processing after verification.

### Webhook sender
Required controls:
- sign requests with rotatable secret or asymmetric scheme;
- include timestamp/unique event ID;
- SSRF controls on configurable destinations;
- redact secrets from logs;
- safe retry/idempotency semantics.

### Unsafe consumption of third-party APIs
Required controls:
- treat upstream data as untrusted;
- schema/type/range/size validation;
- timeouts and bounded retries;
- avoid reflecting upstream errors/secrets;
- authenticate the upstream endpoint and verify TLS.

## 7. Business logic, concurrency, and abuse

### Workflow bypass
Trigger: multi-step state transitions.

Attacker stories:
- final step called before prerequisite;
- stale state used after cancellation/revocation;
- direct API call bypasses UI order.

Required controls:
- explicit server-side state machine/invariants;
- authorization and validation at every transition;
- transactional state changes.

### Replay / double spend / duplicate action
Trigger: payment, refund, coupon, invitation, order, inventory, credits, email send, provisioning.

Required controls:
- idempotency keys or unique operation constraints;
- atomic transaction/conditional update;
- replay window and dedupe strategy.

### Race condition / TOCTOU
Attacker stories:
- concurrent requests pass the same pre-check then both mutate state.

Required controls:
- DB constraints, atomic updates, transactions/locking/version checks;
- do not rely on read-then-write without concurrency control for security invariants.

### Resource consumption / application-layer DoS
Trigger: search, export, regex, image/PDF processing, graph queries, bulk operations, pagination, login, upload.

Required controls:
- per-request limits;
- pagination and hard caps;
- timeouts/cancellation;
- rate/quotas by identity and appropriate network dimension;
- queue expensive work;
- safe regex/parsers;
- cost/depth/complexity limits.

## 8. API-specific scenarios

### Excessive data exposure
- return explicit response DTOs;
- minimum necessary fields;
- protect debug/internal metadata.

### Pagination/filter/sort abuse
- hard maximum page size;
- allowlist sortable/filterable fields;
- avoid attacker-controlled expensive query plans.

### API inventory/version drift
- remove/deactivate obsolete endpoints;
- ensure old versions have equivalent auth controls;
- document externally exposed services.

### GraphQL
- resolver-level authorization;
- object/field-level authorization;
- query depth/complexity/cost limits;
- bound aliases/batching/list sizes;
- control introspection according to environment/threat model rather than assuming it is the primary defense.

## 9. Realtime channels

### WebSocket/SSE
- authenticate handshake and connection;
- validate `Origin` where browser cross-site connections matter;
- authorize each privileged message/action;
- revalidate long-lived permissions when required;
- message size/rate limits;
- do not treat connection establishment as perpetual authorization.

## 10. Data protection and privacy

Attacker stories:
- secrets/PII leak through logs, exports, analytics, caches, URLs, browser storage, backups, object metadata, exception traces.

Required controls:
- minimize collected/stored data;
- classify sensitive fields;
- encryption in transit and appropriate at-rest/key controls;
- retention/deletion rules;
- access audit for sensitive records;
- never cache private responses publicly.

## 11. Security configuration and exceptional conditions

Attacker stories:
- debug mode or default credentials in production;
- permissive CORS/security headers;
- error fallback bypasses auth/validation;
- timeout/retry duplicates a sensitive action;
- partial transaction leaves privileged or paid state inconsistent.

Required controls:
- production-safe configuration defaults;
- explicit environment separation;
- fail closed for security policy;
- transactional/compensating design for partial failure;
- bounded retries with idempotency;
- generic client errors + detailed internal telemetry.

## 12. Supply chain and CI/CD

Attacker stories:
- vulnerable/malicious direct or transitive dependency;
- dependency confusion/typosquatting;
- compromised build action/plugin;
- secrets leaked to fork/PR/build logs;
- artifact differs from reviewed source.

Required controls:
- lockfiles/pinning according to ecosystem;
- trusted registries and namespace controls;
- SCA/vulnerability scanning;
- minimize build plugins/actions and pin immutable versions where supported;
- short-lived least-privileged CI credentials;
- protect release branches and environments;
- generate SBOM for production releases where practical;
- verify/sign artifacts according to deployment risk.

## 13. Optional AI/LLM feature pack
Trigger only when the application includes LLMs/agents/RAG/tool calls.

Attacker stories:
- prompt injection changes tool behavior;
- retrieved/user content is treated as trusted instruction;
- model output causes privileged side effect;
- secrets/system prompts/data leak through model context;
- unbounded token/tool usage causes cost/resource abuse.

Required controls:
- treat model input/output as untrusted data;
- enforce authorization in tool/API layer independently of model intent;
- least-privilege tool credentials;
- validate structured output before side effects;
- separate instructions from retrieved/user content where possible;
- quotas, budgets, timeouts, and human confirmation for high-impact actions.
