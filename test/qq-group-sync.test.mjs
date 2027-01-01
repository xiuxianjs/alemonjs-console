import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('QQ 普通群补全隔离账号，保留别名、备注和并发权限事件，跳过已退群及频道', async t => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'console-group-test-'));
  process.chdir(dir);
  process.env.CFG_PATH = join(dir, 'test.yaml');
  writeFileSync(process.env.CFG_PATH, 'apps: []\n');
  const core = await import('alemonjs');
  const { socialContacts } = await import('../lib/infrastructure/social-contacts.js');
  const { close } = await import('../lib/infrastructure/sql.js');
  t.after(async () => {
    socialContacts.close();
    await close();
    core.getConfig().dispose();
    await core.shutdownLogger();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  const { refreshQQGroups } = await import('../lib/features/contacts/qq-groups.js');
  const { persist, knownDirectory } = await import('../lib/features/contacts/manual.js');
  const a = { platform: 'qq-bot', botId: '1' },
    b = { ...a, botId: '2' };
  const [id, alias, removed, server] = ['a', 'b', 'c', 'd'].map(c => c.repeat(32));
  const rows = [id, alias, removed, server].map(x => ({
    id: x,
    name: x === alias ? '手工名' : x,
    fields: x === alias ? { name: 'manual' } : {},
    manual: true,
    origin: 'import',
    note: '本地备注',
    server: x === server
  }));
  await persist(a, { revision: 1, updatedAt: Date.now(), friends: [], groups: rows });
  socialContacts.recordSnapshot(b, 'groups', rows, Date.now(), { manual: true });
  socialContacts.observe({ Platform: a.platform, BotId: a.botId, name: 'guild.exit', tag: 'GROUP_DEL_ROBOT', GuildId: removed });
  const signal = new AbortController().signal,
    seen = [];
  await refreshQQGroups(
    a,
    () => true,
    86400000,
    signal,
    async (bot, group) => {
      seen.push(group);
      if (group === id) socialContacts.recordPermission(a, id, false, Date.now() + 1);
      return { info: { GuildId: group, GuildName: '群名', MemberCount: 27, Category: '游戏' }, bot: { allowsProactiveMessages: true, role: 'member' } };
    }
  );
  assert.deepEqual(seen, [id, alias]);
  const list = (await knownDirectory(a, 'groups', undefined, undefined, true)).items;
  assert.equal(list.find(x => x.id === id).name, '群名');
  assert.equal(list.find(x => x.id === id).reach.qqGroup.members, 27);
  assert.equal(list.find(x => x.id === id).note, '本地备注');
  assert.equal(list.find(x => x.id === alias).name, '手工名');
  assert.equal(list.find(x => x.id === alias).reach.proactive, 'yes');
  assert.equal(list.find(x => x.id === id).reach.proactive, 'no');
  assert.equal(socialContacts.get(b, { scope: 'group', id }).name, id);
  await refreshQQGroups(
    a,
    () => true,
    86400000,
    signal,
    async () => assert.fail('新鲜资料不应重复同步')
  );
  await refreshQQGroups(
    a,
    () => true,
    0,
    signal,
    async () => ({ info: { GuildId: server, GuildName: '错误的群' }, bot: null })
  );
  assert.equal(socialContacts.get(a, { scope: 'group', id }).name, '群名');
  assert.equal(socialContacts.get(a, { scope: 'group', id }).reach.proactive, 'no');
  await refreshQQGroups(a, () => true, 0, signal, async (_, group) => ({
    info: { GuildId: group, GuildName: '  ', MemberCount: 38 }, bot: null
  }));
  const after = socialContacts.get(a, {scope: 'group', id});
  assert.equal(after.name, '群名');
  assert.equal(after.reach.qqGroup.members, 38);
  const stopped = new AbortController();
  stopped.abort();
  await refreshQQGroups(a, () => true, 0, stopped.signal, async () => assert.fail('已停用'));
  await refreshQQGroups(a, () => false, 0, signal, async () => assert.fail('账号离线'));
});
