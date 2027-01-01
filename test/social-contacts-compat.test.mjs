import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('缺少 socialContacts 时插件仍可加载并持久化退群状态', async t => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'console-compat-'));
  process.chdir(dir);
  process.env.CFG_PATH = join(dir, 'test.yaml');
  writeFileSync(process.env.CFG_PATH, 'apps: []\n');
  const core = await import('alemonjs');
  const names = Object.keys(core).filter(name => name !== 'socialContacts');
  const url = 'data:text/javascript,' + encodeURIComponent(`export { ${names.join(',')} } from '${import.meta.resolve('alemonjs')}'`);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      return specifier === 'alemonjs' ? { shortCircuit: true, url } : next(specifier, context);
    }
  });
  t.after(async () => {
    hooks.deregister();
    core.socialContacts?.close();
    core.getConfig().dispose();
    await core.shutdownLogger();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  await import('../lib/index.js');
  const { socialContacts, fallbackContacts } = await import('../lib/infrastructure/social-contacts.js');
  assert.equal(socialContacts, fallbackContacts);
  const account = { platform: 'qq-bot', botId: '42' };
  const target = { scope: 'group', id: '123' };
  try {
    socialContacts.observe({ Platform: 'qq-bot', BotId: '42', name: 'guild.exit', tag: 'GROUP_DEL_ROBOT', GuildId: '123' });
    const reason = socialContacts.reason(account, target);
    assert.ok(reason);
    socialContacts.close();
    assert.equal((core.socialContacts ?? socialContacts).reason(account, target), reason);
  } finally {
    socialContacts.close();
  }
});
