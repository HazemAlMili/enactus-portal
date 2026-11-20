# Phase7 — controlled diagnostics

STATUS: PASS locally, 2026-11-20.

Root cause: the old browser helper returned arbitrary Axios response data; unexpected backend catches exposed provider messages or logged whole exceptions. HEAD's helper reproduces the leak with synthetic data. The handoff's raw-message design was reworked.

Changes: central server diagnostics log event/stage/random trace UUID and bounded status/code metadata only. Unexpected responses preserve HTTP500/public message and add controlled metadata. Recruitment retains operation key/retry/predetermined Auth UUID/lease behavior. Browser errors allow documented fields and generic 5xx text. Validation, permissions and successful contracts remain unchanged.

Evidence: phase-7-final/server-jest.json has610passed/0failed/0skipped. Five strict old500-shape assertions now check safe metadata; rollback/no-fallback assertions remain. phase-7/frontend-errors.json has8passed, covering the baseline leak, secret redaction, useful validation and retry identity. phase-7/real-errors.json has3passed on actual Express/Auth/PostgREST/Postgres: injected DB errors roll back, HTTP/log traces correlate, raw messages are absent, retry completes the same UUID. HR18/observer8/department10 mocked UI checks, frontend types/lint and backend lint/build pass. Mocked UI checks are not browser E2E.

Risk: raw provider text is intentionally excluded; separately authorized private platform diagnostics may be needed. Next phase8: compatible dependency fixes, builds/regression/browser checks. No new approval needed for those local corrections; no production write/push/deployment.
