import { imageSize } from 'image-size';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('主人状态卡片、群聊脱敏、账号隔离和快捷操作重放防护', async t => {
  const cwd = process.cwd(),
    dir = await mkdtemp(join(tmpdir(), 'console-status-'));
  process.chdir(dir);
  const { getConfig, shutdownLogger, useRuntimeStatus } = await import('alemonjs');
  const { runtimeScope } = await import(new URL('./common/runtime-scope.js', import.meta.resolve('alemonjs')));
  const { handleStatus, statusView, statusCard } = await import('../lib/features/status-command.js');
  const { robotStatus } = await import('../lib/features/runtime-status.js');
  const { renderCard, closeRenderer } = await import('../lib/features/groups/render.js');
  t.after(async () => {
    await closeRenderer();
    getConfig().dispose();
    await shutdownLogger();
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  });
  const e = {
    name: 'private.message.create',
    IsMaster: true,
    UserId: 'owner',
    Platform: 'qq-bot',
    BotId: '42',
    IsPrivate: true,
    OpenId: 'C2C:owner',
    MessageText: '/机器人状态',
    MessageId: 'id'
  };
  const sends = [];
  let native = true;
  const scope = {
    resources: new Map(),
    now: Date.now,
    async action({ action, payload }) {
      if (action === 'connection.status')
        return [{ code: 2000, data: { Platform: 'qq-bot', bots: [{ BotId: '42', state: 'ready', secret: 'redacted' }] } }];
      if (action === 'media.resource.capabilities')
        return [
          {
            code: 2000,
            data: { combinations: { image: { buttonGroup: native === true }, markdown: { buttonGroup: native === 'markdown' } } }
          }
        ];
      if (action === 'media.resource.resolve')
        return [
          {
            code: 2000,
            data: {
              type: 'image',
              kind: 'media-resource',
              id: 'fixture',
              usage: 'markdown',
              owner: { platform: 'qq-bot', botId: '42' },
              reference: 'https://example.invalid/status.png'
            }
          }
        ];
      if (action === 'message.send') sends.push(payload);
      return [{ code: 2000, data: {} }];
    }
  };
  await runtimeScope.run(scope, async () => {
    assert.ok(useRuntimeStatus().version);
    for (const change of [
      { IsMaster: false },
      { IsMaster: 'true' },
      { IsBot: true },
      { MessageText: '/状态' },
      { SpaceId: 'GROUP:g' },
      { OpenId: 'C2C:other' },
      { MessageText: '/机器人状态x' },
      { Target: { scope: 'group', targetId: 'other' } }
    ]) {
      assert.equal(await handleStatus({ ...e, ...change }), false);
    }
    assert.equal(sends.length, 0);
    const s = await robotStatus();
    assert.equal(s.online, 1);
    assert.equal(JSON.stringify(s).includes('redacted'), false);
    const webp = await renderCard(statusCard(s, '概览'), '运行监控', 'webp', 'qq-bot');
    assert.equal(webp.toString('ascii', 8, 12), 'WEBP');
    assert.equal(imageSize(webp).width, 820);
    await handleStatus(e);
    assert.equal(sends.length, 1);
    assert.equal(sends[0].target.targetId, 'owner');
    const keys = JSON.stringify(sends[0].params.format).match(/acs:[a-f0-9-]+/g);
    assert.equal(keys?.length, 5);
    const press = {
      ...e,
      name: 'private.interaction.create',
      MessageText: keys[0],
      Target: { scope: 'c2c', targetId: 'owner', BotId: '42' }
    };
    for (const change of [
      { IsMaster: false },
      { UserId: 'other' },
      { Platform: 'discord' },
      { BotId: '43' },
      { name: 'interaction.create' },
      { Target: { scope: 'group', targetId: 'owner' } }
    ]) {
      assert.equal(statusView({ ...press, ...change }), undefined);
    }
    assert.equal(await handleStatus(press), true);
    assert.equal(sends.length, 2);
    assert.equal(await handleStatus(press), false);
    native = 'markdown';
    await handleStatus(e);
    assert.equal(sends.length, 3);
    const markdown = JSON.stringify(sends.at(-1).params.format);
    assert.match(markdown.slice(-3500), /acs:/);
    const dimensions = [];
    JSON.parse(markdown, (key, value) => {
      if (key === 'options' && value?.width) dimensions.push([value.width, value.height]);
      return value;
    });
    assert.deepEqual(dimensions, [[820, imageSize(webp).height]]);
    native = false;
    await handleStatus({ ...e, MessageText: '/机器人状态 今日' });
    assert.equal(JSON.stringify(sends.at(-1).params.format).includes('acs:'), false);
    await handleStatus({ ...e, name: 'message.create', IsPrivate: false, SpaceId: 'GROUP:g', GuildId: 'g', OpenId: '' });
    const summary = JSON.stringify(sends.at(-1).params.format);
    assert.match(summary, /私聊/);
    assert.doesNotMatch(summary, /CPU|账号|acs:/);
  });
});
