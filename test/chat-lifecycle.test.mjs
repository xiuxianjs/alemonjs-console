import test from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './instance.mjs';

test('聊天室入站未读、提及、已读隔离、发送幂等和回执', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { recordChat, previews, readThrough, history } = await import('../lib/features/contacts/chat.js');
  const { delivery, pushCall, controlChat, tickPushes } = await import('../lib/features/contacts/push.js');
  const account = { platform: 'onebot', botId: '42' };
  const target = { scope: 'group', id: '208' };
  const room = { ...account, ...target, destination: target };
  const summary = async actor => (await previews(account, [room], actor))[0].preview;
  for (let n = 0; n < 20; n++) {
    const event = { UserId: '17', MessageId: String(n), MessageText: '消息' + n, IsAtMe: n < 3 };
    await recordChat(room, event);
    await recordChat(room, event);
  }
  await recordChat(room, { IsBot: true, UserId: '42', MessageText: '自动回复' });
  const page = await history(room, '');
  assert.equal(page.items.length, 21);
  const first = await summary('alice');
  assert.equal(first.mine, true);
  assert.equal(first.unread, 20);
  assert.equal(first.mentions, 3);
  assert.equal(first.firstUnread, page.items[0].key);
  assert.equal(await readThrough({ ...room, scope: 'user' }, 'alice', first.key), false);
  assert.equal(await readThrough(room, 'alice', page.items[9].key), true);
  assert.equal(await readThrough(room, 'alice', page.items[0].key), true);
  assert.equal((await summary('alice')).unread, 10);
  assert.equal((await summary('alice')).mentions, 0);
  assert.equal((await summary('bob')).unread, 20);
  await readThrough(room, 'alice', first.key);
  assert.equal((await summary('alice')).unread, 0);

  const input = { ...account, requestId: 'chat-unique', targets: [target], confirm: true,
    blocks: [{ type: 'text', text: '第一条' }, { type: 'text', text: '第二条', newBubble: true }] };
  const send = () => pushCall('createPush', input, undefined, () => {}, 'chat');
  const sent = [];
  t.mock.method(delivery, 'online', async () => true);
  t.mock.method(delivery, 'prepare', async () => [
    async () => { sent.push('a'); return true; },
    async () => { sent.push('b'); return sent.length > 2; }
  ]);
  await Promise.all([send(), send()]);
  const receipt = async () => (await history(room, '')).items.filter(m => m.delivery);
  const [outgoing] = await receipt();
  assert.equal((await receipt()).length, 1);
  assert.equal(outgoing.delivery.state, 'unconfirmed');
  assert.equal(outgoing.delivery.confirmed, 1);
  assert.equal((await summary('alice')).unread, 0);
  assert.equal((await summary('bob')).unread, 20);
  const change = { ...account, ...outgoing.delivery, confirm: true };
  await assert.rejects(controlChat(change, target, true, () => {}));
  await assert.rejects(controlChat({ ...change, acceptDuplicateRisk: true }, { ...target, id: '209' }, true, () => {}));
  await controlChat({ ...change, acceptDuplicateRisk: true }, target, true, () => {});
  await tickPushes();
  await send();
  assert.deepEqual(sent, ['a', 'b', 'b']);
  const final = await receipt();
  assert.equal(final.length, 1);
  assert.equal(final[0].key, outgoing.key);
  assert.equal(final[0].delivery.state, 'confirmed');
  assert.equal(final[0].delivery.confirmed, 2);
});

test('积压 120 条从首条未读向后读，同毫秒重复入站、重连、跨登录和越权场景', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { recordChat, history, previews } = await import('../lib/features/contacts/chat.js');
  const { remember, flush } = await import('../lib/app/lifecycle.js');
  const account = { platform: 'onebot', botId: '42' };
  const destination = { scope: 'group', id: '506' };
  const room = { ...account, ...destination, destination };
  remember(account, room.scope, room.id, '积压消息', '', '', destination);
  await flush();
  const firstTime = Date.now();
  const clock = t.mock.method(Date, 'now', () => firstTime);
  try {
    for (let n = 0; n < 120; n++) {
      const input = { UserId:'8', MessageId:'event-'+n, MessageText:'正文'+n, IsAtMe:n===60 || n===88 };
      await recordChat(room, input);
      if (n % 3 === 0) await recordChat(room, input);
      if (n > 0) await recordChat(room,{ ...input, MessageId:'event-'+(n-1) });
    }
  } finally { clock.mock.restore(); }
  const read = async (params, auth = app.token, method = 'GET') => {
    const url = app.url + (method==='POST'?'api/chat-read?':'api/contacts?') + new URLSearchParams({ ...account, address: JSON.stringify(room), ...params });
    const response = await fetch(url, { method, headers: { Authorization: 'Bearer ' + auth } });
    const body = await response.json();
    return { status: response.status, data: body.data };
  };
  const list = async key => (await read({ kind:'recent', previews:'1' }, key)).data.previews.find(row=>row.id===room.id).preview;
  const summary = await list(app.token);
  assert.equal(summary.unread,120);
  const page = (await read({ kind:'chat', around:summary.firstUnread })).data;
  assert.equal(page.items[0].key, summary.firstUnread);
  const all = [...page.items];
  let window = page;
  while (window.newer) {
    window = (await read({ kind:'chat', after:all.at(-1).key })).data;
    assert.ok(window.items.length);
    all.push(...window.items);
  }
  assert.deepEqual(all.map(m=>m.text),Array.from({length:120},(_,n)=>'正文'+n));
  const mark = (key, auth) => read({kind:'chat-read',through:key},auth,'POST');
  assert.equal((await mark(all[0].key,'bad')).status,401);
  assert.equal((await read({kind:'chat',after:'bad'})).status,400);
  assert.equal((await mark(all[49].key)).data.marked,true);
  const login = await fetch(new URL('/api/console/auth-login', app.url), {
    method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({method:'password',value:app.password})
  });
  const second = (await login.json()).data.token;
  assert.ok(second && second!==app.token);
  assert.equal((await list(second)).unread,70);
  assert.equal((await list(second)).mentions,2);
  await mark(all.at(-1).key,second);
  assert.equal((await list(app.token)).unread,0);
  assert.equal((await previews(account,[room],'another'))[0].preview.unread,120);
  assert.equal((await history({...room,botId:'43'},'')).items.length,0);

  // Password logins for different operators must not share a role-wide reading cursor.
  const { authenticate } = await import(new URL('./application/runtime/console/auth.js', import.meta.resolve('alemonjs')));
  const configure = input => authenticate('auth-roles', 'Bearer '+app.token, input);
  let settings = await configure({});
  for (const [name, actions] of [['chat-member',['view.recent','view.chat']],['contacts-only',['view.recent']]]) {
    settings = await configure({op:'role',revision:settings.revision,name,access:[{app:'alemonjs-console',actions}]});
    settings = await configure({op:'account',revision:settings.revision,name,password:app.password,enabled:true,
      role:settings.roles.find(r=>r.name===name).id});
  }
  const signIn = async name => (await authenticate('auth-login','',{method:'member', name, value:app.password})).token;
  const original = await signIn('chat-member');
  const otherDevice = await signIn('chat-member');
  const viewer = await signIn('contacts-only');
  const sync = async (session, code='') => {
    const resp=await fetch(app.url+'api/chat-read?kind=chat-sync',{method:'POST',
      headers:{Authorization:'Bearer '+session,'X-Chat-Link':code}});
    return {status:resp.status,...(await resp.json()).data};
  };
  assert.equal((await mark(all.at(-1).key,viewer)).status,403);
  assert.equal((await sync(viewer)).status,403);
  assert.equal((await sync(app.token)).status,403);
  assert.equal((await list(original)).unread,120);
  assert.equal((await mark(all[69].key, original)).data.marked,true);
  assert.equal((await list(otherDevice)).unread,120);
  const { code } = await sync(original);
  assert.ok(code);
  assert.equal((await sync(otherDevice,code)).paired,true);
  assert.equal((await sync(otherDevice,code)).status,409);
  assert.equal((await list(otherDevice)).unread,50);
  await mark(all[89].key,otherDevice);
  assert.equal((await list(original)).unread,30);
  assert.equal((await list(app.token)).unread,0);
  const another = await signIn('chat-member');
  assert.equal((await list(another)).unread,120);
  const transfer = await sync(original);
  const until = Date.now()+301000;
  const freeze=t.mock.method(Date,'now',()=>until);
  try {
    assert.equal((await sync(another,transfer.code)).status,409);
  } finally { freeze.mock.restore(); }
});


test('写入与任务原子提交，进程中断后按同一请求号查询和恢复', async t => {
  const app = await instance(true);
  t.after(()=>app.close());
  const { sql, close } = await import('../lib/infrastructure/sql.js');
  const { history, recordChat, previews, readThrough } = await import('../lib/features/contacts/chat.js');
  const { pushCall, startPushes, stopPushes, delivery, tickPushes } = await import('../lib/features/contacts/push.js');
  const account = {platform:'onebot',botId:'42'};
  const destination = {scope:'user',id:'778'};
  const address = { ...account, ...destination, destination };
  const intent = { ...account,requestId:'lost-ack-restart',targets:[destination],confirm:true,
    blocks:[{type:'text',text:'收到第一条'},{type:'text',text:'继续第二条',newBubble:true}] };
  const send = () => pushCall('createPush',intent,undefined,()=>{},'chat');
  const sent = [];
  const incoming = { UserId:'778', MessageId:'previous', MessageText:'收件进度' };
  await recordChat(address,incoming);
  const first = (await history(address,'')).items[0];
  await readThrough(address,'restart-user',first.key);
  t.mock.method(delivery,'online',async()=>true);
  t.mock.method(delivery,'prepare',async()=>['第一条','第二条'].map(text => async()=>{
    sent.push(text);
    return true;
  }));
  const { chatMessages, campaigns } = await sql();
  const failure = t.mock.method(chatMessages,'create',async()=>{ throw Error('模拟 SQL 中止'); });
  await assert.rejects(send(), /SQL 中止/);
  failure.mock.restore();
  assert.equal(await campaigns.count(),0);
  assert.deepEqual(sent,[]);
  assert.equal((await history(address,'')).items.length,1);
  // Interrupt AFTER checkpointing the first successful bubble and BEFORE passing the second to the adapter.
  let stop;
  const gate = t.mock.method(delivery,'online',async()=>{
    if(sent.length===1 && !stop) stop=stopPushes();
    return true;
  });
  const original = await send();
  assert.ok(stop);
  await stop;
  gate.mock.restore();
  assert.equal(original.items[0].confirmed,1);
  assert.equal(original.items[0].state,'waiting');
  const key = (await history(address,'')).items.at(-1).key;
  await close();
  await startPushes();
  assert.equal((await previews(account,[address],'restart-user'))[0].preview.unread,0);
  await Promise.all([send(),send(),tickPushes()]);
  const restored = (await history(address,'')).items.filter(m=>m.delivery);
  assert.equal(restored.length,1);
  assert.equal(restored[0].key,key);
  assert.equal(restored[0].delivery.confirmed,2);
  assert.equal(restored[0].delivery.state,'confirmed');
  assert.deepEqual(sent,['第一条','第二条']);
  await assert.rejects(pushCall('createPush',{...intent,blocks:[{type:'text',text:'变更内容'}]},undefined,()=>{},'chat'), /请求编号/);
  assert.equal(sent.length,2);
});
