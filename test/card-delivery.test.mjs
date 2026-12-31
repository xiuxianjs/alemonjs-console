import test from 'node:test';
import assert from 'node:assert/strict';
import { createResult, getConfig, ResultCode } from 'alemonjs';
import { createTestApp } from 'alemonjs/testing';
import { GROUP_AT_MESSAGE_CREATE, C2C_MESSAGE_CREATE } from '../node_modules/@alemonjs/qq-bot/lib/sends.js';
import { closeRenderer } from '../lib/features/groups/render.js';
import { cardButtons, deliverCard, layoutButtons, replyTarget } from '../lib/features/card-delivery.js';

test('QQ group and C2C cards use a single upload, keyboard and scoped DSL commands', async t => {
  const app = createTestApp();
  t.after(async () => {
    await closeRenderer();
    await app.dispose();
    getConfig().dispose?.();
  });
  const requests = [],
    uploads = [],
    attempts = [];
  let rejection, combinations;
  const upload = async (_, body) => {
    uploads.push(body);
    return { file_info: 'console-image' };
  };
  const post = async (_, body) => {
    requests.push(body);
    return { id: 'sent' };
  };
  const client = { postRichMediaByGroup: upload, postRichMediaByUser: upload, groupOpenMessages: post, usersOpenMessages: post };
  app.actions.on('media.resource.capabilities', () => [
    createResult(ResultCode.Ok, 'fixture', {
      usages: { message: { available: true, upload: true, scope: 'conversation' } },
      combinations
    })
  ]);
  app.actions.on('media.resource.resolve', ({ payload }) => [
    createResult(ResultCode.Ok, 'fixture', {
      kind: 'media-resource',
      type: 'image',
      id: 'fixture',
      usage: 'markdown',
      reference: 'https://example.invalid/card.webp',
      owner: { platform: 'qq-bot', botId: payload.target.BotId ?? 'local' }
    })
  ]);
  app.actions.on('message.send', ({ payload: { event, params } }) => {
    const { format, replyId } = params;
    attempts.push(replyId);
    if (rejection) {
      const results = rejection;
      rejection = undefined;
      return results;
    }
    const route = event.name.startsWith('private.') ? C2C_MESSAGE_CREATE : GROUP_AT_MESSAGE_CREATE;
    return route(client, event, format, { replyId });
  });
  const buttons = ['今日', '昨日', '本周', '本月', '刷新'].map(title => ({ type: 'command', title, command: '/柠檬发言榜 ' + title }));
  const card = { title: '发言榜', subtitle: '仅一次', rows: [{ label: '第一名', value: '3 次' }], buttons };
  for (const factory of ['groupMessage', 'privateMessage']) {
    const event = app.events[factory]({ platform: 'qq-bot', userId: 'u', groupId: 'g', botId: 'local' });
    const run = async () => {
      attempts.length = uploads.length = requests.length = 0;
      let result;
      const call = await app.runHandler(async source => {
        result = await deliverCard({ source, card, actor: 'u', footer: '群聊互动', fallback: '发言榜', keyboard: { command: b => b.command }, commands: ['/柠檬发言榜 今日'] });
      }, event);
      assert.deepEqual(call.errors, []);
      assert.ok(attempts.every(id => id === event.MessageId));
      return result;
    };
    combinations = { image: { buttonGroup: true } };
    assert.equal((await run()).mode, 'buttons');
    assert.equal(requests.length, 1);
    assert.equal(uploads.length, 1);
    const [body] = requests;
    assert.equal(body.msg_type, 7);
    assert.equal(body.msg_id, event.MessageId);
    assert.equal(body.media.file_info, 'console-image');
    assert.ok(!body.content);
    const rows = body.keyboard.content.rows;
    assert.deepEqual(
      rows.map(row => row.buttons.length),
      [3, 2]
    );
    assert.notEqual(rows[0].buttons[0].render_data.style, rows[1].buttons[0].render_data.style);
    const actions = rows.flatMap(row => row.buttons.map(button => button.action));
    assert.deepEqual(
      actions.map(a => a.data),
      buttons.map(b => b.command)
    );
    assert.ok(actions.every(a => a.type === 2 && a.enter && a.permission.specify_user_ids[0] === 'u'));
    rejection = [{ code: ResultCode.Fail, media: { stage: 'prepare', reason: 'MESSAGE_COMBINATION_UNSUPPORTED' } }];
    assert.equal((await run()).mode, 'image');
    assert.equal(attempts.length, 2);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].media.file_info, 'console-image');
    assert.equal(requests[0].keyboard, undefined);
    assert.equal(requests[0].content, '/柠檬发言榜 今日');
    rejection = [{ code: ResultCode.Fail, message: 'timeout' }];
    assert.equal((await run()).state, 'unconfirmed');
    assert.equal(attempts.length, 1);
    combinations = { image: { buttonGroup: false }, markdown: { buttonGroup: true } };
    assert.equal((await run()).mode, 'buttons');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].msg_type, 2);
    assert.match(requests[0].markdown.content, /card\.webp/);
    assert.equal(requests[0].keyboard.content.rows[0].buttons[0].action.data, '/柠檬发言榜 今日');
    card.text = '已完成验证';
    assert.equal((await run()).mode, 'text');
    assert.equal(uploads.length, 0);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].markdown.content.trim(), card.text);
    assert.equal(requests[0].keyboard.content.rows[0].buttons[0].render_data.label, '今日');
    delete card.text;
    combinations = { image: { buttonGroup: false }, markdown: { buttonGroup: true }, buttonGroup: { maxButtons: 2 } };
    assert.equal((await run()).mode, 'buttons');
    assert.equal(requests[0].keyboard.content.rows[0].buttons.length, 2);
    assert.match(requests[0].markdown.content, /柠檬发言榜 本周/);
    combinations = { image: { buttonGroup: false }, markdown: { buttonGroup: false } };
    assert.equal((await run()).mode, 'image');
    assert.equal(attempts.length, 1);
    assert.equal(requests[0].keyboard, undefined);
  }
});

test('approval pairs hide request IDs and annual navigation preserves its DSL arguments', () => {
  const approvals = Array.from({ length: 5 }, (_, i) =>
    ['同意', '拒绝'].map(title => ({ type: 'call', title: title + ' ' + (i + 1), command: title + ' request-' + i }))
  ).flat();
  const issued = [];
  const keyboard = cardButtons(approvals, 'admin', { command: () => undefined, issue: b => {
    issued.push(b.command);
    return 'acg:' + issued.length;
  } });
  assert.equal(keyboard.value.value.length, 5);
  assert.ok(keyboard.value.value.every(row => row.value.length === 2));
  assert.deepEqual(
    issued,
    approvals.map(b => b.command)
  );
  assert.ok(!JSON.stringify(keyboard.value).includes('request-'));
  assert.ok(keyboard.value.value.every(row => row.value.every(b => b.options.type === 'call' && !b.options.autoEnter)));
  const annual = { type: 'command', title: '我的年度报告', command: '/柠檬我的年度报告 2025' };
  const nav = cardButtons([annual], 'u', { command: b => b.command });
  assert.equal(nav.value.value[0].value[0].options.data, annual.command);
  assert.equal(nav.value.value[0].value[0].value, '我的年报');
  assert.deepEqual(replyTarget({ name: 'private.interaction.create', MessageId: 'm', EventId: 'e', Platform: 'qq-bot' }), { eventId: 'e' });
});

test('layout respects limits, keeps command arguments and never exposes callback payloads', () => {
  const first = { type: 'command', title: '成员', command: '/柠檬管理成员 2' };
  const second = { type: 'command', title: '刷新成员', command: '/柠檬管理刷新成员' };
  const sensitive = { type: 'call', title: '同意', command: '同意 secret' };
  const keyboard = { command: b => b.command, issue: () => assert.fail('unsupported callback') };
  const result = layoutButtons([first, first, sensitive, second], keyboard, { permissions: false, maxButtons: 1 });
  assert.deepEqual(result.rows, [[[first.title, first.command, 'command']]]);
  assert.deepEqual(result.overflow, [second.command]);
  assert.equal(layoutButtons([first, second], keyboard, { maxColumns: 1 }).rows.length, 2);
  assert.deepEqual(layoutButtons([first], keyboard, { callbackBytes: 4 }).overflow, [first.command]);
});

test('non-QQ native image buttons and safe text fallback after rejected upload', async t => {
  const app = createTestApp();
  t.after(async () => {
    await closeRenderer();
    await app.dispose();
    getConfig().dispose?.();
  });
  const event = app.events.groupMessage({ platform: 'discord', userId: 'u', groupId: 'g', botId: 'local' });
  const formats = [];
  app.actions.on('media.resource.capabilities', () => [
    createResult(ResultCode.Ok, 'fixture', { usages: {}, combinations: { image: { buttonGroup: true }, text: { buttonGroup: true } } })
  ]);
  app.actions.on('message.send', ({ payload }) => {
    formats.push(payload.params.format);
    return formats.length === 1 ? [{ code: ResultCode.Fail, media: { stage: 'prepare' } }] : [createResult(ResultCode.Ok, 'sent')];
  });
  const nav = { type: 'command', title: '刷新成员', command: '/柠檬管理刷新成员' };
  const card = { title: '管理面板', subtitle: '请求', rows: [], buttons: [nav, { type: 'call', title: '审批', command: '同意 secret' }] };
  const call = await app.runHandler(async source => {
    const result = await deliverCard({ source, card, actor: 'u', footer: '群聊管理', keyboard: { command: b => b.command },
      commands: [nav.command], fallback: '管理面板' });
    assert.equal(result.state, 'confirmed');
    assert.equal(result.mode, 'text');
  }, event);
  assert.deepEqual(call.errors, []);
  assert.deepEqual(formats.map(f => f.map(part => part.type)), [['Image', 'BT.group'], ['Text', 'BT.group']]);
  for (const format of formats) {
    const keys = JSON.stringify(format[1]);
    assert.match(keys, /柠檬管理刷新成员/);
    assert.doesNotMatch(keys, /secret|acg:/);
  }
});
