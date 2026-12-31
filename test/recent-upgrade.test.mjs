import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';

test('旧版 ac_contacts 无目标字段时升级，原始会话不被错误推断，普通目录保持不变', async t => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'ac-upgrade-'));
  process.chdir(dir);
  process.env.CFG_PATH = join(dir, 'test.yaml');
  writeFileSync(process.env.CFG_PATH, 'apps: []\n');
  const { shutdownLogger, getConfig } = await import('alemonjs');
  const { sql, close } = await import('../lib/infrastructure/sql.js');
  const { read, key, hash, save } = await import('../lib/infrastructure/storage.js');
  t.after(async () => {
    await close();
    getConfig().dispose();
    await shutdownLogger();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync('data/alemonjs-console', { recursive: true });
  const db = new DatabaseSync('data/alemonjs-console/console.sqlite');
  const a = { platform: 'qq-bot', botId: '1' };
  try {
    db.exec(
      'CREATE TABLE ac_contacts (pk TEXT PRIMARY KEY, directory TEXT, position INTEGER, id TEXT, name TEXT, note TEXT, scope TEXT, lastSeen INTEGER, count INTEGER, role TEXT)'
    );
    db.exec(
      'CREATE TABLE ac_directories (id TEXT PRIMARY KEY, owner TEXT, platform TEXT, botId TEXT, kind TEXT, groupId TEXT, updatedAt INTEGER, partial INTEGER, digest TEXT)'
    );
    for (const kind of ['recent', 'friends', 'members']) {
      const groupId = kind === 'members' ? '92' : '';
      const id = key(a, kind, groupId);
      db.prepare('INSERT INTO ac_directories VALUES (?,?,?,?,?,?,?,?,?)').run(
        id,
        hash(a.platform, a.botId),
        a.platform,
        a.botId,
        kind,
        groupId,
        123,
        0,
        'old'
      );
      db.prepare('INSERT INTO ac_contacts VALUES (?,?,?,?,?,?,?,?,?,?)').run(
        kind === 'members' ? hash(id, undefined, '11') : hash(id, 'old'),
        id,
        0,
        '11',
        '历史名称',
        '旧备注',
        kind === 'recent' ? 'group' : null,
        123,
        42,
        null
      );
    }
  } finally {
    db.close();
  }
  const table = await sql();
  const columns = await table.db.getQueryInterface().describeTable('ac_contacts');
  assert.ok(columns.destination && columns.memberProtected);
  const members = await read(a, 'members', '92');
  assert.equal(members.items[0].protected, undefined);
  await save({ ...members, items: [{ ...members.items[0], protected: true }] });
  const prior = await read(a, 'recent');
  assert.equal(prior.items[0].destination, undefined);
  assert.equal(prior.items[0].count, 42);
  assert.equal((await read(a, 'friends')).items[0].note, '旧备注');
  await save({
    ...prior,
    items: [
      ...prior.items,
      { id: '11', name: '频道', note: '', scope: 'group', destination: { scope: 'channel', guildId: 'server', id: '11' } }
    ]
  });
  await close();
  assert.equal((await read(a, 'members', '92')).items[0].protected, true);
  const after = await read(a, 'recent');
  assert.equal(after.items.length, 2);
  assert.equal(after.items[0].destination, undefined);
  assert.equal(after.items[1].destination.scope, 'channel');
});
