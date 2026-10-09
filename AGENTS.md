# Enactus Portal — agent instructions

Source is authoritative; docs are navigation, not proof of unchanged behavior. Knowledge baseline: 2026-10-09 / `18b9ec5`. **Start with minimal context; expand only when justified.**

## Mandatory entry and task routing

1. **Instructions:** read root `AGENTS.md` and applicable nested instructions.
2. **Memory:** read [PROJECT_MEMORY](docs/PROJECT_MEMORY.md) for architecture, terminology, modules and constraints.
3. **Navigation:** read [CODEBASE_MAP](docs/CODEBASE_MAP.md); locate the feature, exact source entries, database, shared/access-control dependencies and tests.
4. **Classify actual impact before additional docs:** Frontend-only, Backend/API, Database, Roles/Permissions, or Cross-feature/Architecture. Categories can overlap; revise them when source reveals additional effects. A UI request is not Frontend-only if it changes access, contracts or data scope.
5. **Inspect targeted source first:** use mapped implementation files; trace necessary callers/imports/shared/downstream dependencies and authorization boundaries. Verify important claims against current code before implementation. Expand for missing information, dependencies, security implications or inconsistencies, without artificial file-count limits.
6. **Fill evidence gaps selectively:** open additional documentation only for an unanswered question, information not already established, or wider implications. Use the routing table as options, not a reading checklist. Protected work still requires the relevant permission-matrix sections and every applicable enforcement check; source-first does not waive them. [docs/README](docs/README.md) is optional routing.

Avoid overlapping explanations, unrelated implementations, unnecessary rereads and routine repository-wide scans. Use `rg`, excluding dependencies/generated output/caches (including tracked `node_modules/`, `.next/`, `dist/`). Broad investigation is appropriate for major architecture work or insufficient maps.

## Task-aware documentation choices

| Actual impact | Open only the sections needed to answer the question |
| --- | --- |
| Frontend-only | [FRONTEND](docs/FRONTEND.md) if component/state conventions remain unclear; reclassify access/visibility changes as permission-sensitive |
| Backend/API | [API_REFERENCE](docs/API_REFERENCE.md) for missing contract information **or** [BACKEND](docs/BACKEND.md) for missing module/middleware context; read both only for distinct unanswered questions |
| Database | [DATABASE_SUPABASE](docs/DATABASE_SUPABASE.md) affected relationships/functions/policies/units; current scripts/queries remain the evidence |
| Roles/Permissions, including protected action/scope/assignment/private data | Required [ROLE_PERMISSION_MATRIX](docs/ROLE_PERMISSION_MATRIX.md) affected roles/read/action scopes; [AUTH_AND_SECURITY](docs/AUTH_AND_SECURITY.md) only for needed enforcement/boundary context |
| Cross-feature/Architecture | [FEATURE_MAP](docs/FEATURE_MAP.md) for an unclear workflow **or** [ARCHITECTURE](docs/ARCHITECTURE.md) for an unclear boundary; follow mapped dependencies first |

For setup/checks or discrepancies, consult relevant [DEVELOPMENT_GUIDE](docs/DEVELOPMENT_GUIDE.md) / [KNOWN_ISSUES](docs/KNOWN_ISSUES.md) entries only when needed. Never automatically load all docs or the whole permission matrix.

## Context sufficiency check

Before opening another document **or source file**, ask:

- What question remains unanswered?
- Why is this file relevant to that question or dependency?
- Can evidence already inspected answer it?
- Is new verification necessary for correctness or security?

Reuse established evidence; inspect additional material when those answers justify it. Stop expanding when impact reasoning and applicable permission checks are sufficiently supported, recording inaccessible/uncertain evidence. New dependencies, contradictions or risks reopen investigation; stopping context expansion does not replace implementation or validation.

## Safety, implementation and validation

- Protected work: identify roles, department/team scope, ownership/state/test partition; inspect route **and controller** authorization; verify backend and relevant accessible Supabase policies. Treat UI visibility/sessionStorage separately. Never unintentionally weaken permissions; establish intended rules before changing them or fixing known gaps. Service-role queries bypass RLS; middleware grants, including super_admin, do not prove downstream authority.
- Follow existing patterns; preserve unrelated behavior, time units, response mappings and task-group/reward dependencies from memory. Avoid unnecessary refactors. Documentation tasks authorize docs only.
- Never print env contents/credentials/tokens/keys/connection strings; document names only and keep privileged keys server-side. Do not run SQL, account sync/repair, cleanup/admin mutations or deployment to validate docs; require task-appropriate authorization for those operations.
- Run relevant feasible checks, review affected permissions/docs, report results and unresolved risks. Packages install separately; commands run in `client/` or `server/`, not root. Use `npm run dev`, client `npm run lint`, local `tsc --noEmit` (client: `--incremental false`), and selected existing Jest tests; Windows binaries use `.cmd`. DEVELOPMENT_GUIDE covers installation/build/start and safe test selection: full Jest includes a Supabase health request; avoid production accidentally.

## Selective maintenance

Update only materially affected knowledge: features/moves → CODEBASE_MAP/FEATURE_MAP; roles/permissions → matrix/security (check every relevant layer); contracts → API reference; schema → database doc; UI/server → frontend/backend; major architecture/business concepts → architecture/PROJECT_MEMORY. Keep maps, memory and permissions synchronized without rewriting all docs for a small change. Update AGENTS.md only for project instructions; use real repository-relative paths and useful symbols.
