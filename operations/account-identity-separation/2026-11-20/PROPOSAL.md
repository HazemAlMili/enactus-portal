# Exact account separation — staged operation approved and executed

Owner approved identities: Kareem Mohamed keeps kareem.mohamed@enactus.com as ordinary Head/IT; the separate observer account is Super Admin / superadmin@enactus.com. The earlier hazem.mahmoud suggestion is superseded; no Hazem identity was created.

Original read-only production checks20November found Kareem's existing UUID214bde9b-1cd0-4c2d-a706-3a192480b800,role super_admin,department IT,title System Root,is_highboard=false. No Head/IT and no Auth/profile for superadmin@enactus.com exist. Kareem has13retained recruitment operations;no assigned/issued Missions or own/reviewed hour logs. Those original queries were READ ONLY/ROLLBACK. The subsequently approved staged operation is completed;see PRODUCTION_RESULT.json and BANNED_LOGIN_PROOF.json.

## Minimum staged operation

1. Recheck exact IDs/emails/roles,existing Heads/roots,pending recruitment and current deployment. Save private targeted preimages. Do not run the broad legacy auth:sync script,rename Kareem's email,reset his password or transfer/delete his histories.
2. If separately approved,create only the planned new Auth UUID/email through Supabase Admin API,email confirmed,initial password following the owner's existing temporary-password policy,with a ban until the observer release. Credentials stay private;no hardcoded browser secret. Set an app-metadata operation marker to prove task ownership and support retry. If an identity collision exists,stop;never overwrite an unrelated account.
3. Run profile-split.proposal.sql with the approval marker only after approval. One transaction makes Kareem role=Head,department=IT,title=IT Head,is_highboard=true. Name,email,UUID,password,position,responsibilities,hours/points/history remain. It configures the new distinct UUID as super_admin,department=General,title=System Observer,position=Member,is_highboard=false,is_test=false,empty responsibilities. General denotes the non-IT observer identity and adds no department grant.
4. Synchronize only Kareem's Auth user-metadata role to Head through Admin API,without password/email/session changes;verify stored profile remains the authority. If that separate metadata operation fails,record/retry the exact stage. Auth and public writes are not presented as one cross-system transaction.
5. New root remains unable to log in until the owner authorizes activation after the matching app release. Retry reuses the predetermined UUID/marker. No automatic deletion/rotation/session revoke or new role-management API.

## Confirmed deployment conflict

GET-only Vercel checks still show747f22a on frontend/backend. That source grants super_admin business mutations and IT Head global maintenance. Current branch64bd09b fixes those boundaries but is unpublished. Database role separation alone cannot make the old deployed backend observation-only or remove IT Head inheritance. Creating an active new root now would grant authority contrary to the approved observer policy. No push/merge/deploy is authorized by this account request.

Owner decision:stage the separated accounts now with the NEW root banned until release. This has been executed successfully. Kareem would retain the old deployed Head behavior during staged operation;the final ordinary-Head boundary only applies after the new backend is published. Temporary full root login is not assumed authorized.

## Historical login investigation

Git871050d/e01075a and the parent of9c5bae7 contain the remembered PASSWORD BYPASSED label and a literal password supplied to signInWithPassword for a hardcoded administrative email. Secret values were not printed/copied.9c5bae7/current source requires typed passwords. This was a browser-embedded credential,not verified passwordless identity.

Proposed closest safe experience: password on first login;an already authenticated,server-verified same-account Supabase session may provide a quick continuation without retyping. Missing/expired/other-account sessions must require credentials;never trust typed email/sessionStorage alone. No hardcoded admin password,email-only token issuance or new auth bypass. The owner explicitly approved this session-continuation UI;the local implementation,17focused tests and6actual browser/API journeys passed. Normal first login remains available;no hardcoded password was restored.

Scope: exact account/profile provisioning only,plus a separately selected safe login experience. No production schema/RLS/grant/function changes. Proposal/fixtures stay on codex/stability-recovery-2026-11-20;no automatic new commit/push/merge/deploy.
