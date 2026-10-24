# Production candidate — 2026-10-24

This candidate preserves the locally verified Mission/hour/reward behavior, recruitment identity recovery, warning concurrency, approved GAP-29/GAP-31/P1 permission rules, P2 fractional points, P3 password verification and P4 recovery callback guards. It includes compatible dependency fixes and focused regressions. Email/OTP recovery and SMTP are excluded by the owner; no anonymous reset or new administrative reset permission is introduced.

Local evidence retained separately: backend408/408, frontend handler80/80, types/lint/build and dependency checks passed; representative full-system coverage39/39, with documented finite-role/external exclusions. Runtime source was frozen by the preflight manifest and is checked again before staging. No new runtime change is introduced by the release operations.

Production package installation is authorized and complete: exact9SQL source hashes in SQL_INSTALLATION_PROPOSAL.md; eight new service-only RPCs, empty recruitment journal, aggregate locks, API-only RLS/grants and future postgres-owned function defaults. Post-installation verification passed. Existing44tables are unchanged by installation; existing Auth/extension routines and Auth trigger remain unchanged. No reset, repair/recalc invocation or real-account mutation occurred.

Fresh AES-256-GCM/DPAPI backup and full isolated restore passed:44table fingerprints,21catalog groups including189ownership statements. DPAPI unwrap depends on this Windows operator and recovery state; no off-device/portable key escrow is claimed. Private archives/keys/records are ignored and excluded from Git.

Both Vercel projects resumed under temporary deny-all production rules; real HTTP403 verified. Automatic production-domain assignment remains disabled. Data API is enabled by the owner; GET-only smoke verifies service access with zero records, anonymous business denial, RPC schema-cache visibility, hidden Auth schema and signup disabled. Actual authenticated-user direct request/browser acceptance still requires a legitimate hosted session.

SUPABASE_DB_URL and SUPABASE_SERVICE_ROLE_KEY are removed from frontend Production only. Existing Preview targets and Backend configuration are preserved; no privileged value was decrypted or printed.

The next step is same-SHA frontend/backend builds and promotion under the firewall, then enabling the approved tester address. Public reopening remains a separate acceptance decision. Existing production Demo identity is absent; no account is implicitly provisioned.
