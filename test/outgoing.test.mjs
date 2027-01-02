import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { instance } from './instance.mjs';

// Point every package entry (including testing and panel) at the same SDK instance.
if (process.env.CONSOLE_FRAMEWORK_ROOT) {
  const root = pathToFileURL(resolve(process.env.CONSOLE_FRAMEWORK_ROOT) + '/');
  const entries = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).exports;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'alemonjs' || specifier.startsWith('alemonjs/')) {
        const entry = entries['.' + specifier.slice('alemonjs'.length)];
        if (entry) return { url: new URL(typeof entry === 'string' ? entry : entry.import || entry.default, root).href, shortCircuit: true };
      }
      return next(specifier, context);
    }
  });
  test.after(() => hooks.deregister());
}

const a = { platform: 'onebot', botId: '42' };
const phone = { ...a, scope: 'user', id: '7', destination: { scope: 'user', id: '7' } };
const group = { ...a, scope: 'group', id: '55', destination: { scope: 'group', id: '55' } };
test('发件记录按会话、账号、发送者、真实回执去重，保留独立的同文消息，不增加未读', async t => {
  const app = await instance();
  t.after(() => app.close());
  const { recordChat, history, previews } = await import('../lib/features/contacts/chat.js');
  const event = { UserId: '42', IsBot: true, MessageId: 'r1', MessageText: 'test' };
  const outgoing = { receipts: ['r1', 'r2'], plugin: 'demo', existing: false };
  await Promise.all([recordChat(group, event, undefined, outgoing), recordChat(group, event), recordChat(group, { ...event, MessageId: 'r2' })]);
  await recordChat(group, { ...event, MessageId: 'r3' });
  await recordChat(group, { ...event, MessageId: 'r4' });
  await recordChat(group, { ...event, MessageId: 'r4' }, undefined, { ...outgoing, receipts: ['r4', 'r5'] });
  await recordChat(group, { ...event, MessageId: 'r5' });
  const rows = (await history(group, '')).items;
  assert.equal(rows.length, 3);
  assert.ok(rows.every(row => row.mine));
  assert.equal(rows[0].plugin, 'demo');
  const summary = await previews(a, [group], 'demo');
  assert.equal(summary[0].preview.unread, 0);
  assert.equal(summary[0].preview.mine, true);
  await recordChat(phone, event);
  await recordChat({ ...group, botId: '43' }, { ...event, UserId: '43' });
  assert.equal((await history(phone, '')).items.length, 1);
  assert.equal((await history({ ...group, botId: '43' }, '')).items.length, 1);
  await recordChat(group, { ...event, UserId: '7', IsBot: false });
  assert.equal((await history(group, '')).items.length, 4);
  await recordChat(group, { ...event, MessageId: 'console:existing', MessageText: '本地气泡' });
  for (const mid of ['a', 'b']) {
    await recordChat(group, { ...event, MessageId: 'console:existing' }, undefined, { receipts: [mid], existing: true });
    await recordChat(group, { ...event, MessageId: mid });
  }
  assert.equal((await history(group, '')).items.length, 5);
});

test('联调框架插件回复、主动、定时、批量推送及回传，关闭网页后仍可查历史', async t => {
  const app = await instance();
  t.after(() => app.close());
  const { core } = app;
  if (!core.observeSentMessages) {
    assert.equal((await import('../lib/features/contacts/outgoing.js')).observingSends(), false);
    if (process.env.CONSOLE_FRAMEWORK_ROOT) assert.fail('指定的框架缺少 observeSentMessages');
    return t.skip('需要搭配支持 observeSentMessages 的框架');
  }
  const base = import.meta.resolve('alemonjs');
  const { setDirectSend } = await import(new URL('application/runtime/cbp/processor/transport.js', base));
  const { actionRequestResolves, actionRequestTimeouts } = await import(new URL('application/runtime/cbp/processor/request-registry.js', base));
  const { withAppContext } = await import(new URL('application/runtime/app-context.js', base));
  const { observeConnection } = await import(new URL('application/runtime/console/connections.js', base));
  const { history } = await import('../lib/features/contacts/chat.js');
  const { flush } = await import('../lib/app/lifecycle.js');
  const { write } = await import('../lib/infrastructure/sql.js');
  const { list } = await import('../lib/features/contacts/index.js');
  const { pushCall, tickPushes, delivery } = await import('../lib/features/contacts/push.js');
  delivery.prepare.mock.restore();
  let seq = 0;
  const packets = [];
  const ack = [];
  setDirectSend(packet => {
    packets.push(packet);
    const id = packet.id;
    const mid = String(++seq);
    ack.push(mid);
    queueMicrotask(() => {
      const resolve = actionRequestResolves.get(id);
      clearTimeout(actionRequestTimeouts.get(id));
      actionRequestTimeouts.delete(id);
      actionRequestResolves.delete(id);
      resolve([{ code: core.ResultCode.Ok, data: { message_id: mid } }]);
    });
    return true;
  });
  t.after(() => setDirectSend(null));
  const event = {
    Platform: a.platform,
    BotId: a.botId,
    UserId: '7',
    ChannelId: '55',
    GuildId: '55',
    SpaceId: 'GROUP:55',
    name: 'message.create',
    MessageId: 'input-001'
  };
  observeConnection(event);
  await withAppContext('demo-plugin', async () => {
    await core.useMessage(event)[0].send({
      format: [
        { type: 'Text', value: '回复插件' },
        { type: 'ImageURL', value: 'https://example.org/example.png' }
      ]
    });
    await core.MessageDirect.create().sendToUser({ OpenID: '7', BotId: '42', format: [{ type: 'Text', value: '主动私聊' }] });
    await new Promise((resolve, reject) =>
      setTimeout(() => core.useSocial({ Platform: 'onebot', BotId: '42' })[0].sendText(group.destination, '定时群发').then(resolve, reject), 5)
    );
  });
  await write(async () => {});
  assert.deepEqual(
    (await history(group, '')).items.map(m => m.text),
    ['回复插件', '定时群发']
  );
  assert.equal((await history(group, '')).items[0].media[0].label, '图片');
  assert.equal((await history(phone, '')).items[0].text, '主动私聊');
  assert.equal((await history(phone, '')).items[0].plugin, 'demo-plugin');
  await flush();
  assert.ok((await list('recent', a)).items.some(item => item.id === '55'));
  const { middlewareRouter } = await import('../lib/router.js');
  const receive = await middlewareRouter.current[0].handler();
  const echo = id => receive({ ...event, UserId: '42', IsBot: true, MessageId: id, MessageText: '平台回显' }, async () => {});
  await echo(ack[0]);
  await receive({ ...event, UserId: '404', IsBot: true, MessageId: 'foreign-bot', MessageText: '其他机器人' }, async () => {});
  assert.equal((await history(group, '')).items.length, 2);
  await pushCall('createPush', {
    ...a,
    requestId: 'offline-batch-01',
    confirm: true,
    targets: [group.destination, phone.destination],
    blocks: [
      { type: 'text', text: 'A' },
      { type: 'text', text: 'B', newBubble: true }
    ]
  });
  for (let i = 0; i < 3; i++) await tickPushes();
  await write(async () => {});
  for (const room of [group, phone])
    assert.deepEqual(
      (await history(room, '')).items.slice(-2).map(x => x.text),
      ['A', 'B']
    );
  const manual = { ...a, requestId: 'compose-0001', confirm: true, targets: [group.destination], blocks: [{ type: 'text', text: '手动发送' }] };
  const replyKey=(await history(group, '')).items[0].key;
  await assert.rejects(pushCall('createPush',{...manual,replyKey,targets:[phone.destination]},undefined,()=>{},'chat'),/原消息/);
  await pushCall('createPush', {...manual,replyKey}, undefined, () => {}, 'chat');
  await write(async () => {});
  await echo(ack.at(-1));
  const mine = (await history(group, '')).items.filter(m => m.text === '手动发送');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].delivery.state, 'confirmed');
  assert.equal(mine[0].replyKey,replyKey);
  assert.equal(mine[0].platformId,ack.at(-1));
  const timed = { ...manual, requestId: 'timed-send-001', scheduleAt: Date.now() + 1300, blocks: [{ type: 'text', text: '定时任务到期' }] };
  await pushCall('createPush', timed);
  assert.equal(
    (await history(group, '')).items.some(m => m.text === '定时任务到期'),
    false
  );
  await new Promise(resolve => setTimeout(resolve, 1400));
  await tickPushes();
  await write(async () => {});
  assert.equal((await history(group, '')).items.filter(m => m.text === '定时任务到期').length, 1);
  if (process.env.CONSOLE_VERIFY_OUTGOING_UI === '1')
    await (
      await import('./chrome.mjs')
    ).withChrome(async page => {
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(app.url);
      const login = await page.request.post(new URL('/api/console/auth-login', app.url).href, { data: { method: 'password', value: app.password } });
      assert.ok(login.ok());
      const entry = await page.request.get(new URL('api/session', app.url).href);
      if (!entry.ok()) throw Error((await entry.json()).message || '会话错误');
      // The framework checks same-site navigation for the plugin cookie.
      await page.evaluate(url => {
        location.href = url;
      }, app.url + '?outgoing=1#/push-history');
      await page.getByText('聊天室', { exact: true }).first().click();
      await page.locator('.chat-rooms .chat-room').filter({ hasText: '55' }).first().click();
      const log = page.locator('[role=log]');
      await log.getByText('定时群发', { exact: true }).waitFor();
      await log.getByText('demo-plugin', { exact: true }).first().waitFor();
      assert.equal(await log.getByText('手动发送', { exact: true }).count(), 1);
      await core.useSocial({ Platform: 'onebot', BotId: '42' })[0].sendText(group.destination, '插件实时推送');
      await log.getByText('插件实时推送', { exact: true }).waitFor();
      assert.equal(await log.locator('.mine').filter({ hasText: '插件实时推送' }).count(), 1);
      await page.reload();
      await page.locator('.chat-rooms .chat-room').filter({ hasText: '55' }).first().click();
      await log.getByText('插件实时推送', { exact: true }).waitFor();
      assert.equal(await log.getByText('插件实时推送', { exact: true }).count(), 1);
      assert.deepEqual(errors, []);
    });
  const {manageChat}=await import('../lib/features/contacts/manage-chat.js');
  const workspace={...group,platform:'slack',scope:'group',destination:{id:'55',scope:'group'}};
  const {recordChat}=await import('../lib/features/contacts/chat.js');
  await recordChat(workspace,{UserId:'42',MessageId:'123.4',MessageText:'可管理的消息',IsBot:true});
  const original=(await history(workspace,'')).items[0];
  await recordChat(workspace,{UserId:'88',MessageId:'123.5',MessageText:'他人消息'});
  const other=(await history(workspace,'')).items.at(-1);
  await assert.rejects(manageChat(workspace,{mode:'recall',keys:[other.key],confirm:true},()=>{}),/本账号/);
  const countBefore=packets.length;
  for(const mode of ['edit','recall']){
    await manageChat(workspace,{mode,keys:[original.key],confirm:true,text:'编辑已确认'},()=>{});
    const latest=(await history(workspace,'')).items[0];
    assert.equal(packets.length,countBefore+(mode==='edit'?1:2));
    assert.equal(latest.text,mode==='edit'?'编辑已确认':'[已撤回]');
  }
  if(core.useSocial({Platform:'slack',BotId:'42'})[0].supportsReply){
    const response=await core.useSocial({Platform:'slack',BotId:'42'})[0].send(workspace.destination,[{type:'Text',value:'平台引用'}],{replyId:'123.4'});
    assert.equal(response.code,core.ResultCode.Ok);
    assert.ok(JSON.stringify(packets.at(-1)).includes('"replyId":"123.4"'));
  }
  const { stopOutgoing, startOutgoing } = await import('../lib/features/contacts/outgoing.js');
  const { remember } = await import('../lib/app/lifecycle.js');
  await stopOutgoing();
  const send = text => core.useSocial({ Platform: 'onebot', BotId: '42' })[0].sendText(group.destination, text);
  await send('卸载期间');
  let enabled = false;
  startOutgoing(() => enabled, remember);
  await send('关闭最近会话');
  enabled = true;
  startOutgoing(() => enabled, remember);
  await send('热更新恢复');
  await write(async () => {});
  const rows = (await history(group, '')).items;
  assert.equal(rows.filter(row => row.text === '热更新恢复').length, 1);
  assert.equal(
    rows.some(row => ['关闭最近会话', '卸载期间'].includes(row.text)),
    false
  );
  // Feed a native keyboard at the adapter boundary. OneBot normally converts it to text first.
  const { captureOutgoing } = await import(new URL('application/runtime/cbp/processor/outgoing.js', base));
  const format = [
    { type: 'Text', value: '回复插件' },
{ type: 'BT.group', value: [['查看'],['帮助','返回']].map(row=>({type:'BT.row',value:row.map(value=>({type:'Button',value,options:{data:'private-command'}}))})) },
    { type: 'Text', value: '结束' }
  ];
  const complete = captureOutgoing({action:'message.send',payload:{event,params:{format}}}, 'button-preview');
  complete([{code:core.ResultCode.Ok,data:{message_id:'preview-test'}}]);
  await write(async()=>{});
  const archived = (await history(group,'')).items.find(m=>m.platformId==='preview-test');
  assert.equal(archived.text,'回复插件[按钮]结束');
  if (process.env.CONSOLE_FRAMEWORK_ROOT || archived.buttonGroups) {
    assert.deepEqual(archived.buttonGroups,[{offset:4,rows:[['查看'],['帮助','返回']]}]);
  }
  assert.ok(!JSON.stringify(archived).includes('private-command'));

});
