# Public-launch owner decisions — 2026-10-24

The owner requests readiness for real users and explicitly states that email-local-part temporary passwords are accepted and are not a launch blocker. Changing them is optional for users. This supersedes the earlier statement in TEMPORARY_PASSWORD_CHANGE.md that unique passwords must precede public acceptance.

This is an accepted credential risk, not a claim of strong credential security. Do not introduce forced changes,expiry,new password rules,automatic rotations or reset permissions. Existing current-password verification remains. The six-account credential update is already complete; this decision authorizes no additional account mutation.

Email/OTP recovery,SMTP and sender-domain setup remain excluded by the owner. Public signup remains disabled; recruitment remains the approved account-creation flow.

Local and protected production checks are distinct. Preserve evidence of actual deployed SHA,API/DB security,backup/recovery,and unresolved hosted journey/visual limitations. Do not call authenticated HTTP or mocked tests real browser E2E.

No season reset,unscoped cleanup,real-member test mutation,new role/department policy or paid upgrade is authorized. Final removal of the two exact temporary Vercel testing restrictions must be tied to an explicit public-opening decision and the final verification receipt.
