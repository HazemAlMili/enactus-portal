# Local recovery — decisions requiring owner approval

The current request approves observation-only super_admin, standard departmental IT Head authority, safe local implementation and testing, and no production writes/push/deploy. The subsequent owner clarification authorizes implementing the handoff's ideas without waiting for the original developer source. That work will be labelled a new implementation, not integration of unavailable original code.

## P-HR: proposed HR specialty appointments

Current October rule: HR Head/Vice recruit ordinary Member/Member within HR, with no Coordinator title or responsibility appointments. Existing Coordinator and HR-role/TL recruiter scopes remain in force. The historical workflow is evidence, not permission to restore it automatically.

Proposed minimum change requiring approval:

| Actor | Target | Allowed fields | Explicit denials |
| --- | --- | --- | --- |
| Head + HR | Member + HR | Ordinary Member; or Coordinator represented by position=Member and `HR Coordinator - <department>`; or Team Leader with a nonempty unique responsibility array | role=HR/Head/Vice/Board/Director; recruiting outside HR; appointing another recruiter through a forged payload |
| Vice Head + HR | Same as HR Head | Same, if owner approves both actors | Same |
| Existing Coordinator | Member/Member in existing responsible department | Preserve existing ordinary-member recruitment | No Coordinator/TL appointments, leadership roles, foreign scope |
| Existing HR-role / HR Team Leader | Current ordinary-member targets and current department boundaries | Preserve current rule | No new specialty or leadership appointment powers |
| Other department Head/Vice | No new recruitment powers | Existing ordinary Head actions only | No HR appointments |
| super_admin | No recruitment or appointments | Existing authorized reads only | All organizational writes |

For new Coordinator/TL responsibility choices, proposed departments are IT, PM, PR-FR, Organization, Marketing, Multi-Media, Presentation. No new Logistics/UI/UX selection. Legacy PR/FR compatibility will be explicit; existing Auth identities will not be renamed. Existing records will not be automatically edited by the recruitment form.

Preserve Zod validation, controller authorization before any Saga write, operation key/digest and stable Auth UUID, ban-until-finalized, atomic profile/mission finalization, audit behavior and test partition. The representation requires no new role/position Enum.

This proposal does not authorize editing existing members' titles/roles/responsibilities: no current supported edit API was established. Such an API would need its own approved scope if required.

Status: APPROVED LOCALLY by the owner on 2026-11-19 for BOTH HR Head and HR Vice. No production execution implied.

## P-PROVISION: creation and management of Head/Vice accounts

Removing super_admin mutations removes the current leadership-provisioning path. Head IT will not inherit it. No approved replacement is established.

Options for owner selection:

1. Keep in-portal leadership provisioning unavailable in this release and design a separate operator-controlled workflow. Existing Head/Vice accounts continue working. A future operator workflow must authenticate the operator, constrain target roles/departments, preserve account identity/audit and never expose service credentials in the browser. This document does not implement or authorize a new provisioning CLI.
2. Nominate an existing application role and exact target role/department scope. A concrete matrix and negative tests must be approved before adding that capability.

Current phase can implement the explicitly approved observer/Head IT boundary without granting a replacement authority. Leadership provisioning remains BLOCKED until selected.

Status: RESOLVED by the owner on 2026-11-19: the developer provisions the board/Head/Vice directly through an operator-controlled database/Auth workflow, with agent assistance if needed. It is outside the portal's business-role permissions. This task does not run that workflow, create accounts or authorize production writes. Existing leadership accounts remain unchanged; Head IT receives no provisioning authority.
