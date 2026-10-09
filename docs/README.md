# Project intelligence index

Source baseline **2026-10-09 / `18b9ec5`**; live Supabase/deployment state unverified. Root [README](../README.md) and [API connections](../api_connections.md) are historical; discrepancies: [KNOWN_ISSUES](KNOWN_ISSUES.md).

## Context order

**Applicable [AGENTS.md](../AGENTS.md) → [PROJECT_MEMORY](PROJECT_MEMORY.md) → [CODEBASE_MAP](CODEBASE_MAP.md) → classify actual impact → targeted source/dependencies → additional doc sections for unanswered questions.** This index is optional; its links are choices, not a reading checklist. Apply AGENTS' sufficiency check before additional files, avoid overlapping explanations and stop expansion when supported unless new risks/dependencies arise. Protected work still requires relevant matrix sections and applicable enforcement verification; do not load the whole matrix or all docs by default.

## Select a reference for an unanswered question

| Task | Relevant sections |
| --- | --- |
| Protected action/access/role/scope/assignment/private data | [ROLE_PERMISSION_MATRIX](ROLE_PERMISSION_MATRIX.md): affected roles, reads/action family; [AUTH_AND_SECURITY](AUTH_AND_SECURITY.md): enforcement. Verify backend/applicable accessible SQL; UI separately |
| API | [API_REFERENCE](API_REFERENCE.md): endpoint family/common contract |
| Database | [DATABASE_SUPABASE](DATABASE_SUPABASE.md): table/function/policy/units |
| UI / server | [FRONTEND](FRONTEND.md) / [BACKEND](BACKEND.md): affected modules |
| Cross-feature workflow | [FEATURE_MAP](FEATURE_MAP.md): affected features |
| Architecture / business model | [ARCHITECTURE](ARCHITECTURE.md) / [PROJECT_OVERVIEW](PROJECT_OVERVIEW.md), when needed |
| Setup/checks / discrepancy | [DEVELOPMENT_GUIDE](DEVELOPMENT_GUIDE.md) / [KNOWN_ISSUES](KNOWN_ISSUES.md): relevant entries |

## Evidence and maintenance

**Verified** = accessible source/config/SQL, not hosted runtime; **Inferred** = indirect interpretation; **Unverified** = further access/tests/requirements needed. Permission Allowed/Denied/Conditional/Not verified applies to its named layer; UI denial does not establish API denial.

Synchronize only materially affected maps/memory/permissions/contracts after implementation. [Coverage/validation](KNOWN_ISSUES.md#coverage-and-verification) records the original audit, not a new audit by this optimization.
