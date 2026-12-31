import test from 'node:test';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
test('运营控制台', async (t) => {
  const app = await instance();
  t.after(() => app.close());
  const { url, token, core, fixture } = app;
  const api = async (kind, method = 'GET', auth = token, extra = '') => {
    const res = await fetch(url + 'api/contacts?platform=onebot&botId=42&kind=' + kind + extra, {
      method,
      headers: { Authorization: 'Bearer ' + auth }
    });
    return [res.status, await res.json()];
  };
  const a = { platform: 'onebot', botId: '42' };
  const { list, sync } = await import('../lib/features/contacts/index.js');
  await t.test('挂载插件页面、静态资源及登录保护', async () => {
    assert.equal((await fetch(url)).status, 401);
    const headers = { Authorization: 'Bearer ' + token };
    assert.equal((await fetch(url, { headers })).status, 200);
    assert.equal((await fetch(url + 'assets/index.js', { headers })).status, 200);
    assert.equal((await api('friends', 'GET', 'bad'))[0], 401);
    assert.equal((await api('friends'))[1].data.updatedAt, 0);
    assert.equal((await api('friends', 'GET', token, '&limit=500'))[0], 400);
  });
  await t.test('同步好友及同 ID 群，Expose 读取，搜索和账号隔离', async () => {
    assert.equal((await api('friends', 'POST'))[0], 200);
    assert.equal((await api('groups', 'POST'))[0], 200);
    assert.equal((await api('accounts'))[1].data.length, 1);
    const client = core.Expose.create();
    for (const [action, name] of [
      ['listFriends', '柠檬'],
      ['listGroups', '测试群']
    ]) {
      const r = await client.call('alemonjs-console', 'alemonjs-console', action, a);
      assert.equal(r.ok, true, JSON.stringify(r));
      assert.equal(r.data.items[0].name, name);
    }
    assert.equal((await list('friends', { ...a, botId: '99' })).total, 0);
    assert.equal((await list('friends', { ...a, platform: 'milky' })).total, 0);
    assert.equal((await list('friends', { ...a, search: '测试好友' })).total, 1);
  });
  await t.test('独立进程只读复用、SDK 分页及合约校验', async () => {
    const { listGroups, listFriends } = await import('alemonjs-console/client');
    assert.equal((await listGroups(a)).items[0].name, '测试群');
    assert.equal((await listFriends({ ...a, limit: 1, offset: 1 })).items.length, 0);
    await assert.rejects(listFriends({ ...a, limit: 201 }));
    const mod = new URL('../lib/features/contacts/index.js', import.meta.url).href;
    const script = `import {list} from ${JSON.stringify(mod)};
      const page=await list('friends',${JSON.stringify(a)});
      if(page.items[0]?.name!=='柠檬')throw Error('unreadable');
      const {getConfig,shutdownLogger}=await import(${JSON.stringify(import.meta.resolve('alemonjs'))});
      getConfig().dispose();await shutdownLogger();`;
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { cwd: app.dir, timeout: 10000 });
  });
  await t.test('控制台手动同步尊重 Hook 当前批次的部分结果，不删除缺席的好友', async () => {
    fixture.batch = { rows: [{ id: '20', name: '部分结果', note: '' }], partial: true };
    const [status, { data }] = await api('friends', 'POST');
    assert.equal(status, 200);
    assert.equal(data.partial, true);
    assert.deepEqual(data.items.map((x) => x.id).sort(), ['19', '20']);
    delete fixture.batch;
    assert.deepEqual(
      (await api('friends', 'POST'))[1].data.items.map((x) => x.id),
      ['19']
    );
  });
  await t.test('并发合并、失败保留及多账号保护', async () => {
    let calls = 0;
    const get = async () => {
      calls++;
      return [
        { id: '19', name: '柠檬' },
        { id: '19', name: '柠檬' }
      ];
    };
    await Promise.all([sync(a, 'friends', get), sync(a, 'friends', get)]);
    assert.equal(calls, 1);
    fixture.fail = true;
    assert.equal((await api('friends', 'POST'))[0], 502);
    fixture.fail = false;
    fixture.bots.push({ ...fixture.bots[0], BotId: '43' });
    assert.equal((await api('friends', 'POST'))[0], 409);
    assert.equal((await list('friends', a)).total, 1);
  });
  await t.test('私聊群聊分开，最近会话仅返回元数据，聊天正文独立授权', async () => {
    const { remember, flush } = await import('../lib/app/lifecycle.js');
    const { middlewareRouter } = await import('../lib/router.js');
    const handler = await middlewareRouter.current[0].handler();
    let calls = 0;
    await handler(
      { name: 'private.message.create', Platform: 'onebot', BotId: '42', UserId: '7', UserName: '测试', MessageText: 'SECRET_TEXT' },
      async () => {
        calls++;
      }
    );
    await flush();
    assert.equal(calls, 1);
    const { listRecent } = await import('alemonjs-console/client');
    const page = await listRecent(a);
    assert.equal(page.items[0]?.id, '7');
    assert.ok(!JSON.stringify(page).includes('SECRET_TEXT'));
    const address = { ...a, scope: 'user', id: '7', destination: { scope: 'user', id: '7' } };
    const chat = (room, auth = token, before = '') => api('chat', 'GET', auth,
      '&address=' + encodeURIComponent(JSON.stringify(room)) + '&before=' + before);
    assert.equal((await chat(address, 'bad'))[0], 401);
    const [status, result] = await chat(address);
    assert.equal(status, 200);
    assert.equal(result.data.items[0].text, 'SECRET_TEXT');
    assert.equal((await chat({ ...address, botId: '43' }))[1].data.items.length, 0);
    assert.equal((await chat(address, token, result.data.items[0].key))[1].data.items.length, 0);
    const { recordChat } = await import('../lib/features/contacts/chat.js');
    const topic = { ...address, scope:'group', destination:{ scope:'group',id:address.id,topic:'例会' } };
    for (let i=0; i<55; i++) {
      await recordChat(topic,{UserId:String(i%2),MessageId:'history-'+i,UserName:'小张',MessageText:'消息-'+i});
    }
    const latest = (await chat(topic))[1].data;
    assert.equal(latest.items.length,50);
    assert.equal(latest.more,true);
    const earlier = (await chat(topic,token,latest.cursor))[1].data;
    assert.equal(earlier.items.length,5);
    assert.equal(new Set([...earlier.items,...latest.items].map(m=>m.key)).size,55);
    const filter = '&address='+encodeURIComponent(JSON.stringify(topic))+'&q='+encodeURIComponent('消息-1')+'&sender=1';
    const found = (await api('chat','GET',token,filter))[1].data.items;
    assert.equal(found.length,6);
    assert.ok(found.every(m=>m.sender==='1' && m.text.includes('消息-1')));
    assert.equal((await chat({...topic,destination:{...topic.destination,topic:'其他'}}))[1].data.items.length,0);
    await recordChat(topic,{UserId:'1',MessageMedia:[
      {Type:'image',Url:'https://example.qpic.cn/a.png'},
      {Type:'image',Url:'https://example.qpic.cn.other.invalid/secret'},
      {Type:'image',Url:'file:///tmp/private'},
      {Type:'audio'}
    ]});
    const files = (await chat(topic))[1].data.items.find(m=>m.media?.length)?.media;
    assert.equal(files[0].url,'https://example.qpic.cn/a.png');
    assert.ok(files.slice(1).every(f=>!f.url));
    assert.equal(files[3].label,'语音');
    const path='&address='+encodeURIComponent(JSON.stringify(topic));
    await recordChat(topic,{IsBot:true,UserId:topic.botId,MessageText:'https://example.org'});
    const filtered=async params=>(await api('chat','GET',token,path+'&'+new URLSearchParams(params)))[1].data.items;
    assert.equal((await filtered({category:'语音',direction:'others'})).length,1);
    assert.equal((await filtered({category:'链接',direction:'mine'})).length,1);
    assert.equal((await filtered({category:'语音',direction:'mine'})).length,0);
    assert.equal((await api('chat','GET',token,path+'&direction=invalid'))[0],400);
    remember(a, 'user', '19', '柠檬', '', '', { scope: 'user', id: '19' });
    remember(a, 'group', '19', '测试群', '', '', { scope: 'group', id: '19' });
    remember(a, 'group', '19', '测试群', '', '', { scope: 'group', id: '19' });
    await flush();
    const s = await list('recent', a);
    assert.equal(s.total, 3);
    const groupsOnly = await list('recent',{...a,recentScope:'group',limit:1});
    assert.equal(groupsOnly.total,1);
    assert.equal(groupsOnly.items[0].scope,'group');
    assert.equal((await list('recent',{...a,recentScope:'user',search:'测试群'})).total,0);
    assert.equal(s.items.find((i) => i.scope === 'group').count, 2);
    const { sql } = await import('../lib/infrastructure/sql.js');
    const { entries } = await sql();
    entries.addHook('beforeBulkCreate', 'fail-recent', () => {
      throw Error('simulated failure');
    });
    try {
      remember(a, 'user', '19', '柠檬', '', '', { scope: 'user', id: '19' });
      await flush();
    } finally {
      entries.removeHook('beforeBulkCreate', 'fail-recent');
    }
    remember(a, 'user', '19', '新名称', '', '', { scope: 'user', id: '19' });
    await flush();
    const recent = (await listRecent(a)).items.find((i) => i.scope === 'user' && i.id === '19');
    assert.equal(recent.count, 3);
    assert.equal(recent.name, '新名称');
    const msg = { name: 'private.message.create', Platform: 'onebot', BotId: '42', UserId: '19', MessageId: 'private-receipt' };
    const ingest = (extra = {}) => handler({ ...msg, ...extra }, async () => {});
    await ingest();
    await ingest();
    await flush();
    await ingest();
    await ingest({ IsBot: true, MessageId: 'bot' });
    await ingest({ name: 'message.create', ChannelId: '19' });
    await flush();
    const final = (await listRecent(a)).items.filter((i) => i.id === '19');
    assert.equal(final.find((i) => i.scope === 'group').count, 3);
    assert.equal(final.find((i) => i.scope === 'user').count, 4);
    assert.equal(final.find((i) => i.scope === 'user').name, '新名称');
    assert.ok(!JSON.stringify(final).includes('private-receipt'));
    remember(a, 'user', '19', '缺少目标');
    await flush();
    const separate = (await listRecent(a)).items.filter(i => i.id === '19' && i.scope === 'user');
    assert.equal(separate.length, 2);
    assert.equal(separate.find(i => !i.destination).count, 1);
    assert.equal(separate.find(i => i.destination).count, 4);
  });
});
