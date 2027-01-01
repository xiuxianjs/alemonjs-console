import { runtime, consoleSession } from './session.mjs';
import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import Koa from 'koa';
import YAML from 'yaml';

const dir = mkdtempSync(join(tmpdir(), 'alemon-console-'));
const file = (process.env.CFG_PATH = join(dir, 'legacy.yaml'));
const token = await consoleSession();
writeFileSync(
  file,
  '# keep\nlegacy: { nested: private-value }\napps: {one: {enabled: true, command: {prefix: "!"}}, two: false}\nprocessor:\n  repeated_user_time: 0\n'
);
const { getConfig, shutdownLogger, ChildrenApp, Router, onProcessor } = await import('alemonjs');
const { default: router } = await import(new URL('http/routers/router.js', runtime));
const { setDirectSend } = await import(new URL('cbp/processor/transport.js', runtime));
const { actionRequestResolves, actionRequestTimeouts } = await import(new URL('cbp/processor/request-registry.js', runtime));
const core = await import('alemonjs');
const {consoleCatalog}=await import('../lib/features/catalog.js');
const name = 'alemonjs-console';
const rootDir = fileURLToPath(new URL('../', import.meta.url));
const { koaRouter } = await import('../lib/api-router.js');
const engine = await import('../lib/engine/index.js');
engine.activate();
const { middlewareRouter } = await import('../lib/router.js');
const { webhookRouter } = await import('../lib/engine/webhook.js');
const rulesApp = new ChildrenApp(name);
rulesApp.register({ middlewareRouter });
rulesApp.on();
core.registerRuntimeApp({
  name,
  kind: 'plugin',
  enabled: true,
  status: 'ready',
  rootDir,
  mainPath: join(rootDir, 'lib/index.js'),
  capabilities: { httpApi: true, web: true }
});
core.setRuntimeAppKoaRouters(name, [koaRouter, webhookRouter]);
const server = new Koa().use(router.routes()).listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port + '/';
after(async () => {
  rulesApp.un();
  engine.deactivate();
  setDirectSend(null);
  server.close();
  getConfig().dispose();
  rmSync(dir, { recursive: true, force: true });
  await shutdownLogger();
});
const raw = () => readFileSync(file, 'utf8');
let version = '';
async function request(action = 'state', input, expected = 200, auth = token) {
  if (action === 'config') {
    const cfg = YAML.parse(raw());
    cfg.processor.channelMentionOnly = input['processor.channelMentionOnly'];
    writeFileSync(file, YAML.stringify(cfg));
    getConfig().reload();
    return;
  }
  const res = await fetch(base + 'apps/' + name + '/api/' + action, {
    method: input === undefined ? 'GET' : 'POST',
    headers: { Authorization: 'Bearer ' + auth, 'X-Console-Revision': version },
    body: Buffer.isBuffer(input) ? input : JSON.stringify(input)
  });
  const body = await res.json();
  assert.equal(res.status, expected, body.message);
  if (body.data?.revision) version = body.data.revision;
  return body.data;
}
test('uploaded assets, URL validation, duplicate aliases and persisted rules', async () => {
  await request();
  await request('upload', Buffer.from('invalid'), 400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  const { uploaded } = await request('upload', png);
  const second = await request('upload', png);
  assert.deepEqual(second.assets, [uploaded]);
  const image = await fetch(base + 'apps/' + name + '/api/assets/' + uploaded, { headers: { Authorization: 'Bearer ' + token } });
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  const rule = { trigger: '/早安', text: '早上好', aliases: ['/hi'], image: '', help: false, automatic: false, enabled: true };
  await request('rules', [{ ...rule, image: 'file:///etc/demo' }], 400);
  await request('rules', [rule, { ...rule, trigger: '/other' }], 400);
  const help = { ...rule, trigger: '/帮助', text: '菜单', aliases: [], help: true, automatic: true };
  await request('rules', [
    rule,
    help,
    { ...rule, trigger: '/图', aliases: [], image: uploaded },
    { ...rule, trigger: '/网络', aliases: [], image: 'https://example.com/img.png' }
  ]);
  assert.equal((await request()).rules.length, 4);
});
test('real dispatch, help, plugin access, alias, disabled rules and fallthrough', async (t) => {
  const actions = [];
  setDirectSend((envelope) => {
    actions.push(envelope.payload);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  t.after(() => setDirectSend(null));
  const app = new ChildrenApp('one');
  const routes = Router.create({ events: ['message.create'] });
  let count = 0;
  routes.group({}).use({ path: '签到', description: '每日奖励' }, async () => () => {
    count++;
  });
  app.register({ responseRouter: routes.define });
  app.on();
  t.after(() => app.un());
  const { commands, rules } = await request();
  assert.equal(commands[0]?.trigger, '!签到');
  let id = 0;
  const send = async (MessageText, priv = false) => {
    onProcessor(priv ? 'private.message.create' : 'message.create', {
      Platform: 'qq-bot',
      BotId: 'bot',
      UserId: 'user',
      MessageId: String(++id),
      MessageText,
      Target: { scope: priv ? 'c2c' : 'group', targetId: 'target' }
    });
    await wait(30);
  };
  await send('/帮助');
  assert.match(JSON.stringify(actions[0]), /每日奖励/);
  await send('/hi', true);
  assert.match(JSON.stringify(actions[1]), /早上好/);
  await send('/帮助', true);
  assert.doesNotMatch(JSON.stringify(actions[2]), /每日奖励/);
  await send('/图');
  assert.match(JSON.stringify(actions[3]), /file:.*assets.*png/);
  await send('/网络');
  assert.match(JSON.stringify(actions[4]), /https:..example.com.img.png/);
  await send('!签到');
  assert.equal(count, 1);
  await request('config', { 'processor.channelMentionOnly': true });
  await send('/早安');
  assert.equal(actions.length, 5);
  await request('config', { 'processor.channelMentionOnly': false });
  await request(
    'rules',
    rules.map((r) => ({ ...r, enabled: false }))
  );
  await send('/hi');
  assert.equal(actions.length, 5);
});
test('corrupt rules reject writes without losing the original', async () => {
  const path = file + '.console/operations/commands/rules.json';
  const original = readFileSync(path);
  try {
    writeFileSync(path, 'invalid');
    await request('rules', [], 409);
    assert.equal(readFileSync(path, 'utf8'), 'invalid');
  } finally {
    writeFileSync(path, original);
  }
});
test('editor preview and actual PNG reply use the same layout, assets and ordered message nodes', async (t) => {
  const app = new ChildrenApp('garden');
  let calls = 0;
  app.register({
    consoleVariables: {
      realm: {
        title: '境界',
        example: '示例',
        resolve: async (e) => {
          calls++;
          return e.UserId + '·金丹';
        }
      }
    }
  });
  app.on();
  t.after(() => app.un());
  const initial = await request();
  const key = 'plugin:garden:realm';
  assert.equal(initial.variables.find((v) => v.key === key).example, '示例');
  const asset = initial.assets[0];
  const bounds = { x: 5, y: 5, width: 360, height: 150 };
  const layer = {
    ...bounds,
    type: 'text',
    color: '#235533',
    align: 'center',
    size: 22,
    bold: true,
    text: '{{user.name}} · {{plugin:garden:realm}}\n{{help.commands}}'
  };
  const canvas = {
    width: 400,
    height: 200,
    background: '#ffffff',
    layers: [
      { ...bounds, type: 'box', radius: 15, color: '#eeeeee' },
      { ...bounds, type: 'image', asset, radius: 10, fit: 'contain' },
      layer
    ]
  };
  const rule = {
    trigger: '/菜单',
    enabled: true,
    help: true,
    aliases: [],
    automatic: false,
    text: '',
    image: '',
    blocks: [
      { type: 'mention' },
      { type: 'text', text: '{{plugin:garden:realm}} / {{user.name}}' },
      { type: 'canvas', canvas },
      { type: 'image', image: 'https://example.com/banner.png' }
    ]
  };
  const legacy = { trigger: '/旧版', aliases: [], text: '{{user.name}}', image: '', help: false, automatic: false, enabled: true };
  await request('rules', [legacy, rule]);
  const state = await request();
  assert.deepEqual(state.rules[0], legacy);
  assert.deepEqual(state.rules[1].blocks, rule.blocks);
  await request('preview', { canvas }, 401, 'wrong');
  await request('preview', { canvas: { ...canvas, width: 9000 } }, 400);
  await request('preview', { canvas: { ...canvas, layers: [{ ...canvas.layers[1], asset: 'invalid' }] } }, 400);
  await request('rules', [{ ...rule, blocks: [{ type: 'unknown' }] }], 400);
  await request('rules', [{ ...rule, blocks: Array(17).fill({ type: 'mention' }) }], 400);
  const preview = await fetch(base + 'apps/' + name + '/api/preview', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body: JSON.stringify({ canvas, values: { 'user.name': '小明', [key]: 'u·金丹', 'help.commands': '/旧版' } })
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('x-console-clipped'), 'false');
  const png = Buffer.from(await preview.arrayBuffer());
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), 400);
  assert.equal(calls, 0);
  const result = [];
  setDirectSend((envelope) => {
    result.push(envelope.payload.input.params.format);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  t.after(() => setDirectSend(null));
  async function send(MessageText) {
    const index = result.length;
    onProcessor('message.create', {
      Platform: 'qq-bot',
      BotId: 'bot',
      UserId: 'u',
      UserName: '小明',
      MessageId: 'studio-' + index,
      MessageText,
      Target: { scope: 'group', targetId: 'target' }
    });
    for (let i = 0; i < 100 && !result[index]; i++) await wait(20);
    assert.ok(result[index]);
    return result[index];
  }
  const first = await send('/菜单');
  for (let i = 0; i < 100 && result.length < 2; i++) await wait(20);
  assert.deepEqual(
    result.map((group) => group.map((n) => n.type)),
    [['Mention', 'Text', 'Image'], ['Image']]
  );
  const nodes = [...first, ...result[1]];
  assert.deepEqual(
    nodes.map((n) => n.type),
    ['Mention', 'Text', 'Image', 'Image']
  );
  assert.equal(nodes[0].value, 'u');
  assert.equal(nodes[1].value, 'u·金丹 / 小明');
  assert.equal(nodes[2].value === 'base64://' + png.toString('base64'), true, 'preview must be byte identical');
  assert.equal(nodes[3].value, 'https://example.com/banner.png');
  assert.equal(calls, 1);
  assert.equal((await send('/旧版'))[0].value, '{{user.name}}');
  const tiny = { ...canvas, layers: [{ ...layer, text: '{{help.commands}}', height: 12 }] };
  await request('rules', [legacy, { ...rule, blocks: [{ type: 'canvas', canvas: tiny }] }]);
  const clipped = await send('/菜单');
  assert.deepEqual(clipped.map(node=>node.type), ['Image','Text']);
  assert.match(clipped[1].value, /旧版/);
  const bubbles = [{ type: 'text', text: '第一条' }, { type: 'text', text: '第二条 {{user.name}}', newBubble: true }, { type: 'mention' }];
  await request('rules', [legacy, { ...rule, blocks: bubbles }]);
  assert.deepEqual((await request()).rules[1].blocks, bubbles);
  assert.equal((await send('/菜单'))[0].value, '第一条');
  assert.deepEqual(
    result.at(-1).map((x) => x.value),
    ['第二条 小明', 'u']
  );
  await request('rules', [legacy, rule]);
  app.un();
  assert.equal((await send('/菜单'))[1].value, '— / 小明');
  assert.equal(calls, 1);
});

test('providers respect app policies, isolate failures, bound latency and never re-evaluate values', async (t) => {
  const { resolveValues, substitute } = await import(new URL('console/variables.js', runtime));
  const app = new ChildrenApp('locked');
  let calls = 0;
  const provider = (resolve) => ({ title: 'title', example: 'demo', resolve });
  app.register({
    consoleVariables: {
      secret: provider(() => {
        calls++;
        return '{{user.id}}';
      }),
      error: provider(() => {
        throw Error('bad');
      }),
      slow: provider((_event, signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve('late'))))
    }
  });
  app.on();
  const before = raw();
  t.after(() => {
    app.un();
    writeFileSync(file, before);
    getConfig().reload();
  });
  const cfg = YAML.parse(before);
  cfg.apps.locked = { access: { deny: [{ platform: 'qq-bot' }] } };
  writeFileSync(file, YAML.stringify(cfg));
  getConfig().reload();
  const event = { name: 'message.create', Platform: 'qq-bot', UserId: 'u', Target: { scope: 'group', targetId: 'g' } };
  const text = '{{plugin:locked:secret}} {{plugin:locked:error}} {{plugin:locked:slow}}';
  const resolve = async () => substitute(text, await resolveValues([{ type: 'text', text }], event));
  assert.equal(await resolve(), '— — —');
  assert.equal(calls, 0);
  event.Platform = 'other';
  assert.equal(await resolve(), '{{user.id}} — —');
  assert.equal(calls, 1);
});

const policy = {
  enabled: true,
  scope: 'all',
  master: false,
  mention: false,
  users: [],
  deniedUsers: [],
  channels: [],
  deniedChannels: [],
  bots: [],
  platforms: []
};
let messageNumber = 0;
async function dispatch(
  text,
  { userId = 'guest', scope = 'group', mention = false, channelId = 'g', botId = 'b', platform = 'qq-bot' } = {}
) {
  const calls = [];
  setDirectSend((envelope) => {
    calls.push(envelope.payload.input.params.format[0].value);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });

  try {
    onProcessor(scope === 'private' ? 'private.message.create' : 'message.create', {
      MessageId: 'permission-' + ++messageNumber,
      Platform: platform,
      BotId: botId,
      UserId: userId,
      UserName: '访客',
      MessageText: text,
      IsAtMe: mention,
      ChannelId: channelId,
      Target: { scope, targetId: scope === 'private' ? userId : channelId }
    });
    await wait(40);
    return calls;
  } finally {
    setDirectSend(null);
  }
}
function collectCommands(t){
  const observer=new ChildrenApp('analytics');
  const commands=[];
  observer.pushCycle({onCommandFinished:r=>{commands.push([r.kind,r.command,r.outcome])}});
  observer.on();
  t.after(()=>observer.un());
  return commands;
}
test('custom permission covers aliases, help visibility, scope, actor, mention, platform and bot', async (t) => {
  const commands=collectCommands(t);
  await request();
  const rule = {
    trigger: '/限制',
    aliases: ['/别名'],
    text: '',
    image: '',
    enabled: true,
    help: false,
    automatic: false,
    blocks: [{ type: 'text', text: '收到 {{user.name}}' }],
    permission: {
      ...policy,
      scope: 'channel',
      mention: true,
      users: ['u', 'blocked'],
      deniedUsers: ['blocked'],
      channels: ['g'],
      bots: ['b'],
      platforms: ['qq-bot']
    }
  };
  const help = { trigger: '/帮助', aliases: [], text: '菜单', image: '', enabled: true, help: true, automatic: true };
  await request('rules', [rule, help]);
  assert.deepEqual(consoleCatalog({kind:'commands',search:'别名',enabled:true}).items,[{kind:'commands',trigger:'/限制',aliases:['/别名'],enabled:true}]);
  assert.equal(consoleCatalog({kind:'commands',limit:1,offset:1}).items.length,1);
  const ok = { mention: true, userId: 'u' };
  for (const [opts, reason] of [
    [{ scope: 'private' }, '仅允许群聊'],
    [{ userId: 'guest' }, '用户不在允许名单'],
    [{ userId: 'blocked' }, '用户在拒绝名单'],
    [{ mention: false }, '需要 @'],
    [{ channelId: 'x' }, '频道不在允许名单'],
    [{ botId: 'c' }, '机器人不在'],
    [{ platform: 'other' }, '平台不在']
  ]) {
    assert.deepEqual(await dispatch('/别名', { ...ok, ...opts }), [], reason);
  }
  assert.deepEqual(await dispatch('/别名', ok), ['收到 访客']);
  assert.deepEqual(commands.at(-1),['custom','/限制','completed']);
  assert.ok(commands.some(([kind,key,outcome])=>kind==='custom'&&key==='/限制'&&outcome==='denied'));
  assert.doesNotMatch((await dispatch('/帮助'))[0], /限制/);
  assert.match((await dispatch('/帮助', ok))[0], /限制/);
  const menu = { ...help, help: false, automatic: false, aliases: ['/help'], blocks: [{ type: 'text', text: '目录\n{{help.commands}}' }] };
  await request('rules', [rule, menu]);
  assert.doesNotMatch((await dispatch('/help'))[0], /限制|\/帮助/);
  const directory = (await dispatch('/帮助', ok))[0];
  assert.match(directory, /目录\n.*限制/);
  assert.doesNotMatch(directory, /\/帮助/);
  await request('rules', [{ ...rule, permission: { ...policy, scope: 'private' } }, menu]);
  assert.deepEqual(await dispatch('/限制'), []);
  assert.deepEqual(await dispatch('/别名'), []);
  assert.deepEqual(await dispatch('/限制', { scope: 'private' }), ['收到 访客']);
  assert.deepEqual(await dispatch('/别名', { scope: 'private' }), ['收到 访客']);
  assert.doesNotMatch((await dispatch('/help'))[0], /限制/);
  assert.match((await dispatch('/help', { scope: 'private' }))[0], /限制/);
  await request('rules', [{ ...rule, permission: { ...policy, master: true } }]);
  assert.deepEqual(await dispatch('/别名'), []);
  await request('rules', [{ ...rule, permission: { ...policy, users: 'wrong' } }], 400);
});
test('DSL and legacy permissions control plugin dispatch', async (t) => {
  const { useMessage, Format } = await import('alemonjs');
  let hits = 0;
  const commands=collectCommands(t);
  const app = new ChildrenApp('alpha');
  const routes = Router.create({ events: ['message.create'] });
  routes.group({}).use('查看', async () => async (event) => {
    hits++;
    await useMessage(event)[0].send({ format: Format.create().addText('已查看') });
  });
  const raw = {
    exact: '/原始',
    handler: async () => async () => {
      hits++;
    }
  };
  app.register({ responseRouter: { current: [...routes.define.current,raw,{prefix:'/前缀',handler:raw.handler},{regular:/^正则/,handler:raw.handler}] } });
  app.on();
  t.after(() => app.un());
  const view = await request();
  const dsl = view.commands.find((c) => c.trigger === '/查看').id;
  const legacy = view.commands.find((c) => c.trigger === '/原始').id;
  await request('permission', { id: dsl, permission: { ...policy, users: ['u'] } });
  await request('permission', { id: legacy, permission: { ...policy, enabled: false } });

  await dispatch('/原始');
  await dispatch('/查看');
  assert.equal(hits, 0);
  assert.deepEqual(await dispatch('/查看', { userId: 'u' }), ['已查看']);
  assert.equal(hits, 1);
  await request('permission', { id: legacy, permission: null });
  await dispatch('/原始');
  assert.equal(hits, 2);
  await dispatch('/前缀 secret-arg');
  await dispatch('正则 secret-arg');
  assert.deepEqual(commands,[['exact','/原始','denied'],['dsl','查看','denied'],['dsl','查看','completed'],['exact','/原始','completed'],['prefix','/前缀','completed'],['regular','/^正则/','completed']]);
  await request('permission', { id: dsl, permission: null });
});

async function postFlow(id, payload = {}) {
  const { secret } = await request('rotate-hook', { id });
  const response = await fetch(base + 'api/console/hooks/' + id, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  assert.equal(response.status, 202);
}
test('workflow preview, webhook dispatch, branches, safe history and timer deduplication', async (t) => {
  const { tickFlows } = await import('../lib/engine/workflow.js');
  const calls = [],
    sent = [];
  const app = new ChildrenApp('weather');
  const sample = {
    platform: 'qq-bot',
    botId: 'b',
    scope: 'group',
    targetId: 'g',
    userId: 'guest',
    body: '{}',
    date: '2026-01-05T09:15',
    mention: false
  };
  app.register({
    consoleVariables: { location: { title: '位置', example: '模拟位置', resolve: (event) => event.Target.targetId } },
    consoleActions: {
      temperature: {
        title: '温度',
        example: '30',
        run: (input, c) => {
          calls.push([input, c.trigger]);
          return '16';
        }
      }
    }
  });
  app.on();
  t.after(() => {
    app.un();
    setDirectSend(null);
  });
  setDirectSend((envelope) => {
    sent.push(envelope.payload.input);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  const view = await request();
  assert.deepEqual(view.workflows, []);
  assert(view.actions.some((a) => a.id === 'weather:temperature'));
  const action = { kind: 'call', action: 'weather:temperature', input: '位置 {{targetId}}' };
  const send = (text) => ({ kind: 'send', text });
  const {onWorkflowFinished}=await import('../lib/engine/workflow.js');
  const {startHistory,stopHistory}=await import('../lib/features/workflows/history.js');
  const store=await import('../lib/infrastructure/sql.js');
  const openArchive=async()=>{
    const cwd=process.cwd();
    try {process.chdir(dir);await startHistory()} finally {process.chdir(cwd)}
  };
  t.after(async()=>{stopHistory();await store.close()});
  await openArchive();
  const observed=[];
  t.after(onWorkflowFinished(record=>{observed.push(record)}));
  const flow = {
    id: 'weather',
    enabled: false,
    name: '天气',
    trigger: { kind: 'webhook', target: { platform: 'qq-bot', scope: 'group', botId: 'b', targetId: 'g' } },
    steps: [action, { kind: 'if', field: 'result', operator: 'gt', value: '20', yes: [send('热 {{result}}')], no: [send('冷 {{result}}')] }]
  };
  const preview = async (w = flow, options = {}) => request('flow-preview', { flow: w, sample: { ...sample, ...options } });
  const mock = await request('flow-preview', { flow, sample, examples: { 'weather:temperature': '12' } });
  assert.match(mock.steps[4].detail, /冷 12/);
  const variable = { ...action, action: 'plugin:weather:location', input: '' };
  await request('flow-preview', { flow: { ...flow, steps: [variable] }, sample }, 400);
  assert(!view.actions.some((a) => a.id === variable.action));
  const report = await preview();
  assert.deepEqual(
    report.steps.map((s) => s.status),
    ['ok', 'ok', 'ok', 'ok', 'skip']
  );
  assert.match(report.steps[3].detail, /热 30/);
  const bad = await preview({ ...flow, steps: [{ ...action, action: 'missing' }, send('不得执行')] });
  assert.deepEqual(
    bad.steps.map((s) => s.status),
    ['ok', 'error', 'skip']
  );
  await request('flow-preview', {}, 401, 'wrong');
  await request('flow-history', {}, 401, 'wrong');
  await request('workflows', [flow, flow], 400);
  await request('workflows', [{ ...flow, steps: [{ kind: 'unknown' }] }], 400);
  assert.equal(calls.length + sent.length, 0);
  const timer = {
    ...flow,
    enabled: true,
    id: 'daily',
    trigger: { kind: 'timer', at: '09:15', days: [1], target: { platform: 'qq-bot', scope: 'group', botId: 'b', targetId: 'g' } }
  };
  assert.equal((await preview(timer)).status, 'success');
  assert.equal((await preview(timer, { date: '2026-01-06T09:15' })).status, 'skipped');
  const before = raw();
  await request('workflows', [flow, timer]);
  const catalog=consoleCatalog({kind:'workflows',search:'天气'});
  assert.ok(catalog.items.some(item=>item.id==='weather'&&item.trigger==='webhook'&&item.steps===2));
  assert.doesNotMatch(JSON.stringify(catalog),/targetId|secret|qq-bot|temperature/);
  const live = (id) =>
    onProcessor('message.create', {
      MessageId: id,
      Platform: 'qq-bot',
      BotId: 'b',
      UserId: 'guest',
      MessageText: '/温度 私密消息',
      Target: { scope: 'group', targetId: 'g' }
    });
  live('inactive');
  await wait(45);
  assert.equal(calls.length + sent.length, 0);
  await request('workflows', [{ ...timer, steps: [variable] }], 400);
  await request('workflows', [{ ...flow, enabled: true }, timer]);
  live('active');
  await wait(60);
  assert.equal(calls.length + sent.length, 0);
  await postFlow(flow.id);
  await wait(80);
  assert.deepEqual(calls, [['位置 g', 'webhook']]);
  assert.equal(sent.length, 1);
  assert.match(JSON.stringify(sent[0].params.format), /冷 16/);
  await tickFlows(new Date('2026-01-05T09:14'));
  await Promise.all([tickFlows(new Date(sample.date)), tickFlows(new Date(sample.date))]);
  const reloaded = await import('../lib/engine/workflow.js?reloaded');
  await reloaded.tickFlows(new Date(sample.date));
  assert.equal(sent.length, 2);
  assert.equal(sent[1].target.targetId, 'g');
  assert.equal(sent[1].target.BotId, 'b');
  assert.deepEqual(calls[1], ['位置 g', 'timer']);
  const history = await request('flow-history', {});
  assert.equal(history.length, 2);
  assert.equal(observed.length,2);
  stopHistory();
  await store.close();
  await openArchive();
  const archived=await request('flow-history',{archive:true,flowId:flow.id,status:'success'});
  assert.equal(archived.active,true);
  assert.equal(archived.records.length,1);
  assert.equal(archived.records[0].executionId,observed.find(r=>r.id===flow.id).executionId);
  assert.equal(new Set(observed.map(r=>r.executionId)).size,2);
  assert.doesNotMatch(JSON.stringify(observed),/私密消息|冷 16|位置 g/);
  assert(observed.every(r=>r.steps.every(s=>s.detail===''&&!s.parts)));
  assert(history.every((r) => r.status === 'success'));
  assert.doesNotMatch(JSON.stringify(history), /私密消息|冷 16|位置 g/);
  app.un();
  assert.equal((await preview()).status, 'failed');
  await request('workflows', []);
  assert.equal(raw(), before);
});

test('workflow blocks preserve order, typed results and PNG bytes for webhooks, branches and timers', async (t) => {
  const { tickFlows } = await import('../lib/engine/workflow.js');
  const app = new ChildrenApp('cards');
  let calls = 0;
  const output = { score: 1280, level: '黄金会员', active: true, note: '{{userName}}' };
  app.register({
    consoleActions: {
      profile: {
        title: '会员',
        example: output,
        run: () => {
          calls++;
          return output;
        }
      }
    }
  });
  app.on();
  const sent = [];
  t.after(() => {
    app.un();
    setDirectSend(null);
  });
  setDirectSend((envelope) => {
    sent.push(envelope.payload.input.params.format);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  const view = await request();
  const asset = view.assets[0];
  const { validateBlocks } = await import(new URL('console/storage.js', runtime));
  const { composeBlocks } = await import(new URL('console/blocks.js', runtime));
  const embedded = validateBlocks([{ type: 'markdown', items: [{ kind: 'image', url: asset }] }]);
  const prepared = await composeBlocks(embedded, {}, {});
  assert.equal(prepared.format.value[0].value[0].media.source.filePath, join(file + '.console', 'assets', asset));
  const action = { kind: 'call', action: 'cards:profile', input: '' };
  const sample = {
    platform: 'qq-bot',
    botId: 'b',
    scope: 'group',
    targetId: 'g',
    userId: 'guest',
    userName: '小明',
    body: JSON.stringify({ mention: true, name: '小明' }),
    date: '2026-01-05T10:15',
    mention: true
  };
  const canvas = {
    width: 400,
    height: 200,
    background: '#f4f8f6',
    layers: [
      {
        type: 'text',
        x: 15,
        y: 15,
        width: 370,
        height: 160,
        size: 32,
        bold: true,
        color: '#173e35',
        align: 'center',
        text: '{{result.score}} · {{result.level}}'
      }
    ]
  };
  const parts = [
    { type: 'text', text: '{{result.level}} {{result.score}} {{result.active}} {{result.note}}' },
    { type: 'canvas', canvas },
    { type: 'image', image: asset },
    { type: 'text', text: '结束' }
  ];
  const rich = { kind: 'send', blocks: [{ type: 'mention', userId: 'guest' }, ...parts] };
  const w = {
    id: 'card',
    name: '积分卡',
    enabled: true,
    trigger: { kind: 'webhook', target: { platform: 'qq-bot', scope: 'group', botId: 'b', targetId: 'g' } },
    steps: [
      action,
      {
        kind: 'if',
        field: 'payload.mention',
        operator: 'eq',
        value: 'true',
        yes: [rich],
        no: [{ kind: 'send', text: '旧节点 {{payload.name}}' }]
      }
    ]
  };
  const timer = {
    ...w,
    id: 'scheduled-card',
    trigger: { kind: 'timer', at: '10:15', days: [1], target: { platform: 'qq-bot', scope: 'group', botId: 'b', targetId: 'g' } },
    steps: [action, { kind: 'send', blocks: parts }]
  };
  const preview = (flow, examples = {}, overrides = {}) => request('flow-preview', { flow, sample: { ...sample, ...overrides }, examples });
  await request('workflows', [{ ...timer, steps: [{ kind: 'send', blocks: [{ type: 'mention' }] }] }], 400);
  await request('workflows', [{ ...w, steps: [{ kind: 'send', blocks: [{ type: 'image', image: 'invalid' }] }] }], 400);
  await request('workflows', [{ ...w, steps: [{ kind: 'send', blocks: Array(4).fill(parts[1]) }] }], 400);
  const saved = await request('workflows', [w, timer]);
  assert.deepEqual(saved.workflows[0].steps[1].yes[0].blocks, rich.blocks);
  assert.deepEqual(saved.workflows[0].steps[1].no, w.steps[1].no);
  const previewGroups = (await preview(w)).steps.slice(3, 5).map((step) => step.parts);
  assert.deepEqual(
    previewGroups.map((group) => group.map((n) => n.type)),
    [
      ['mention', 'text', 'canvas'],
      ['image', 'text']
    ]
  );
  const original = previewGroups.flat();
  assert.deepEqual(
    original.map((n) => n.type),
    ['mention', 'text', 'canvas', 'image', 'text']
  );
  assert.equal(original[1].value, '黄金会员 1280 true {{userName}}');
  assert.equal(original[3].value, asset);
  const png = original[2].value;
  assert.equal(Buffer.from(png, 'base64').subarray(1, 4).toString(), 'PNG');
  const updated = (await preview(w, { 'cards:profile': JSON.stringify({ ...output, score: 2680 }) })).steps[3].parts;
  assert.match(updated[1].value, /2680/);
  assert.ok(updated[2].value !== png);
  const skipped = await preview(w, {}, { body: JSON.stringify({ mention: false, name: '小明' }) });
  assert(!skipped.steps[3].parts);
  assert.match(skipped.steps[4].detail, /旧节点 小明/);
  const scheduled = (await preview(timer)).steps[2].parts;
  assert.ok(scheduled[1].value === png);
  const design = await fetch(base + 'apps/' + name + '/api/preview', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body: JSON.stringify({ workflow: true, canvas, values: { 'result.level': output.level, 'result.score': '1280' } })
  });
  assert.equal(design.status, 200);
  assert.ok(Buffer.from(await design.arrayBuffer()).toString('base64') === png);
  assert.equal(calls + sent.length, 0);
  await postFlow(w.id, JSON.parse(sample.body));
  for (let i = 0; i < 100 && sent.length < 2; i++) await wait(20);
  assert.deepEqual(
    sent.map((group) => group.map((n) => n.type)),
    [
      ['Mention', 'Text', 'Image'],
      ['Image', 'Text']
    ]
  );
  assert.equal(sent[1][1].value, '结束');
  assert.equal(sent[0][1].value, original[1].value);
  assert.ok(sent[0][2].value === 'base64://' + png);
  await tickFlows(new Date(sample.date));
  assert.equal(sent.length, 4);
  assert.deepEqual(
    sent.slice(2).map((group) => group.map((n) => n.type)),
    [
      ['Text', 'Image'],
      ['Image', 'Text']
    ]
  );
  assert.ok(sent[2][1].value === 'base64://' + png);
  assert(sent[3][0].value.startsWith('base64://'));
  assert.equal(sent[3][1].value, '结束');
  assert.equal(calls, 2);
  assert.doesNotMatch(JSON.stringify(await request('flow-history', {})), /黄金会员|1280|iVBOR|base64|小明/);
  await request('workflows', []);
});

test('legacy event isolation, ordered multi-condition branches, delay and scoped webhooks', async (t) => {
  const sent = [];
  t.after(() => setDirectSend(null));
  setDirectSend((envelope) => {
    sent.push(envelope.payload.input);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  const sample = { date: '2026-12-25T08:00', body: JSON.stringify({ id: 'u' }) };
  const send = (text) => ({ kind: 'send', text });
  const is = (field, value) => ({ field, operator: 'eq', value });
  const branch = {
    kind: 'if',
    ...is('payload.id', 'u'),
    mode: 'all',
    extra: [is('targetId', 'fixed')],
    yes: [send('first')],
    branches: [{ mode: 'any', rules: [is('payload.id', 'u'), is('payload.id', 'x')], then: [send('second')] }],
    no: [send('default')]
  };
  const delay = { kind: 'delay', seconds: 1 };
  const hook = {
    id: 'notify',
    name: '通知',
    enabled: true,
    trigger: { kind: 'webhook', target: { platform: 'qq-bot', scope: 'group', botId: 'b', targetId: 'fixed' } },
    steps: [{ kind: 'if', ...is('payload.status', 'ok'), yes: [send('通知 {{payload.text}}')], no: [] }]
  };
  const legacy = [{ kind: 'message', match: 'exact', text: '/old' }, { kind: 'join' }, { kind: 'leave' }].map((trigger) => ({
    ...hook,
    id: trigger.kind,
    trigger,
    steps: [send('old')]
  }));
  for (const flow of legacy) {
    await request('workflows', [flow], 400);
    await request('flow-preview', { flow, sample }, 400);
  }
  const path = file + '.console/workflows.json';
  writeFileSync(path, JSON.stringify({ version: 1, flows: [...legacy, hook] }));
  assert.deepEqual((await request()).workflows, [hook]);
  await request('workflows', [{ ...hook, id: 'join' }], 400);
  const preview = (flow, options = {}) => request('flow-preview', { flow, sample: { ...sample, ...options } });
  await request('workflows', [{ ...hook, steps: [{ kind: 'delay', seconds: 0 }] }], 400);
  await request('workflows', [{ ...hook, steps: [{ ...branch, mode: 'invalid' }] }], 400);
  await request('workflows', [hook]);
  const ordered = await preview({
    ...hook,
    steps: [
      {
        kind: 'send',
        blocks: [
          { type: 'text', text: '第一条' },
          { type: 'text', text: '第二条', newBubble: true }
        ]
      }
    ]
  });
  assert.deepEqual(
    ordered.steps.filter((step) => step.parts).map((step) => step.parts[0].value),
    ['第一条', '第二条']
  );
  const branched = { ...hook, steps: [branch] };
  const result = await preview(branched);
  assert.match(result.steps[2].detail, /first/);
  assert.equal(result.steps[3].status, 'skip');
  assert.match((await preview(branched, { body: JSON.stringify({ id: 'x' }) })).steps[3].detail, /second/);
  assert.match((await preview(branched, { body: JSON.stringify({ id: 'z' }) })).steps[4].detail, /default/);
  assert.match((await preview({ ...hook, steps: [delay] })).steps[1].detail, /跳过实际等待/);
  assert.match((await preview(hook, { body: '{"status":"ok","text":"完成"}' })).steps[2].detail, /通知 完成/);
  assert.equal(sent.length, 0);
  const emit = (name, id, fields = {}) =>
    onProcessor(name, {
      MessageId: id,
      UserId: 'u',
      UserName: '青柠',
      Platform: 'qq-bot',
      BotId: 'b',
      GuildId: 'room',
      ChannelId: 'room',
      SpaceId: 'GROUP:room',
      ...fields
    });
  emit('member.add', 'member-1');
  emit('member.remove', 'member-2');
  emit('message.create', 'old-msg', { MessageText: '/old' });
  await wait(80);
  assert.equal(sent.length, 0);
  const post = (key, data = { status: 'ok', text: '完成', targetId: 'untrusted' }) =>
    fetch(base + 'api/console/hooks/notify', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).then((res) => res.status);
  await request('rotate-hook', { id: 'notify' }, 401, 'bad');
  const first = await request('rotate-hook', { id: 'notify' });
  assert(first.secret);
  assert.equal(await post(token), 401);
  assert.equal(await post(first.secret, { nested: {} }), 400);
  const second = await request('rotate-hook', { id: 'notify' });
  assert.equal(await post(first.secret), 401);
  assert.equal(await post(second.secret, { text: 'x'.repeat(16384) }), 413);
  const safe = process.env.ALEMON_SAFE_MODE;
  try {
    process.env.ALEMON_SAFE_MODE = '1';
    assert.equal(await post(second.secret), 403);
  } finally {
    if (safe === undefined) delete process.env.ALEMON_SAFE_MODE;
    else process.env.ALEMON_SAFE_MODE = safe;
  }
  // The credential was valid at the start, but the request belongs to a retired instance.
  const pending = {
    params: { hookId: 'notify' },
    get: () => 'Bearer ' + second.secret,
    request: {},
    req: { async *[Symbol.asyncIterator]() {
      engine.deactivate();
      engine.activate();
      yield Buffer.from('{}');
    } }
  };
  await webhookRouter.stack[0].stack[0](pending);
  assert.equal(pending.status, 403);
  await request('workflows', [{ ...hook, steps: [delay, ...hook.steps] }]);
  assert.equal(await post(second.secret), 202);
  await wait(60);
  assert.equal((await request('flow-history', {}))[0].status, 'waiting');
  await request('workflows', [hook]);
  await wait(1050);
  assert.equal(sent.length, 0);
  assert.equal(await post(second.secret), 202);
  await wait(60);
  assert.equal(sent[0]?.target.targetId, 'fixed');
  assert.equal(sent[0].params.format[0].value, '通知 完成');
  assert(!JSON.stringify(await request()).includes(second.secret));
  await request('workflows', [{ ...hook, enabled: false }]);
  assert.equal(await post(second.secret), 403);
  await request('workflows', []);
  assert.equal(await post(second.secret), 401);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).flows, legacy);
});

test('event middleware runs after lifecycle start and supports silent interception', async (t) => {
  const calls = [];
  let success = true;
  const app = new ChildrenApp('welcome');
  const routes = Router.create({ events: ['member.add', 'member.remove'] });
  routes.res({}, () => () => {
    calls.push('plugin');
  });
  app.register({ responseRouter: routes.define });
  app.pushCycle({
    onEventStart: () => {
      calls.push('start');
    },
    onEventFinished: () => {
      calls.push('finish');
    }
  });
  app.on();
  t.after(() => {
    setDirectSend(null);
    app.un();
  });
  setDirectSend((envelope) => {
    calls.push(envelope.payload.input.params.format[0].value);
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: success ? 2000 : 5000, data: {} }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  let id = 0;
  const emit = async (name = 'member.add') => {
    onProcessor(name, {
      MessageId: 'welcome-' + ++id,
      UserId: 'u',
      UserName: '青柠',
      Platform: 'qq-bot',
      BotId: 'b',
      GuildId: 'room',
      ChannelId: 'room',
      SpaceId: 'GROUP:room'
    });
    await wait(50);
    return calls.splice(0);
  };
  const rule = { event: 'member.add', enabled: true, forward: false, blocks: [{ type: 'text', text: '欢迎 {{user.name}}' }] };
  assert.deepEqual((await request()).responses, []);
  await request('event-reply', { ...rule, event: 'unknown' }, 400);
  await request('event-reply', { ...rule, forward: 'false' }, 400);
  await request('event-reply', rule);
  assert.deepEqual(consoleCatalog({kind:'events',search:'member.add'}).items,[{kind:'events',event:'member.add',enabled:true,forward:false}]);
  assert.deepEqual((await request()).responses, [rule]);
  assert.deepEqual(await emit(), ['start', '欢迎 青柠', 'finish']);
  assert.deepEqual(await emit('member.remove'), ['start', 'plugin', 'finish']);
  success = false;
  assert.deepEqual(await emit(), ['start', '欢迎 青柠', 'finish']);
  success = true;
  await request('event-reply', { ...rule, forward: true });
  assert.deepEqual(await emit(), ['start', '欢迎 青柠', 'plugin', 'finish']);
  await request('event-reply', { ...rule, blocks: [] });
  assert.deepEqual(await emit(), ['start', 'finish']);
  await request('event-reply', { ...rule, enabled: false });
  assert.deepEqual(await emit(), ['start', 'plugin', 'finish']);
});

test('account-scoped social actions use authenticated console endpoints', async (t) => {
  const actions = [];
  let profile = { user_id: '9', group_id: '321', role: 'member' };
  t.after(() => setDirectSend(null));
  setDirectSend((envelope) => {
    const { action, input } = envelope.payload;
    actions.push({ action, input });
    const data =
      action === 'member.info'
        ? profile
        : action === 'channel.list'
        ? [
            { guild_id: 'g1', id: 'c1', name: '公告', type: 0 },
            { guild_id: 'g1', id: 'v1', name: '语音', type: 2 }
          ]
        : action === 'guild.list'
        ? [{ group_id: 321, group_name: '测试群' }]
        : action === 'member.list'
        ? { Items: [{ UserId: '9', UserName: '柠檬' }] }
        : [{ user_id: 8, nickname: '好友' }];
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  const queue = await import('../lib/features/contacts/push.js');
  const cwd = process.cwd();
  try {
    process.chdir(dir);
    await queue.startPushes();
  } finally {
    process.chdir(cwd);
  }
  t.after(async () => {

    await queue.stopPushes();
    await (await import('../lib/infrastructure/sql.js')).close();
  });
  const application = {
    BotId: '10001',
    Platform: 'onebot',
    UserId: '9',
    MessageId: 'private-request-1',
    tag: 'REQUEST_ADD_FRIEND'
  };
  onProcessor('private.friend.add', application);
  const { observeRequest } = await import('../lib/features/contacts/management.js');
  await observeRequest({ ...application, name: 'private.friend.add' });
  await wait(30);
  const account = (await request('social', { op: 'bots' })).find((b) => b.BotId === '10001');
  assert.equal(account.requiresMemberRole, true);
  const bot = account.key;
  const call = (op, data = {}, status = 200) => request('social', { bot, op, ...data }, status);
  assert.equal((await call('friends'))[0].name, '好友');
  assert.equal((await call('groups'))[0].id, '321');
  assert.equal((await call('members', { group: '321' }))[0].name, '柠檬');
  await call('kick', { user: '9', group: '321' }, 400);
  await call('deleteFriend', { confirm: true, user: '9' }, 400);
  const memberInput = { group: '321', user: '9', confirm: true };
  const ordinary = profile;
  const beforeGuard = actions.length;
  await call('kick', { ...memberInput, user: '10001' }, 403);
  for (const role of ['owner', 'admin', 'unknown']) {
    profile = { ...ordinary, role };
    await call('kick', memberInput, 403);
    await call('mute', { ...memberInput, value: 60 }, 403);
    await call('admin', { ...memberInput, value: true }, 403);
  }
  profile = { ...ordinary, IsBot: true };
  await call('card', { ...memberInput, value: '测试' }, 403);
  profile = { ...ordinary, group_id: 'other' };
  await call('mute', { ...memberInput, value: 0 }, 409);
  assert.ok(actions.slice(beforeGuard).every(x => ['connection.status', 'member.info'].includes(x.action)));
  profile = { ...ordinary, role: 'admin' };
  await call('admin', { ...memberInput, value: false });
  assert.equal(actions.at(-1).action, 'member.admin');
  profile = ordinary;
  await call('mute', { group: '321', user: '9', value: 60, confirm: true });
  assert.equal(actions.at(-1).action, 'member.mute');
  assert.equal(actions.at(-1).input.BotId, '10001');
  assert.equal(actions.at(-1).input.GuildId, '321');
  assert.equal(actions.at(-1).input.params.duration, 60);
  const direct = { group: '321', confirm: true };
  await call('sendGroup', {
    ...direct,
    blocks: [
      { type: 'mention', userId: '9' },
      { type: 'text', text: '欢迎 {{target.id}}', style: 'bold' },
      { type: 'link', text: '网站', url: 'https://example.org/info' }
    ]
  });
  const sent = actions.at(-1);
  assert.equal(sent.action, 'message.send.channel');
  assert.deepEqual(
    sent.input.params.format.map((x) => x.type),
    ['Mention', 'Text', 'Link']
  );
  assert.equal(sent.input.params.format[1].value, '欢迎 321');
  assert.equal(sent.input.params.format[1].options.style, 'bold');
  assert.equal(sent.input.params.format[2].options.link, 'https://example.org/info');
  const length = actions.length;
  await call('sendGroup', { ...direct, blocks: [{ type: 'mention' }] }, 400);
  await call('sendUser', { confirm: true, user: '8', blocks: [{ type: 'mention', userId: '9' }] }, 400);
  await call('sendGroup', { ...direct, blocks: [{ type: 'attachment', url: 'file:///tmp/test' }] }, 400);
  assert.deepEqual(actions.slice(length).map(x => x.action), Array(3).fill("connection.status"));
  await call('sendUser', { user: '8', confirm: true, blocks: [{ type: 'markdown', items: [{ kind: 'mention', userId: '7' }] }] }, 400);
  for (const kind of ['sender', 'everyone']) await call('sendGroup', { ...direct, blocks: [{ type: 'markdown', items: [{ kind }] }] }, 400);
  await call('sendUser', { user: '8', confirm: true, blocks: [{ type: 'markdown', text: '**你好**' }] });
  assert.equal(actions.at(-1).action, 'message.send.user');
  assert.equal(actions.at(-1).input.params.format[0].type, 'MarkdownOriginal');
  await call('sendUser', { user: '8', confirm: true, value: '旧版文字' });
  assert.equal(actions.at(-1).input.params.format[0].value, '旧版文字');
  await call('sendGroup', {
    ...direct,
    blocks: [
      { type: 'text', text: 'A' },
      { type: 'text', text: 'B', newBubble: true },
      { type: 'mention', userId: '9' }
    ]
  });
  assert.deepEqual(
    actions.filter((x) => x.action !== 'connection.status').slice(-2).map((x) => x.input.params.format.map((p) => p.value)),
    [['A'], ['B', '9']]
  );
  const { observeConnection } = await import(new URL('console/connections.js', runtime));
  observeConnection({ Platform: 'discord', BotId: 'd1', name: 'connection.ready' });
  const discord = (await request('social', { op: 'bots' })).find((b) => b.BotId === 'd1');
  assert.ok(discord.features.includes('channels'));
  assert.deepEqual(
    (await call('channels', { bot: discord.key, group: 'g1' })).map((x) => x.id),
    ['c1']
  );
  const message = { bot: discord.key, group: 'c1', guildId: 'g1', channel: true, value: '测试消息' };
  const beforeSend = actions.length;
  await call('sendGroup', message, 400);
  await call('sendGroup', { ...message, channel: false, confirm: true }, 400);
  assert.ok(actions.slice(beforeSend).every(x => x.action === "connection.status"));
  await call('sendGroup', { ...message, confirm: true });
  assert.equal(actions.at(-1).input.ChannelId, 'c1');
  assert.equal(actions.at(-1).input.GuildId, 'g1');
  const [record] = await call('requests');
  assert(!JSON.stringify(record).includes('private-request-1'));
  await call('decide', { id: record.id, confirm: true, value: false });
  assert.equal(actions.at(-1).input.params.approve, false);
  await call('decide', { id: record.id, confirm: true, value: true }, 400);
});

test('message interception controls forwarding to custom commands', async () => {
  await request();
  await request('rules', [{ trigger: '/帮助', aliases: [], text: '菜单', image: '', enabled: true, help: true, automatic: false }]);
  const rule = { event: 'message.create', enabled: true, forward: false, blocks: [{ type: 'text', text: '接管 {{user.name}}' }] };
  await request('event-reply', rule);

  assert.deepEqual(await dispatch('/帮助'), ['接管 访客']);
  await request('event-reply', { ...rule, forward: true });
  assert.deepEqual(await dispatch('/帮助'), ['接管 访客', '菜单']);
  await request('event-reply', { ...rule, blocks: [] });
  assert.deepEqual(await dispatch('/帮助'), []);
  await request('event-reply', { ...rule, enabled: false });
  assert.deepEqual(await dispatch('/帮助'), ['菜单']);
});

test('console Format segments validate, preview and send in the same order', async () => {
  const { validateBlocks } = await import(new URL('console/storage.js', runtime));
  const { composeBlocks } = await import(new URL('console/blocks.js', runtime));
  const { Format } = await import('alemonjs');
  const url = 'https://example.org/resource';
  const input = [
    { type: 'text', style: 'italic', text: '欢迎' },
    { type: 'mention' },
    { type: 'link', text: '{{name}}', url },
    { type: 'markdown', text: '# {{name}}' },
    {
      type: 'buttons',
      items: [
        { kind: 'command', label: '帮助', value: '/help' },
        { kind: 'link', label: '网站', value: url }
      ]
    },
    { type: 'select', customId: 'region', placeholder: '区域', items: [{ label: '广州', value: 'gz' }] },
    { type: 'embed', title: '卡片', text: '{{name}}' },
    { type: 'audio', url },
    { type: 'video', url },
    { type: 'attachment', url }
  ];
  const values = { name: '小柠檬' };
  const blocks = validateBlocks(input);
  assert.deepEqual(blocks, input);
  const { format } = await composeBlocks(blocks, values, { userId: '7' });
  assert.deepEqual(
    format.value.map((x) => x.type),
    ['Text', 'Mention', 'Link', 'MarkdownOriginal', 'BT.group', 'Select', 'Embed', 'Audio', 'Video', 'Attachment']
  );
  assert.equal(format.value[2].value, values.name);
  assert.equal(format.value[3].value, '# 小柠檬');
  assert.equal(format.value[4].value[0].type, 'BT.row');
  assert.deepEqual(
    format.value[4].value[0].value.map((button) => [button.type, button.value, button.options.type, button.options.data]),
    [
      ['Button', '帮助', 'command', '/help'],
      ['Button', '网站', 'link', url]
    ]
  );
  const multi = validateBlocks([{ ...input[4], rowSizes: [1, 1] }]);
  const output = await composeBlocks(multi, values, {});
  assert.equal(output.format.value.length, 1);
  assert.deepEqual(
    output.format.value[0].value.map((row) => row.value.map((button) => button.options.data)),
    [['/help'], [url]]
  );
  for (const rowSizes of [[2, 0], [1], [1, 2], [], [0.5, 1.5], null]) assert.throws(() => validateBlocks([{ ...input[4], rowSizes }]));
  assert.deepEqual(format.value[5].value, input[5].items);
  assert.equal(format.value[5].options.customId, 'region');
  assert.equal(format.value[6].value.description, values.name);
  const preview = await composeBlocks(blocks, values, { userId: '7', preview: { remaining: 1024 } });
  assert.equal(preview.parts.length, blocks.length);
  assert.equal(preview.format.value.length, 0);
  assert.equal(Format.create().addLink('legacy', { style: 'bold' }).value[0].type, 'Text');
  for (const invalid of [
    { type: 'text', text: 'x', style: 'bad' },
    { type: 'mention', userId: 'all' },
    { type: 'link', text: 'x', url: 'javascript:void(0)' },
    { type: 'buttons', items: [] },
    { type: 'buttons', items: Array(6).fill(input[4].items[0]) },
    { type: 'button', label: '不允许的顶层按钮', value: '/help' },
    { ...input[5], items: [...input[5].items, ...input[5].items] }
  ]) {
    assert.throws(() => validateBlocks([invalid]));
  }
});

test('structured Markdown preserves order, resolves variables, validates targets and never expands a missing sender to everyone', async () => {
  const { validateBlocks } = await import(new URL('console/storage.js', runtime));
  const { composeBlocks } = await import(new URL('console/blocks.js', runtime));
  const { resolveValues } = await import(new URL('console/variables.js', runtime));
  const url = 'https://example.org/resource';
  const items = [
    { kind: 'title', text: '标题' },
    { kind: 'subtitle', text: '副标题' },
    { kind: 'text', text: '欢迎 {{user.name}}' },
    { kind: 'sender' },
    { kind: 'mention', userId: '42' },
    { kind: 'newline' },
    { kind: 'bold', text: '{{help.commands}}' },
    { kind: 'italic', text: '斜体' },
    { kind: 'strike', text: '删除线' },
    { kind: 'link', text: '查看', url },
    { kind: 'image', url },
    { kind: 'list', text: '一\n二' },
    { kind: 'quote', text: '引用' },
    { kind: 'code', text: 'code' },
    { kind: 'divider' },
    { kind: 'button', text: '帮助', command: '/help' },
    { kind: 'raw', text: '**end**' },
    { kind: 'everyone' }
  ];
  const blocks = validateBlocks([{ type: 'markdown', items }]);
  const values = await resolveValues(blocks, { UserName: '小明' }, { 'help.commands': () => '/目录' });
  const { format } = await composeBlocks(blocks, values, { userId: '7' });
  assert.equal(format.value.length, 1);
  const [md] = format.value;
  assert.equal(md.type, 'Markdown');
  assert.deepEqual(
    md.value.map((i) => i.type),
    [
      'title',
      'subtitle',
      'text',
      'mention',
      'mention',
      'newline',
      'bold',
      'italic',
      'strikethrough',
      'link',
      'image',
      'list',
      'blockquote',
      'code',
      'divider',
      'button',
      'content',
      'mention'
    ].map((k) => 'MD.' + k)
  );
  assert.equal(md.value[2].value, '欢迎 小明');
  assert.deepEqual(
    md.value.filter((x) => x.type === 'MD.mention').map((x) => x.value),
    ['7', '42', 'everyone']
  );
  assert.equal(md.value[6].value, '/目录');
  assert.equal(md.value[15].options.data, '/help');
  const preview = await composeBlocks(blocks, values, { preview: { remaining: 1024 }, userId: '7' });
  assert.deepEqual(
    preview.parts.filter((p) => p.type === 'mention').map((p) => p.value),
    ['7', '42', '所有人']
  );
  const safe = await composeBlocks([{ type: 'markdown', items: [{ kind: 'sender' }, { kind: 'text', text: '@昵称' }] }], {}, {});
  assert.deepEqual(safe.format.value[0].value, [{ type: 'MD.text', value: '@昵称' }]);
  for (const invalid of [
    [],
    Array(33).fill({ kind: 'newline' }),
    [{ kind: 'mention', userId: 'everyone' }],
    [{ kind: 'mention', userId: 'x"' }],
    [{ kind: 'image', url: 'file:///x' }],
    [{ kind: 'button', text: 'bad', command: '' }],
    [{ kind: 'unknown' }]
  ]) {
    assert.throws(() => validateBlocks([{ type: 'markdown', items: invalid }]));
  }
});

test('custom command JSON migration previews without writing, restores assets and protects existing aliases', async () => {
  await request();
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('test-image')]);
  const { uploaded } = await request('upload', png);
  const canvas = {
    width: 320,
    height: 200,
    background: '#ffffff',
    layers: [{ type: 'image', x: 0, y: 0, width: 64, height: 64, asset: uploaded, radius: 0, fit: 'contain' }]
  };
  const baseRule = { enabled: true, help: false, automatic: false, text: 'hello', image: '', aliases: [] };
  const original = { ...baseRule, trigger: '/原有', aliases: ['/别名'] };
  const second = { ...baseRule, trigger: '/保留', aliases: ['/占用'] };
  const portable = {
    ...baseRule,
    trigger: '/图文',
    aliases: ['/图片'],
    permission: { ...policy, scope: 'private' },
    blocks: [
      { type: 'text', text: '第一条' },
      {
        type: 'markdown',
        newBubble: true,
        items: [
          { kind: 'image', canvas, width: 120, height: 80 },
          { kind: 'image', url: uploaded }
        ]
      },
      { type: 'image', image: uploaded }
    ]
  };
  const conflict = { ...baseRule, trigger: '/不同', aliases: ['/占用'] };
  const exported = await request('rules', [portable, { ...original, text: '新的回复' }, conflict, { ...baseRule, trigger: '/不导出' }]);
  const triggers = ['/图文', '/原有', '/不同'];
  await request('rules-export', { triggers }, 401, 'bad');
  await request('rules-export', { triggers: ['/不存在'] }, 400);
  const bundle = await request('rules-export', { triggers });
  assert.deepEqual(bundle.rules, exported.rules.slice(0, 3));
  assert.deepEqual(Object.keys(bundle.assets), [uploaded]);
  assert.equal(JSON.stringify(bundle).includes('private-value'), false);
  await request('rules', [original, second]);
  const assetPath = join(file + '.console', 'assets', uploaded);
  rmSync(assetPath);
  const before = await request();
  await request('rules-preview', { bundle, single: true }, 400);
  const single = { ...bundle, rules: [bundle.rules[0]] };
  const draft = await request('rules-preview', { bundle: single, single: true });
  assert.deepEqual(draft, { item: exported.rules[0], missing: [uploaded] });
  assert.deepEqual((await request()).rules, before.rules);
  await request('rules-preview', { bundle: { ...single, responses: [] }, single: true }, 400);
  const entries = await request('rules-preview', { bundle });
  assert.deepEqual(
    entries.map((e) => e.status),
    ['add', 'replace', 'skip']
  );
  assert.deepEqual((await request()).assets, before.assets);
  for (const invalid of [
    { ...bundle, version: 2 },
    { ...bundle, assets: {} },
    { ...bundle, assets: { [uploaded]: 'AAAA' } },
    { ...bundle, rules: bundle.rules.slice(1) },
    { ...bundle, rules: [portable, portable] }
  ]) {
    await request('rules-import', { bundle: invalid, replace: true }, 400);
  }
  assert.deepEqual((await request()).rules, before.rules);
  assert.deepEqual((await request()).assets, before.assets);
  writeFileSync(assetPath, Buffer.concat([png, Buffer.from('wrong')]));
  await request('rules-preview', { bundle }, 400);
  await request('rules-import', { bundle, replace: true }, 400);
  assert.deepEqual((await request()).rules,before.rules);
  rmSync(assetPath);
  const merged = await request('rules-import', { bundle, replace: false });
  assert.deepEqual(merged.rules, [original, second, exported.rules[0]]);
  assert.ok(readFileSync(assetPath).equals(png));
  const updated = await request('rules-import', { bundle, replace: true });
  assert.deepEqual(updated.rules, [exported.rules[1], second, exported.rules[0]]);
  assert.deepEqual((await request()).rules, updated.rules);
  await request('rules-preview', { bundle: { version: 1, rules: [original] } });
  const current = version;
  version = before.revision;
  await request('rules-import', { bundle, replace: true }, 409);
  version = current;
});

test('media estimate checks the selected bot, exposes counts only and never uploads', async (t) => {
  const { observeConnection: observe } = await import(new URL('console/connections.js', runtime));
  const calls = [];
  setDirectSend((envelope) => {
    const { action, input } = envelope.payload;
    calls.push([action, input.BotId]);
    const data =
      action === 'media.resource.capabilities'
        ? { usages: { markdown: { list: true, maxItems: 100, available: true } } }
        : { Total: 99, Items: [{ reference: 'private-url' }] };
    queueMicrotask(() => {
      clearTimeout(actionRequestTimeouts.get(envelope.id));
      actionRequestTimeouts.delete(envelope.id);
      actionRequestResolves.get(envelope.id)?.([{ code: 2000, data }]);
      actionRequestResolves.delete(envelope.id);
    });
    return true;
  });
  t.after(() => setDirectSend(null));
  for (const BotId of ['image-a', 'image-b']) observe({ Platform: 'qq-bot', BotId, name: 'connection.ready' });
  const query = { op: 'mediaInfo', platform: 'qq-bot', uploads: 2 };
  const list = await request('social', query);
  assert.equal(calls.length, 0);
  const bot = list.accounts.find((b) => b.id === 'image-b').key;
  const result = await request('social', { ...query, bot });
  assert.equal(result.estimated.quotaCost, 2);
  assert.equal(result.quota.remaining, 1);
  assert(!JSON.stringify(result).includes('private-url'));
  await request('social', { ...query, uploads: -1, bot }, 400);
  assert.deepEqual(calls, [
    ['media.resource.capabilities', 'image-b'],
    ['media.resource.list', 'image-b']
  ]);
});

test('事件迁移保留多气泡、内嵌画布、素材、静默拦截和启用状态，错误时不改写', async () => {
  await request();
  const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.from('event-transfer')]);
  const {uploaded}=await request('upload',png);
  const canvas={width:320,height:200,background:'#ffffff',layers:[{type:'image',x:0,y:0,width:64,height:64,asset:uploaded,radius:0,fit:'contain'}]};
  const image={event:'guild.join',enabled:false,forward:true,blocks:[{type:'text',text:'欢迎 {{user.name}}'},{type:'markdown',newBubble:true,items:[{kind:'image',canvas,width:120,height:80}]}]};
  const silent={event:'guild.exit',enabled:true,forward:false,blocks:[]};
  await request('event-reply',image);
  await request('event-reply',silent);
  const events=[image.event,silent.event];
  await request('events-export',{events},401,'bad');
  const bundle=await request('events-export',{events});
  assert.deepEqual(Object.keys(bundle.assets),[uploaded]);
  assert.equal(bundle.responses.length,2);
  const other={...silent,enabled:false,forward:true};
  const saved=await request('event-reply',other);
  const path=join(file+'.console','operations','events','event-replies.json');
  const remaining=saved.responses.filter(r=>r.event!==image.event);
  writeFileSync(path,JSON.stringify({version:1,rules:remaining}));
  assert.throws(()=>readFileSync(join(file+'.console','event-replies.json')),{code:'ENOENT'});
  rmSync(join(file+'.console','assets',uploaded));
  const before=await request();
  const draftRequest = { single: true, event: 'member.add', bundle: { ...bundle, responses: [bundle.responses[0]] } };
  await request('events-preview', { ...draftRequest, bundle }, 400);
  await request('events-preview', { ...draftRequest, event: 'unknown' }, 400);
  const draft = await request('events-preview', draftRequest);
  assert.deepEqual(draft.item, { ...bundle.responses[0], event: 'member.add' });
  assert.deepEqual(draft.missing, [uploaded]);
  assert.deepEqual((await request()).responses, before.responses);
  const preview=await request('events-preview',{bundle});
  assert.deepEqual(preview.map(x=>[x.status,x.bubbles]),[['add',2],['replace',0]]);
  assert.deepEqual((await request()).assets,before.assets);
  for(const bad of [{...bundle,assets:{}},{...bundle,kind:'commands'},{...bundle,assets:{[uploaded]:'AAAA'}},{...bundle,responses:[image,image]},{...bundle,responses:[image,{...silent,event:'unknown'}]}]){
    await request('events-import',{bundle:bad,replace:true},400);
  }
  assert.deepEqual((await request()).responses,remaining);
  const assetPath=join(file+'.console','assets',uploaded);
  writeFileSync(assetPath,Buffer.from('broken'));
  await request('events-preview',{bundle},400);
  await request('events-import',{bundle,replace:true},400);
  assert.deepEqual((await request()).responses,remaining);
  rmSync(assetPath);
  const merged=await request('events-import',{bundle,replace:false});
  assert.deepEqual(merged.responses.find(x=>x.event===silent.event),other);
  assert.deepEqual(merged.responses.find(x=>x.event===image.event),bundle.responses[0]);
  assert.ok(merged.assets.includes(uploaded));
  version=before.revision;
  await request('events-import',{bundle,replace:true},409);
  await request();
  const result=await request('events-import',{bundle,replace:true});
  assert.deepEqual(result.responses.find(x=>x.event===silent.event),silent);
  assert.deepEqual(result.responses.filter(x=>!events.includes(x.event)),before.responses.filter(x=>!events.includes(x.event)));
});

test('administrator plugin settings persist only allowed fields and reject stale edits', async () => {
  const before = YAML.parse(raw());
  const settings = await request('plugin-settings', { op: 'read' });
  for (const removed of ['groupReaders','moderators','pushers']) {
    assert.equal(Object.hasOwn(settings.values,removed),false);
    assert.equal(Object.hasOwn(settings.defaults,removed),false);
    await request('plugin-settings',{op:'save',patch:{[removed]:['legacy-app']}},400);
  }
  const patch = { recent: !settings.values.recent, syncAccounts: [{ platform: 'icqq', botId: '001' }] };
  await request('plugin-settings', { op: 'save', patch: { syncSeconds: 59 } }, 400);
  await request('plugin-settings', { op: 'save', patch: { apps: {} } }, 400);
  const saved = await request('plugin-settings', { op: 'save', patch });
  assert.deepEqual(saved.values, { ...settings.values, ...patch });
  version = settings.revision;
  await request('plugin-settings', { op: 'save', patch: { activity: true } }, 409);
  assert.deepEqual(YAML.parse(raw()), { ...before, 'alemonjs-console': { ...before['alemonjs-console'], ...patch } });
});
