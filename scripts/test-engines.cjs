const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const esbuild = require('esbuild');

const specEntry = path.resolve(__dirname, '../src/modules/notifications/__tests__/engines.spec.ts');
const result = esbuild.buildSync({
  entryPoints: [specEntry],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  logLevel: 'silent',
});

const tmpFile = path.join(os.tmpdir(), 'co_notifications_spec_' + process.pid + '.cjs');
try {
  fs.writeFileSync(tmpFile, result.outputFiles[0].text, 'utf8');
  execFileSync(process.execPath, [tmpFile], { stdio: 'inherit' });
} finally {
  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
}
