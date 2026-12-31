import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
export function legacyFixture(gid = '909') {
  assert.ok(process.cwd().startsWith(tmpdir()) || process.cwd().startsWith('/private' + tmpdir()));
  const root = join(process.cwd(), 'apps', 'qq-group-admin');
  mkdirSync(join(root, 'data/groups'), { recursive: true });
  mkdirSync(join(root, 'config'), { recursive: true });
  const save = (path, x) => writeFileSync(join(root, path), JSON.stringify(x));
  writeFileSync(
    join(root, 'config/config.yaml'),
    'joinRequest:\n  approval: owner\n  buttons: false\n  template: ["申请人：{name}", "风险：{risk}"]\nverify:\n  times: 4\n  timeout: 100\n  openGroups: ["909"]\nweb:\n  token: NEVER_IMPORT_THIS\n'
  );
  const saved = {
    auto: { words: ['示例词'], enabled: true, floodCount: 5, bannedMuteSeconds: 60 },
    verify: { enabled: false },
    stats: { muted: 4, kicked: 3, approved: 1 }
  };
  save('data/groups/' + gid + '.json', saved);
  save('data/speak.json', {
    since: 1,
    guilds: { [gid]: { 81: [Date.now() - 50000, 30], 83: [Date.now() - 20000, 2] }, 911: { 77: [Date.now() - 10000, 6] } }
  });
  save('data/nickname.json', { [gid + ':81']: '旧昵称', [gid + ':82']: { name: '仅有昵称' }, '911:77': '外群' });
  save('data/roles.json', { [gid + ':81']: { role: 'owner', at: Date.now() } });
  return { save, saved, read: () => readFileSync(join(root, 'data/groups/' + gid + '.json'), 'utf8') };
}
export async function testImport(t, { reader, admin, group, withAppContext, api, plugin, observe, db }) {
  await t.test('只读预览、来源变化、跨群隔离、事务回滚及重复导入', async () => {
    const empty = await withAppContext('example-admin', () => api.listLegacyGroups({ platform: group.platform, botId: group.botId }));
    assert.deepEqual(empty.items, [], '未安装旧插件时隐藏迁移入口');
    const fixture = legacyFixture();
    const g = { ...group, groupId: '909' };
    const { trackSpeaker } = await import('../lib/features/groups/stats.js');
    await trackSpeaker(g, '81', '现昵称', true, 'event');
    await assert.rejects(reader('previewLegacyGroup', g));
    const index = await withAppContext('example-admin', () => api.listLegacyGroups({ platform: g.platform, botId: g.botId }));
    assert.deepEqual(
      index.items.map((x) => x.groupId),
      ['909', '911']
    );
    const preview = () => admin('previewLegacyGroup', g);
    const p = await preview();
    assert.equal(p.rules.verify, false);
    assert.equal(p.rules.welcomeMention,true);
    assert.equal(p.rules.requestTemplate, '申请人：{name}\n风险：{risk}');
    assert.equal(p.rules.ownerApproval, true);
    assert.equal(p.rules.wordMute, 60);
    assert.equal(p.rules.requestButtons, false);
    assert.equal(p.ignoredRoles, 1);
    assert.equal(p.conflicts, 1);
    assert.ok(!JSON.stringify(p).includes('NEVER_IMPORT_THIS'));
    assert.equal((await reader('getGroupRules', g)).revision, 0);
    const apply = () => admin('importLegacyGroup', { ...g, confirm: true, fingerprint: p.fingerprint });
    const before = fixture.read();
    fixture.save('data/groups/909.json', { ...fixture.saved, stats: { muted: 9 } });
    await assert.rejects(apply());
    fixture.save('data/groups/909.json', fixture.saved);
    const { imports } = await db.sql(),
      original = imports.create;
    imports.create = async () => {
      throw Error('模拟写入失败');
    };
    try {
      await assert.rejects(apply());
    } finally {
      imports.create = original;
    }
    assert.equal((await reader('listSpeakers', g)).total, 1);
    assert.equal((await reader('getGroupRules', g)).revision, 0);
    const { config } = await import('../lib/app/config.js');
    const moderators = config().moderators;
    const { groupActions } = await import('../lib/features/groups/api.js');
    const temporary = 'migration-moderator';
    moderators.push(temporary);
    imports.addHook('afterCreate', 'revoke-migration', () => moderators.splice(moderators.indexOf(temporary), 1));
    try {
      await assert.rejects(groupActions.importLegacyGroup.handler({ ...g, confirm: true, fingerprint: p.fingerprint }, { callerApp: temporary }), /授权已失效/);
      assert.equal(await imports.count({ where: g }), 0);
      assert.equal((await reader('listSpeakers', g)).total, 1);
      assert.equal((await reader('getGroupRules', g)).revision, 0);
    } finally {
      imports.removeHook('afterCreate', 'revoke-migration');
      if (moderators.includes(temporary)) moderators.splice(moderators.indexOf(temporary), 1);
    }
    const result = await Promise.all([apply(), apply()]);
    assert.deepEqual(result[0], result[1]);
    assert.equal(result[0].imported, true);
    assert.equal(result[0].actor, 'example-admin');
    await assert.rejects(groupActions.importLegacyGroup.handler({ ...g, confirm: true, fingerprint: 'a'.repeat(64) }, { callerApp: 'example-admin' }), /其他预览/);
    assert.equal(fixture.read(), before);
    await plugin.onDispose();
    await plugin.onReady();
    observe(group, 'connection.ready');
    assert.equal((await reader('getGroupRules', g)).rules.guard, true);
    assert.equal((await reader('groupStats', g)).muted, 4);
    assert.equal((await reader('listSpeakers', g)).items[0].messages, 30);
    assert.deepEqual(
      (await reader('getNicknameHistory', { ...g, userId: '81' })).items.map((x) => x.name),
      ['现昵称', '旧昵称']
    );
    assert.equal((await reader('getGroupAccess', g)).admins.length, 0);
    assert.equal((await preview()).imported, true);
    assert.equal((await preview()).actor, 'example-admin');
    assert.equal((await reader('getGroupRules', g)).rules.requestTemplate,p.rules.requestTemplate);
    const migrated=(await db.sql()).imports;
    const old=structuredClone(result[0]);
    delete old.rules.requestTemplate;
    delete old.rules.welcomeMention;
    await migrated.update({report:JSON.stringify(old)},{where:g});
    assert.equal((await preview()).rules.requestTemplate,'');
    assert.equal((await apply()).rules.requestTemplate,'');
    assert.equal((await reader('getGroupRules', g)).rules.requestTemplate,p.rules.requestTemplate);
    const other = { ...g, groupId: '911' };
    await admin('updateGroupRules', { ...other, revision: 0, patch: { welcome: '保留' }, confirm: true });
    const draft = await admin('previewLegacyGroup', other);
    assert.ok(draft.preserveRules);
    await admin('importLegacyGroup', { ...other, confirm: true, fingerprint: draft.fingerprint });
    assert.equal((await reader('getGroupRules', other)).rules.welcome, '保留');
    assert.equal((await reader('listSpeakers', other)).total, 1);
  });
}
