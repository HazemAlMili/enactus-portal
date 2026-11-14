# Reusable Security Engineering Skill

A dynamic, stack-agnostic secure-software-engineering skill for coding agents working on backend and full-stack applications.

## Install
Copy the `security-engineering-skill` directory into the location your coding agent uses for project/global skills, or merge `SKILL.md` into its persistent engineering instructions.

Keep the `references/` directory beside `SKILL.md`; the core skill intentionally delegates detailed scenario catalogs and gates to those files.

## Recommended usage
Use the skill for every feature, refactor, API endpoint, schema change, authentication change, file/network integration, dependency addition, and deployment/security-sensitive configuration change.

The core loop is:
1. discover architecture;
2. inventory feature security context;
3. generate attacker stories from feature triggers;
4. choose secure controls;
5. implement with framework-native primitives;
6. adversarial self-review;
7. run security gates and negative tests;
8. report residual risk.

## Important limitation
No instruction file can guarantee that an application cannot be compromised. Security also depends on deployment, cloud/IAM, secrets, dependency integrity, patching, CI/CD, monitoring, incident response, and human/operational controls. This skill is designed to make secure behavior the default and make missing controls visible before release.
