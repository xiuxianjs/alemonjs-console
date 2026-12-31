import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
export async function checkCards({ admin, event, runAdapter, scope, sent, db, observe, groupPlatform }) {
  const { groupCommand } = await import('../lib/command-patterns.js');
  const { handleChat } = await import('../lib/features/groups/commands.js');
  const { transport, takeButton } = await import('../lib/features/groups/cards.js');
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { directory } = await import('../lib/features/groups/rules.js');
  const g = { platform: 'qq-bot', botId: 'qq', groupId: 'cardcheck' },
    ident = { Platform: g.platform, BotId: g.botId, GuildId: g.groupId };
  await observe(g, 'connection.ready');
  await admin('updateGroupRules', {
    ...g,
    revision: 0,
    confirm: true,
    patch: { chat: true, cards: true, verify: true, notify: false, requestButtons: true, admins: ['some'] }
  });
  for (let i = 1; i <= 7; i++) await event('notice.create', 'app' + i, { ...ident, value: { join_request_id: 'check-' + i, member_openid: 'app' + i } });
  const day = 86400000,
    now = Date.now();
  for (let i = 0; i < 24; i++) await event('message.create', 'speaker' + i, { ...ident, UserName: '测试成员' + (i + 1), MessageText: '你好' });
  const { speakers } = await db.sql();
  for (let i = 0; i < 12; i++) await speakers.update({ lastSeen: now - 10 * day }, { where: { directory: directory(g), userId: 'speaker' + i } });
  await (await db.sql()).coverage.upsert({ id: directory(g), since: now - 60 * day });
  let noKeyboard = false,
    card,
    format,
    count = 0,
    policy;
  const mock = {
    ...scope,
    resources: new Map(),
    async action(p) {
      const ok = data => [{ code: 2000, data }];
      switch (p.action) {
        case 'media.resource.capabilities':
          if (noKeyboard) return ok({ combinations: { buttonGroup: { asText: true } } });
          return ok({ combinations: { text: { buttonGroup: true }, image: { buttonGroup: true }, markdown: { buttonGroup: true } } });
        case 'message.send':
          format = p.payload.params.format;
          return ok({ id: 'reply' + count });
        case 'guild.info':
          return ok({ GuildName: '群名', MemberCount: 23 });
        case 'guild.bot.info':
          return ok({ role: 'admin', adminPermissions: [] });
        case 'guild.mute.get':
          return ok({ global: { mode: 'none' }, members: [{ userId: '102', userName: '测试', expiresAt: now + day }] });
        case 'request.policy.list':
          return ok({ Items: policy ? [policy] : [], HasMore: false });
        case 'request.policy.create':
        case 'request.policy.update':
          policy = { id: 'one', guildIds: [g.groupId], enabled: p.payload.params.enabled };
          return ok(policy);
        default:
          return scope.action(p);
      }
    }
  };
  const original = transport.send,
    fetch = platform.fetchList,
    info = groupPlatform.info;
  const rows = Array.from({ length: 23 }, (_, i) => ({ id: String(4000 + i), name: '成员' + i, note: '', role: 'member', joinedAt: now - 40 * day }));
  const failures = [];
  try {
    platform.fetchList = async () => ({ rows, partial: false });
    groupPlatform.info = async () => ({ ...rows[0], protected: false });
    transport.send = (...args) => {
      card = args[1];
      return original(...args);
    };
    async function check(command, key) {
      card = format = undefined;
      const before = sent.length;
      await runAdapter(mock, () =>
        handleChat(
          g,
          'operator',
          {
            ...ident,
            name: key ? 'interaction.create' : 'message.create',
            UserId: 'operator',
            IsMaster: true,
            MessageId: 'cc' + ++count,
            MessageText: '/群管' + command
          },
          key
        )
      );
      if (noKeyboard) {
        if (card.text) {
          assert.ok(sent.length > before && sent.at(-1).text.includes(card.text));
          assert.ok(!format);
          return sent.at(-1).text;
        }
        assert.deepEqual(
          format.map(x => x.type),
          ['Image', 'Text']
        );
        for (const b of card.buttons) assert.ok(JSON.stringify(format[1]).includes('/群管' + b.command));
        assert.ok(!JSON.stringify(format[1]).includes('acg:'));
        return;
      }
      const reply = sent.length > before ? sent.at(-1).text : '';
      if (card?.text) {
        assert.equal(format?.[0]?.type, 'Text', command);
        assert.equal(format[0].value, card.text, command);
        assert.equal(format.length, 2, command);
        assert.ok(!card.rows.length, command);
      }
      if (!card) {
        assert.ok(reply, command + ' 未收到文本回复，卡片标题 ' + (card?.title ?? '无'));
        return reply;
      }
      for (const button of card?.buttons ?? []) {
        assert.doesNotMatch(button.title, /管理员专属|群主专属|仅限|归属|权限|主人可用|仅本人|发起人/);
        assert.ok(['/柠檬状态', '/柠檬互动'].includes(button.command) || groupCommand('/群管' + button.command), command + ' → ' + button.command);
      }
      const keys = format?.find(x => x.type === "BT.group")?.value?.flatMap(row => row.value.map(b => b.options.data)) ?? [];
      if (!card || !keys.length || keys.length !== card.buttons.length)
        failures.push([command, reply.slice(0, 60), card?.title, keys.length, card?.buttons.length]);
      else {
        if (card.text) {
          assert.equal(format[1].type, 'BT.group');
          assert.deepEqual(keys.map(k => k.startsWith('/群管') ? k.slice(3) : takeButton(g, 'operator', k)?.command), card.buttons.map(b => b.command));
          if (command === '违禁词 清空') return card.manualText;
          return keys;
        }
        assert.deepEqual(format.map(x => x.type), card.caption ? ['Image', 'Text', 'BT.group'] : ['Image', 'BT.group'], command);
        if (card.caption) assert.equal(format[1].value, card.caption);
        const bytes = Buffer.from(format[0].value.slice('base64://'.length), 'base64');
        assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
        assert.equal(format[0].options.width, 820);
        if (command === '发言榜 7 2' || command === '潜水榜 7 2') {
          assert.equal(card.offset, 10);
          assert.equal(card.rows.length, 2, command);
        }
        if (command === '入群申请 2') {
          assert.equal(card.buttons.length, 9);
          assert.ok(keys.some(k => k.startsWith('/群管入群申请 ')));
          assert.ok(keys.some(k => k.startsWith('acg:')));
          card.buttons.forEach((button, i) => {
            if (/^(同意|拒绝) /.test(button.command)) assert.match(keys[i], /^acg:/);
          });
        }
        if (command === '成员 2') {
          assert.ok(keys.includes('/群管成员 1'));
          assert.ok(keys.includes('/群管刷新成员'));
          assert.ok(keys.every(k => k.startsWith('/群管')));
        }
        if (card.layout === 'cleanup' && card.rows.length) assert.ok(keys.every(k => k.startsWith('acg:')));
        if (command === '成员 2') assert.equal(card.rows[0].value, '4020');
        assert.deepEqual(
          keys.map(k => k.startsWith('/群管') ? k.slice('/群管'.length) : k.startsWith('/') ? k : takeButton(g, 'operator', k)?.command),
          card.buttons.map(b => b.command)
        );
        const output = process.env.CONSOLE_CARD_PREVIEW_DIR;
        if (output) {
          const file = createHash('sha256').update(bytes).digest('hex') + '.webp';
          if (!existsSync(join(output, file))) writeFileSync(join(output, file), bytes, { flag: 'wx' });
          console.log(
            'CARD_CHECK',
            JSON.stringify({ command: command.replace(/^(确认清理|取消清理|违禁词 确认清空) .+$/, '$1'), file, buttons: card.buttons.map(b => b.title) })
          );
        }
      }
      if (key) assert.equal(takeButton(g, 'operator', key), undefined);
      return keys;
    }
    for (const cmd of '帮助|帮助 文字|我的openid|统计|群信息|撤回|开关|开关 开|进群验证|关闭验证|开启验证|违禁词|违禁词 添加 示例|违禁词 列表 1|违禁词 删除 示例|刷屏设置|刷屏设置 12 7 90|重新验证 9011|验证状态|绕过验证 9011|面板|发言榜 7|潜水榜 7|自动审批|自动审批 开启|查昵称 4001|管理员|黑名单|平台黑名单|禁言状态|刷新成员|成员|成员 2|发言榜 7 2|潜水榜 7 2|入群申请 2|入群申请 3|入群申请|同意 1|通过 2|拒绝 3|全员禁言|解除全员禁言|授权 9021|撤权 9021|拉黑 9022|解除拉黑 9022|平台拉黑 9023|平台解除拉黑 9023|禁言 9024 10m|解禁 9024|踢人 9025'.split(
      '|'
    ))
      await check(cmd);
    await check('违禁词 添加 示例');
    await check('违禁词 ' + (await check('违禁词 清空')).split('违禁词 ')[1]);
    noKeyboard = true;
    await check('清理从未发言的人');
    const manual = await check('违禁词 清空');
    assert.match(manual, /确认清空 [a-f0-9]{8}/);
    noKeyboard = false;
    await check('违禁词 取消清空 ' + manual.split(' ').at(-1));
    for (const cmd of ['查看从未发言的人', '查看30天未发言的人']) {
      const keys = await check(cmd);
      assert.ok(keys.includes('/群管清理' + cmd.slice(2)));
      assert.ok(keys.every(k => !k.startsWith('acg:')));
    }
    for (const [cmd, index] of [['清理30天未发言的人', 1], ['清理从未发言的人', 0]]) {
      const keys = await check(cmd);
      const ticket = takeButton(g, 'operator', keys[index]);
      assert.ok(ticket, cmd);
      await check(ticket.command, keys[index]);
    }
    assert.deepEqual(failures, []);
  } finally {
    transport.send = original;
    platform.fetchList = fetch;
    groupPlatform.info = info;
  }
}
