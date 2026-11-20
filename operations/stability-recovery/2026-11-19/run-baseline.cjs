'use strict';
// Local validation only. Real production configuration is never passed to tests/builds.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const root = path.resolve(__dirname, '../../..');
const target = process.argv[2];
const stage = process.argv[3];
if (stage && !/^phase-[0-9]+(?:-[a-z]+)?$/.test(stage)) throw new Error('Invalid evidence stage');
const evidenceDir = stage ? path.join(__dirname, stage) : __dirname;
fs.mkdirSync(evidenceDir, { recursive: true });
const cases = {
  'client-types': ['client', 'node_modules/typescript/bin/tsc', ['--noEmit', '--incremental', 'false']],
  'server-types': ['server', 'node_modules/typescript/bin/tsc', ['--noEmit']],
  'client-lint': ['client', 'node_modules/eslint/bin/eslint.js', ['.', '--format', 'json', '--output-file', path.join(evidenceDir, 'client-eslint.json')]],
  'server-lint': ['server', 'node_modules/typescript/bin/tsc', ['--noEmit', '--noUnusedLocals', '--noUnusedParameters']],
  'server-tests': ['server', 'node_modules/jest/bin/jest.js', ['--runInBand', '--silent', '--json', '--outputFile', path.join(evidenceDir, 'server-jest.json')]],
  'client-build': ['client', 'node_modules/next/dist/bin/next', ['build']],
  'server-build': ['server', 'node_modules/typescript/bin/tsc', []],
};
if (!cases[target]) throw new Error('Unknown baseline check');
const [folder, executable, args] = cases[target];
const env = {
  ...process.env,
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_SERVICE_ROLE_KEY: 'offline-baseline-placeholder',
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:1',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'offline-baseline-anon-placeholder',
  NEXT_PUBLIC_API_URL: 'http://127.0.0.1:1/api',
  NEXT_TELEMETRY_DISABLED: '1',
  NODE_ENV: target === 'server-tests' ? 'test' : 'production',
};
// Remove unused privileged URL variables so a future imported helper cannot inherit them.
for (const name of Object.keys(env)) {
  if (/^SUPABASE_.*(?:DB|DIRECT|POOLER|DATABASE).*URL$/i.test(name)) delete env[name];
}
const startedAt = new Date().toISOString();
const start = Date.now();
const child = cp.spawn(process.execPath, [path.join(root, folder, executable), ...args], {
  cwd: path.join(root, folder), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
});
const log = fs.createWriteStream(path.join(evidenceDir, `${target}.log`));
child.stdout.pipe(log, { end: false });
child.stderr.pipe(log, { end: false });
const timer = setTimeout(() => { child.kill(); }, 600000);
child.once('error', error => { log.write(`Runner error: ${error.code || 'UNKNOWN'}\n`); });
child.once('close', (code, signal) => {
  clearTimeout(timer);
  log.end();
  const result = {
    check: target, startedAt, finishedAt: new Date().toISOString(),
    durationMs: Date.now() - start, exitCode: code, signal,
    status: code === 0 ? 'PASS' : 'FAIL',
    cwd: folder, command: `node ${executable} ${args.map(a => a.startsWith(__dirname) ? path.basename(a) : a).join(' ')}`,
    productionConfigurationOverridden: true,
    evidence: `${target}.log`,
  };
  fs.writeFileSync(path.join(evidenceDir, `${target}.json`), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
  process.exitCode = code === 0 ? 0 : 1;
});
