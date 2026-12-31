import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import Koa from 'koa';
import { mock } from 'node:test';
export async function instance(activity = false) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'console-fixture-'));
  const previous = process.cwd();
  process.chdir(dir);
  process.env.CFG_PATH = join(dir, 'test.yaml');
  writeFileSync(process.env.CFG_PATH, 'apps: []\nalemonjs-console:\n  recent: true\n  activity: ' + activity + '\n');
  const core = await import('alemonjs');
  const base = new URL('./application/runtime/', import.meta.resolve('alemonjs'));
  const { authenticate } = await import(new URL('console/auth.js', base));
  const router = (await import(new URL('http/routers/router.js', base))).default;
  const plugin = (await import('../lib/index.js')).default.callback;
  const { koaRouter, expose, panelTitle } = plugin.register();
  const name = 'alemonjs-console';
  core.registerRuntimeApp({
    name,
    kind: 'plugin',
    enabled: true,
    status: 'ready',
    rootDir: process.env.CONSOLE_TEST_WEB_ROOT || root,
    mainPath: join(root, 'lib/index.js'),
    capabilities: { web: true, panelTitle, httpApi: true, event: true, expose: true }
  });
  core.setRuntimeAppKoaRouters(name, koaRouter);
  core.registerExpose(name, expose.getConfigs());
  await plugin.onReady();
  let out = '';
  const capture = mock.method(process.stderr, 'write', (s) => {
    out += s;
    return true;
  });
  const password = randomUUID().replaceAll('-', '');
  try {
    const { id } = await authenticate('auth-code', '', {});
    const session = await authenticate('auth-login', '', { method: 'code', id, value: out.match(/管理验证码：(\d{8})/)[1] });
    await authenticate('auth-password', 'Bearer ' + session.token, { password });
  } finally {
    capture.mock.restore();
  }
  const { token } = await authenticate('auth-login', '', { method: 'password', value: password });
  const key = JSON.stringify(['onebot', '42']);
  const fixture = {
    fail: false,
    sends: [],
    bots: [
      { key, Platform: 'onebot', BotId: '42', features: ['friends', 'groups', 'sendUser', 'sendGroup'], state: 'ready', seen: Date.now() }
    ]
  };
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { runtimeScope } = await import(new URL('./common/runtime-scope.js', import.meta.resolve('alemonjs')));
  const { delivery } = await import('../lib/features/contacts/push.js');
  const prepare = delivery.prepare;
  const scope = {
    resources: new Map(),
    now: Date.now,
    async action({ payload }) {
      fixture.sends.push({
        op: payload.UserId ? 'sendUser' : 'sendGroup',
        bot: JSON.stringify([payload.event.Platform, payload.BotId]),
        user: payload.UserId,
        group: payload.ChannelId,
        guildId: payload.GuildId,
        topic: payload.params.topic,
        channel: payload.target.scope === 'channel',
        deliveryScope:payload.target.scope,
        confirm: true
      });
      return [{ code: 2000, data: true }];
    }
  };
  const mockDelivery = mock.method(delivery, 'prepare', async (...args) =>
    (await prepare(...args)).map((fn) => () => runtimeScope.run(scope, fn))
  );
  const mockSocial = mock.method(platform, 'social', async (input) => {
    if (fixture.fail) throw Object.assign(Error('模拟断线'), { status: 502 });
    if (input.op.startsWith('send')) fixture.sends.push(input);
    return input.op === 'bots'
      ? fixture.bots
      : input.op === 'channels'
      ? [{ id: '501', name: '推送通知' }]
      : input.op === 'friends'
      ? [{ id: '19', name: '柠檬', note: '测试好友' }]
      : input.op === 'groups'
      ? [{ id: '19', name: '测试群', note: '3' }]
      : [];
  });
  const fetchList = platform.fetchList;
  const mockFetch = mock.method(platform, 'fetchList', async (a,kind,...args)=>{
    if(kind==='members')return fetchList(a,kind,...args);
    return fixture.batch ?? {rows:await platform.social({op:kind,bot:JSON.stringify([a.platform,a.botId])}), partial:false};
  });
  const server = new Koa().use(router.routes()).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    fixture,
    password,
    token,
    core,
    dir,
    url: 'http://127.0.0.1:' + server.address().port + '/apps/' + name + '/',
    async close() {
      mockDelivery.mock.restore();
      mockFetch.mock.restore();
      mockSocial.mock.restore();
      server.close();
      server.closeAllConnections();
      await plugin.onDispose();
      core.getConfig().dispose();
      await core.shutdownLogger();
      process.chdir(previous);
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
