import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('联系人跨重启累计，好友和群隔离，主动权限在预览、创建和实际发送前生效', async t => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'console-reach-'));
  process.chdir(dir);
  process.env.CFG_PATH = join(dir, 'test.yaml');
  writeFileSync(process.env.CFG_PATH, 'apps: []\n');
  const { close } = await import('../lib/infrastructure/sql.js');
  const { socialContacts } = await import('../lib/infrastructure/social-contacts.js');
  const { observe: observeContact, reason, recordPermission } = socialContacts;
  const { list } = await import('../lib/features/contacts/index.js');
  const { delivery, startPushes, stopPushes, pushCall } = await import('../lib/features/contacts/push.js');
  t.after(async () => {
    await stopPushes();
    await close();
    socialContacts.close();
    const core = await import('alemonjs');
    core.getConfig().dispose();
    await core.shutdownLogger();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  const a = { platform: 'qq-bot', botId: '123' };
  const emit = data => observeContact({ Platform: a.platform, BotId: a.botId, UserId: 'person', name: 'private.notice.create', ...data });
  // Simulate upgrading a database with an existing ban and an older permission.
  const { sql } = await import('../lib/infrastructure/sql.js');
  const { key } = await import('../lib/infrastructure/storage.js');
  const { migrateContacts } = await import('../lib/features/contacts/migrate-contacts.js');
  const { db } = await sql();
  await db.query('CREATE TABLE ac_contact_reach (platform TEXT, botId TEXT, directory TEXT, payload TEXT)');
  const legacy = { platform: 'qq-bot', botId: 'legacy' };
  socialContacts.observe({ Platform: 'qq-bot', BotId: 'legacy', UserId: 'recent', name: 'private.notice.create', tag: 'C2C_MSG_RECEIVE' });
  for (const id of ['past', 'recent']) {
    const row = {
      id,
      name: id,
      firstSeen: 10,
      source: 'event',
      interactions: 9,
      lastInteraction: 100,
      relation: 'active',
      proactive: 'no',
      permissionAt: 200
    };
    await db.query('INSERT INTO ac_contact_reach VALUES(?,?,?,?)', {
      replacements: [legacy.platform, legacy.botId, key(legacy, 'friends'), JSON.stringify(row)]
    });
  }
  await migrateContacts();
  await migrateContacts();
  const past = socialContacts.get(legacy, { scope: 'user', id: 'past' });
  assert.equal(past.reach.interactions, 9);
  assert.equal(past.reach.proactive, 'no');
  assert.match(past.reach.blockedReason, /禁止/);
  assert.equal(socialContacts.get(legacy, { scope: 'user', id: 'recent' }).reach.proactive, 'yes');
  const message = { name: 'private.message.create', OpenId: 'C2C:person', MessageId: '1' };
  await emit(message);
  await emit({ ...message, OpenId: 'DIRECT:person', MessageId: '2' });
  await emit({ tag: 'FRIEND_ADD' });
  await emit({ tag: 'C2C_MSG_REJECT' });
  await emit({ name: 'guild.join', tag: 'GROUP_ADD_ROBOT', GuildId: 'person', SpaceId: 'GROUP:person' });
  await emit({ name: 'notice.create', tag: 'GROUP_BOT_PROACTIVE_MSG_CHANGE', GuildId: 'person', Notice: { enabled: true } });
  await recordPermission(a, 'person', false, 1);
  await close();
  socialContacts.close();
  await emit(message);
  await emit({ ...message, MessageId: '3' });
  const page = await list('friends', a, true);
  assert.equal(page.items[0].reach.interactions, 2);
  assert.equal(page.stats.no, 1);
  assert.equal((await list('groups', a, true)).stats.yes, 1);
  assert.equal((await list('friends', { ...a, botId: '456' }, true)).total, 0);
  await startPushes();
  const preview = () => pushCall('previewDirectoryPush', { ...a, kind: 'friends' });
  await assert.rejects(preview(), /禁止/);
  await emit({ ...message, UserId: 'other', OpenId: 'C2C:other' });
  assert.equal((await preview()).count, 1);
  const cmd = { ...a, targets: [{ scope: 'user', id: 'person' }], blocks: [{ type: 'text', text: 'test' }], confirm: true };
  const push = requestId => pushCall('createPush', { ...cmd, requestId });
  let sent = 0,
    revoke = true;
  t.mock.method(delivery, 'online', async () => true);
  t.mock.method(delivery, 'prepare', async () => {
    if (revoke) await emit({ tag: 'C2C_MSG_REJECT' });
    return [async () => !!++sent];
  });
  assert.equal((await push('denied')).items[0].state, 'failed');
  await emit({ tag: 'C2C_MSG_RECEIVE' });
  assert.equal((await push('revoked')).items[0].state, 'failed');
  assert.equal(sent, 0);
  await emit({ tag: 'FRIEND_DEL' });
  assert.match(await reason(a, cmd.targets[0]), /解除/);
  await emit({ tag: 'FRIEND_ADD' });
  assert.equal(await reason(a, cmd.targets[0]), '');
  assert.equal((await list('friends', a, true)).stats.unknown, 2);
  revoke = false;
  assert.equal((await push('accepted')).items[0].state, 'confirmed');
  const contact = (await list('friends', { ...a, search: 'person' }, true)).items[0];
  assert.equal(contact.reach.lastPush.state, 'confirmed');
  assert.equal(contact.reach.proactive, 'unknown');
  await emit({ name: 'guild.exit', tag: 'GROUP_DEL_ROBOT', GuildId: 'person' });
  assert.equal((await list('groups', a, true)).stats.removed, 1);
  for (let i = 0; i < 501; i++) await emit({ ...message, UserId: String(i), OpenId: 'C2C:' + i });
  await close();
  socialContacts.close();
  assert.equal((await list('friends', a, true)).total, 503);
  assert.equal((await list('friends', { ...a, search: 'person' }, true)).items[0].reach.interactions, 2);
});
