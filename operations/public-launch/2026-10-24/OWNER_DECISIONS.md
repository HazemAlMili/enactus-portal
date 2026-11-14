# Public-launch owner decisions — 2026-10-24

The owner requests readiness for real users and explicitly states that email-local-part temporary passwords are accepted and are not a launch blocker. Changing them is optional for users. This supersedes the earlier statement in TEMPORARY_PASSWORD_CHANGE.md that unique passwords must precede public acceptance.

This is an accepted credential risk, not a claim of strong credential security. Do not introduce forced changes,expiry,new password rules,automatic rotations or reset permissions. Existing current-password verification remains. The six-account credential update is already complete; this decision authorizes no additional account mutation.

Email/OTP recovery,SMTP and sender-domain setup remain excluded by the owner. Public signup remains disabled; recruitment remains the approved account-creation flow.

Local and protected production checks are distinct. Preserve evidence of actual deployed SHA,API/DB security,backup/recovery,and unresolved hosted journey/visual limitations. Do not call authenticated HTTP or mocked tests real browser E2E.

No season reset,unscoped cleanup,real-member test mutation,new role/department policy or paid upgrade is authorized. Final removal of the two exact temporary Vercel testing restrictions must be tied to an explicit public-opening decision and the final verification receipt.

Subsequent explicit decisions on2026-10-24: the owner approved the precise rate-limit correction, testing and production deployment; completed at747f22a. After the protected verification report and disclosed Demo/browser limitations, the owner answered “أوافق على الفتح العام المحدد” to removing only the two named temporary Vercel gates. This authorizes PUBLIC_OPENING_PROPOSAL.md, preserving all other protections and Supabase/account settings. Execution status is established by public-opening.json and post-opening verification, not by this approval record alone.
