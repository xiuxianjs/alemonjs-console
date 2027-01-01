import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { instance } from './instance.mjs';

test('旧关系修复保留未知字段、权限、去重历史和回执，损坏数据回滚，重复执行幂等', async t => {
  const app = await instance(true);
  const { socialContacts } = await import('../lib/infrastructure/social-contacts.js');
  const { importReach } = await import('../lib/infrastructure/contacts-local.js');
  const { key, hash } = await import('../lib/infrastructure/storage.js');
  const account = { platform:'onebot', botId:'42' };
  const to = {scope:'user',id:'233'};
  const directory = key(account,'friends');
  const id = hash(directory,to.id);
  socialContacts.recordSnapshot(account,'friends',[{id:to.id,name:'现在的名字',note:''}],500);
  const db = new DatabaseSync('data/alemonjs/contacts.sqlite');
  t.after(async () => {
    db.close();
    socialContacts.close();
    await app.close();
  });
  const read = () => db.prepare('SELECT payload FROM contacts WHERE id=?').get(id).payload;
  const current = {...JSON.parse(read()), receipts:['same','new'], proactive:'no', permissionAt:600,
    platformProfile:{label:'现有值',nested:{muted:false,empty:null}},lastPush:{at:400,state:'confirmed',detail:'送达',trace:'new'}};
  db.prepare('UPDATE contacts SET payload=? WHERE id=?').run(JSON.stringify(current),id);
  const original = read();
  const old = { ...current, name:'旧名', proactive:'yes',permissionAt:100,relation:'removed',relationAt:100,
    receipts:['old','same'], remark:'历史备注', platformProfile:{label:'旧值', nested:{muted:true,empty:1,level:0},roles:['admin']},
    lastPush:{at:400,state:'confirmed',detail:'旧详情',platformId:'A'} };
  const row = {account,kind:'friends',payload:JSON.stringify(old,null,2)};
  assert.throws(()=>importReach([row,{...row,payload:'{'}],true));
  assert.equal(read(),original);
  importReach([row],true);
  const after = read();
  const value=JSON.parse(after);
  assert.equal(value.remark,old.remark);
  assert.equal(value.name,current.name);
  assert.equal(value.proactive,'no');
  assert.equal(value.relation,'active');
  assert.equal(value.permissionAt,600);
  assert.deepEqual(value.receipts,['old','same','new']);
  assert.deepEqual(value.platformProfile,{label:'现有值',nested:{muted:false,empty:null,level:0},roles:['admin']});
  assert.deepEqual(value.lastPush,{...current.lastPush,platformId:'A'});
  importReach([row],true);
  assert.equal(read(),after);
  assert.deepEqual(new Set(db.prepare('SELECT payload FROM console_reach_archive WHERE id=?').all(id).map(x=>x.payload)),new Set([original,row.payload]));
  socialContacts.recordRemoval(account,to,Date.now());
  importReach([row],true);
  const removed=JSON.parse(read());
  assert.equal(removed.relation,'removed');
  assert.equal(removed.proactive,'unknown');
  assert.equal(removed.permissionAt,undefined);
  assert.deepEqual(removed.platformProfile,value.platformProfile);
  assert.equal(socialContacts.get(account,to).reach.remark,old.remark);
  assert.equal(socialContacts.get(account,{scope:'group',id:to.id}),undefined);
});

test('已有 v1 标记仍补字段，重启不会回放旧权限或复活已移除记录', async t => {
  const app = await instance(true);
  const { socialContacts } = await import('../lib/infrastructure/social-contacts.js');
  const { migrateContacts } = await import('../lib/features/contacts/migrate-contacts.js');
  const { sql } = await import('../lib/infrastructure/sql.js');
  const { key, hash } = await import('../lib/infrastructure/storage.js');
  const { pushSettings, db } = await sql();
  t.after(async () => { socialContacts.close(); await app.close(); });
  const a = { platform: 'onebot', botId:'42' };
  const target = {scope:'user',id:'202'};
  socialContacts.recordRemoval(a,target,Date.now());
  const row = { id:target.id, name:'曾用名', source:'sync', firstSeen:1, interactions:1, relation:'active',
    relationAt:10, permissionAt:30, proactive:'yes', extra:{tag:'古早字段', flags:[0,false,null]} };
  await db.query('CREATE TABLE IF NOT EXISTS ac_contact_reach (platform TEXT, botId TEXT, directory TEXT, payload TEXT)');
  await db.query('INSERT INTO ac_contact_reach(platform,botId,directory,payload) VALUES(?,?,?,?)', {
    replacements:[a.platform,a.botId,key(a,'friends'),JSON.stringify(row)]
  });
  await pushSettings.upsert({id:hash('framework-contacts-v1'),payload:'true'});
  await pushSettings.destroy({where:{id:hash('framework-contacts-fields-v2')}});
  await migrateContacts();
  const before = socialContacts.get(a,target).reach;
  assert.equal(before.relation,'removed');
  assert.equal(before.proactive,'unknown');
  assert.deepEqual(before.extra,row.extra);
  socialContacts.close();
  await migrateContacts();
  assert.deepEqual(socialContacts.get(a,target).reach,before);
  assert.equal((await db.query('SELECT payload FROM ac_contact_reach'))[0][0].payload,JSON.stringify(row));
});
