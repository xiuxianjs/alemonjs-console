import test from 'node:test';
import { execFileSync } from 'node:child_process';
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
    execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: app.dir, timeout: 10000 });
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
  await t.test('私聊群聊分开，只记录元数据', async () => {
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
    remember(a, 'user', '19', '柠檬');
    remember(a, 'group', '19', '测试群');
    remember(a, 'group', '19', '测试群');
    await flush();
    const s = await list('recent', a);
    assert.equal(s.total, 3);
    assert.equal(s.items.find((i) => i.scope === 'group').count, 2);
  });
});
