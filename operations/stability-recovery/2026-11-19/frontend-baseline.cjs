'use strict';
// Reuse established actual-source harnesses without overwriting historical evidence.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createRequire } = require('module');
const root = path.resolve(__dirname, '../../..');
const sources = [
  ['operations/hr-recruitment-investigation/2026-11-19/hr-ui-review.cjs', 'hr-ui-baseline.json'],
  ['operations/public-launch/2026-10-24/notification-unit.cjs', 'notification-baseline.json'],
];
async function main() {
  for (const [relative, output] of sources) {
    const filename = path.join(root, relative);
    const originalRequire = createRequire(filename);
    const safeFs = Object.create(fs);
    safeFs.writeFileSync = (_historicalPath, data, options) => fs.writeFileSync(path.join(__dirname, output), data, options);
    const result = vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
      require: name => name === 'fs' ? safeFs : originalRequire(name),
      __dirname: path.dirname(filename), __filename: filename,
      process: { argv: [process.execPath, filename], exitCode: 0 },
      console: { log() {} }, setImmediate, Date,
    }, { filename });
    await result;
    const evidence = JSON.parse(fs.readFileSync(path.join(__dirname, output), 'utf8'));
    console.log(JSON.stringify({ source: relative, output, passed: evidence.passed, failed: evidence.failed, browserE2E: false }));
    if (evidence.failed) process.exitCode = 1;
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
