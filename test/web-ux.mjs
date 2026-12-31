import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const suites = [
  'web-audit',
  'overview-browser',
  'statistics-browser',
  'recent-browser',
  'panel-browser',
  'content-access-browser',
  'keyboard-browser',
  'plugin-settings-browser',
  'single-reply-browser',
  'delivery-browser',
  'revocation-browser',
  'request-recovery-browser',
  'channel-delivery-browser',
  'contact-book-browser',
  'contact-transfer-browser',
  'reply-migration-browser'
];
// Keep the same hashed assets for every page, even if another build replaces dist.
const webRoot = mkdtempSync(join(tmpdir(), 'console-ux-'));
try {
  const env = { ...process.env, CONSOLE_TEST_WEB_ROOT: webRoot, CONSOLE_VITE_CACHE: join(webRoot, 'vite-cache') };
  const build = spawnSync('npm', ['run', 'build-fe', '--', '--outDir', join(webRoot, 'dist')], { env, stdio: 'inherit' });
  if (build.status !== 0) throw build.error ?? Error('Web build failed: ' + (build.signal ?? build.status));
  const failed = [];
  for (const suite of suites) {
    const script = fileURLToPath(new URL('./'+suite+'.mjs',import.meta.url));
    const result = spawnSync(process.execPath,suite === 'web-audit' ? [script,'--skip-moderation'] : [script],{stdio:'inherit',env});
    if (result.status !== 0) {
      failed.push(suite);
      console.error('FAIL',suite,result.error?.message ?? result.signal ?? result.status);
    }
  }
  if (failed.length) process.exitCode = 1;
  else console.log('PASS',suites.length,'browser suites');
} finally {
  rmSync(webRoot, { recursive: true, force: true });
}
