# Exact derived-counter cleanup scope

Source tracing before the approved hosted write tests found that hour-log aggregate triggers update SQL departments/squads,while deleting a profile does not itself recalculate those cached membership counters. Those SQL tables are not used for current UI roster/ranking calculations. Nevertheless,fixture deletion alone must not leave cached counters affected by testing.

Additional production authorization requested: after deleting the exact approved synthetic identities,within a short transaction using the existing shared advisory lock `(20261019,32)`,recompute only total_hours/member_count of the existing IT department row and any IT squad row actually touched by this run,using remaining current `role=Member` profiles. Capture before-images and exact row UUIDs first;verify original real-profile fingerprints unchanged and all fixture profiles absent. Do not touch PR aggregates unless this run demonstrably changed them.

Any newly created synthetic squad aggregate may be deleted only by its recorded UUID after verifying its unique QA name/department,no remaining profiles with that team,and no preexisting row. Existing squad/department IDs,names and other fields are preserved. No broad cleanup,global repair/recalc,account mutation,schema/RPC/trigger/policy/grant change is authorized by this scope. This is bounded test cleanup,not a silent permanent repair of the membership-counter lifecycle.

Permanent membership-counter synchronization remains a separately documented implementation issue requiring its own exact SQL proposal and regression verification if confirmed by execution. It will not be hidden by a clean test teardown or labelled a resolved production defect.
