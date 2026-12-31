import test from 'node:test';
import assert from 'node:assert/strict';
import { createResult, getConfig, ResultCode } from 'alemonjs';
import { createTestApp } from 'alemonjs/testing';
import { GROUP_AT_MESSAGE_CREATE, C2C_MESSAGE_CREATE } from '../node_modules/@alemonjs/qq-bot/lib/sends.js';
import { closeRenderer } from '../lib/features/groups/render.js';
import { cardButtons, deliverCard, replyTarget } from '../lib/features/card-delivery.js';

test('QQ group and C2C cards use a single upload, keyboard and scoped callback', async t => {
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
  const buttons = ['今日', '昨日', '本周', '本月', '刷新'].map(title => ({ title, command: '/发言榜 ' + title }));
  const card = { title: '发言榜', subtitle: '仅一次', rows: [{ label: '第一名', value: '3 次' }], buttons };
  for (const factory of ['groupMessage', 'privateMessage']) {
    const event = app.events[factory]({ platform: 'qq-bot', userId: 'u', groupId: 'g', botId: 'local' });
    const run = async () => {
      attempts.length = uploads.length = requests.length = 0;
      let result;
      const call = await app.runHandler(async source => {
        result = await deliverCard({ source, card, actor: 'u', footer: '群聊互动', issue: b => 'aci:' + buttons.indexOf(b), commands: ['/发言榜 今日'] });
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
      buttons.map((_, i) => 'aci:' + i)
    );
    assert.ok(actions.every(a => a.type === 1 && a.permission.specify_user_ids[0] === 'u'));
    rejection = [{ code: ResultCode.Fail, media: { stage: 'prepare', reason: 'MESSAGE_COMBINATION_UNSUPPORTED' } }];
    assert.equal((await run()).mode, 'image');
    assert.equal(attempts.length, 2);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].media.file_info, 'console-image');
    assert.equal(requests[0].keyboard, undefined);
    assert.equal(requests[0].content, '/发言榜 今日');
    rejection = [{ code: ResultCode.Fail, message: 'timeout' }];
    assert.equal((await run()).state, 'unconfirmed');
    assert.equal(attempts.length, 1);
    combinations = { image: { buttonGroup: false }, markdown: { buttonGroup: true } };
    assert.equal((await run()).mode, 'buttons');
    assert.equal(requests.length, 1);
    assert.equal(requests[0].msg_type, 2);
    assert.match(requests[0].markdown.content, /card\.webp/);
    assert.equal(requests[0].keyboard.content.rows[0].buttons[0].action.data, 'aci:0');
    combinations = { image: { buttonGroup: false }, markdown: { buttonGroup: false } };
    assert.equal((await run()).mode, 'image');
    assert.equal(attempts.length, 1);
    assert.equal(requests[0].keyboard, undefined);
  }
});

test('approval pairs and annual navigation keep their full callback arguments', () => {
  const approvals = Array.from({ length: 5 }, (_, i) =>
    ['同意', '拒绝'].map(title => ({ title: title + ' ' + (i + 1), command: title + ' request-' + i }))
  ).flat();
  const issued = [];
  const keyboard = cardButtons(approvals, 'admin', b => {
    issued.push(b.command);
    return 'acg:' + issued.length;
  });
  assert.equal(keyboard.value.value.length, 5);
  assert.ok(keyboard.value.value.every(row => row.value.length === 2));
  assert.deepEqual(
    issued,
    approvals.map(b => b.command)
  );
  assert.ok(!JSON.stringify(keyboard.value).includes('request-'));
  const annual = { title: '我的年度报告', command: '/我的年度报告 2025' };
  const nav = cardButtons([annual], 'u', b => {
    assert.equal(b.command, '/我的年度报告 2025');
    return 'aci:annual';
  });
  assert.equal(nav.value.value[0].value[0].value, '我的年报');
  assert.deepEqual(replyTarget({ name: 'private.interaction.create', MessageId: 'm', EventId: 'e', Platform: 'qq-bot' }), { eventId: 'e' });
});
