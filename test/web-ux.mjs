import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const suites = [
  'web-audit',
  'overview-browser',
  'statistics-browser',
  'recent-browser',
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
const failed = [];
for (const suite of suites) {
  const script = fileURLToPath(new URL('./'+suite+'.mjs',import.meta.url));
  const result = spawnSync(process.execPath,suite === 'web-audit' ? [script,'--skip-moderation'] : [script],{stdio:'inherit'});
  if (result.status !== 0) {
    failed.push(suite);
    console.error('FAIL',suite,result.error?.message ?? result.signal ?? result.status);
  }
}
if (failed.length) process.exitCode = 1;
else console.log('PASS',suites.length,'browser suites');
