# Demo — separate proposal, no implementation authorized

The owner explicitly chose to retain TRY DEMO MODE while a separate proposal is prepared. Its referenced visitor identity is currently absent; ordinary team login works independently. No guest account,role grant,password reset,SQL or UI removal is performed here.

Reusing the existing fixed-account handler on the real database is insufficient for a safe public read-only Demo. The supported roles are real organizational roles; a Member identity still has legitimate own-profile/hour/task mutations,and Supabase Auth allows its own account operations. A UI-only read-only flag would not secure those APIs or Auth. Do not provision an HR/admin identity or infer a new role from the word guest.

The minimum proposed scope for a future decision is a visibly labelled read-only Demo using synthetic snapshots,without a Supabase Auth identity or production-data API access. Reuse the existing presentation/components where practical,show explicitly fake members/missions/points,and disable mutations with clear Demo labels. Do not silently replace the current team workflow or claim this demonstrates live persistence. Exact screens/interactions must be selected before implementation; this is a separate feature ticket.

If the owner wants an interactive live Demo instead,first approve a distinct isolated environment and its supported role/actions,reset/recovery/abuse behavior and Auth-account protections. This is a larger authorization/security design,not part of public team launch. Existing local QA fixtures are not public Demo accounts or an approved public security model.

Pending decision: choose snapshot read-only scope versus isolated live Demo,and the required screens/actions. Current owner instruction is to keep the existing button; its unavailable visitor-login behavior remains a disclosed UX limitation,not an invented permission grant.
