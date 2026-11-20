# Dependency security triage — 2026-11-20

Actual npm registry audit evidence: client-audit.json/server-audit.json before; phase-8/client-audit-final.json and server-audit.json after. No Critical finding at baseline or after. Both original High findings refer to the same follow-redirects advisory path.

| Finding | Installed before → final | Reachability / decision | Result |
|---|---|---|---|
| Next cache information disclosure, GHSA-mfr8-8qww-v76h / GHSA-vc7v-qv4w-wrv8 |16.4.2→16.4.5|No `use cache`, `unstable_cache` or rootParams calls found in application source. Compatible patch also removes the reproducible SecurityFatalError build gate.|FIXED;production build PASS|
| follow-redirects GHSA-mrwp-f3q8-3g9p |1.16.1→1.16.3, client/server Axios1.20.0|Node HTTP redirect/custom-sensitive-header cross-realm path; Axios normalizes supplied arrays, so application exploitability was not demonstrated. Registry rates High, maintainer Moderate. Compatible patch retained all features.|FIXED;no High remains|
| minimatch globparts amplification |Client vulnerable tooling chain→typescript-eslint8.73.0;server remains10.2.6 under glob|Patched11.0.1is a major change for existing server parents. Attacker-controlled pattern plus optimizationLevel≥2is the maintainer's prerequisite. No user glob/pattern endpoint exists. Build/test inputs are trusted project files.|Client FIXED;server Moderate retained,not hidden|
| glob AbortSignal walk cancellation |Server13.0.6(Vercel NFT),other Jest glob copies remain|Maintainer affects9..14.0.1,fix14.0.2. NFT's `out/analyze.js` asset walk has no AbortSignal and uses source-derived paths. No app import/call of glob/NFT or request-controlled pattern. Jest is test-only;Vercel builder is build tooling despite its dependency classification.|Moderate toolchain exposure retained|

Final counts:client0/0/0Critical/High/Moderate;server0/0/12(the12include transitive parent advisories,not12distinct vulnerabilities). No demonstrated remaining Critical/High defect in this local scope. `npm audit fix --force` suggests incompatible Jest29.7/Vercel5.1.15downgrades; these were not applied. Major glob/minimatch overrides were not imposed on their parents. Follow upstream compatible releases; keep CI/build inputs trusted. This is a bounded reachability assessment, not proof against all future uses of these packages.

Primary sources checked:
- [Next cache advisory](https://github.com/vercel/next.js/security/advisories/GHSA-mfr8-8qww-v76h) and [nested cache advisory](https://github.com/vercel/next.js/security/advisories/GHSA-vc7v-qv4w-wrv8):affected16.3..16.4.4,patched16.4.5.
- [follow-redirects advisory](https://github.com/follow-redirects/follow-redirects/security/advisories/GHSA-mrwp-f3q8-3g9p):cross-realm sensitiveHeaders stripping.
- [glob advisory](https://github.com/isaacs/node-glob/security/advisories/GHSA-3g3m-2fjr-6pw4):AbortSignal prerequisite and14.0.2fix.
- [minimatch advisory](https://github.com/isaacs/minimatch/security/advisories/GHSA-g3hv-75wg-m249):pattern amplification and11.0.1fix.

Actual commands: `npm install next@16.4.5 --save-exact`, compatible dependency updates, `npm audit --json`, `npm ls ... --json`, full backend suite/types/lint/build and real browser/API regression. Playwright1.65.1was installed under ignored task-private tooling only; it is not an application dependency. Current hosted deployment remains the earlier version, not these local patched files.
