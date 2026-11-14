# Stack Adapter Rules

This skill is stack-agnostic. Translate security intent into the project's native mechanisms.

## Discovery first
Inspect:
- framework version and official security middleware;
- auth/session library;
- ORM/query driver;
- serializer/parser;
- validation library;
- templating/rendering library;
- reverse proxy/gateway;
- package manager/lockfile;
- deployment/IaC.

Prefer project-standard, maintained security mechanisms. Do not add a competing auth/validation/session framework without a clear reason.

## Framework-native preference examples
These are patterns, not mandates:
- use ORM parameters/expressions rather than building query strings;
- use framework authorization policies/guards/decorators/middleware rather than ad-hoc role checks scattered in controllers;
- use framework anti-CSRF support for cookie-authenticated web apps;
- use framework output escaping and safe templating defaults;
- use platform secret/IAM facilities rather than custom encrypted config files;
- use standard OAuth/OIDC libraries rather than hand-coding protocol parsing.

## When framework defaults differ from this skill
1. Verify current official framework guidance.
2. Understand whether the default is intentionally safe in the project's deployment model.
3. Prefer secure framework convention if it achieves the same invariant.
4. Document deviations that weaken an invariant.

## Legacy systems
Do not demand a rewrite solely for stylistic security purity.
Use layered remediation:
- fix reachable high-impact issue first;
- add centralized wrappers/policies;
- reduce privilege and exposure;
- add tests preventing regression;
- migrate incrementally.

## Microservices
Do not assume "internal" means trusted.
- authenticate service identity where needed;
- authorize service-to-service actions;
- validate incoming data at each boundary;
- use least-privilege service accounts;
- protect queues/events from cross-tenant or replay mistakes;
- propagate user/tenant identity only through trusted signed/authenticated context.

## Serverless
- least-privilege function role;
- per-function/environment secrets;
- event source validation;
- concurrency/resource limits;
- no public function URLs unless intentional and authenticated/authorized as required.

## Containers/Kubernetes
When present:
- non-root/minimal image;
- no unnecessary Linux capabilities/privileged mode/host mounts;
- secrets via platform secret mechanism, not image layers;
- network policy and service exposure reviewed;
- resource limits;
- image/dependency scanning and pinned base images/digests where practical.

## Client/mobile/desktop consumers
Never move server authorization into the client because a client is "trusted" or distributed privately. Clients can be modified, automated, or reverse engineered.
