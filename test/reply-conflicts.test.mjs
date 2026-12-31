import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseGroup, groupReplies, replyConflicts } from '../lib/reply-conflicts.js';

const event = { event: 'message.create', enabled: true, forward: true, blocks: [{}, {}] };
const rule = { enabled: true };
test('message conflicts respect scope, disabled rules, silent interception and multi-bubble groups', () => {
  const privateRule = { ...rule, permission: { enabled: true, scope: 'private' } };
  const rules = [rule, privateRule, { enabled: false }, { enabled: true, permission: { enabled: false, scope: 'channel' } }];
  assert.equal(replyConflicts([event], rules).length, 1);
  assert.match(replyConflicts([event], rules)[0], /1 条.*两份回复/);
  assert.match(replyConflicts([{ ...event, event: 'private.message.create' }], rules)[0], /2 条/);
  assert.deepEqual(replyConflicts([event], [privateRule]), []);
  assert.deepEqual(replyConflicts([{ ...event, blocks: [] }], rules), []);
  assert.deepEqual(replyConflicts([{ ...event, enabled: false }], rules), []);
  assert.match(replyConflicts([{ ...event, forward: false, blocks: [] }], rules)[0], /无法执行/);
});
test('member responses distinguish welcome, verification and departure without disclosing group contents', () => {
  const counts = groupReplies([{ welcome: 'private', leave: 'secret', verify: true }]);
  const joined = { ...event, event: 'member.add' };
  assert.deepEqual(replyConflicts([joined], []), []);
  const warnings = replyConflicts([joined], [], counts);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /重复欢迎/);
  assert.doesNotMatch(JSON.stringify(warnings), /private|secret/);
  assert.match(replyConflicts([{ ...joined, forward: false, blocks: [] }], [], counts)[1], /无法启动入群验证/);
  assert.match(replyConflicts([{ ...event, forward: false }], [], counts)[0], /验证答案/);
  assert.match(replyConflicts([{ ...event, event: 'member.remove' }], [], counts)[0], /重复通知/);
});

test('fully denied allowlists only suppress unreachable scopes', () => {
  const both = [event, { ...event, event: 'private.message.create' }];
  const permission = { enabled: true, scope: 'all', users: ['a', 'b'], deniedUsers: ['a', 'b'] };
  assert.deepEqual(replyConflicts(both, [{ ...rule, permission }]), []);
  const limited = { ...permission, deniedUsers: ['b'], channels: ['x'], deniedChannels: ['x'] };
  const warnings = replyConflicts(both, [{ ...rule, permission: limited }]);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /私聊/);
});

test('group chat, guard and interaction warnings distinguish silent blocks from replies', () => {
  const groups = groupReplies([{ verify: true, welcome: 'hi', chat: true, guard: true, words: ['example'], interaction: true }]);
  const warnings = replyConflicts([{ ...event, forward: false, blocks: [] }], [], groups).join('');
  for (const feature of ['群管理指令', '群聊互动', '自动群管', '验证答案']) assert.ok(warnings.includes(feature));
  assert.match(replyConflicts([event], [], groups).join(''), /群规提醒/);
  assert.match(replyConflicts([{ ...event, event: 'member.add' }], [], groups)[0], /免验证成员/);
  assert.deepEqual(replyConflicts([event], [], groupReplies([{ guard: true, words: [], floodCount: 0 }])), []);
});

test('command aliases use the live status and group command matchers', () => {
  const groups = groupReplies([{ chat: true }]);
  const cmd = { ...rule, trigger: '/other', aliases: ['/柠檬管理成员', '/柠檬状态 今日'] };
  assert.equal(replyConflicts([], [cmd], groups, true).length, 2);
  assert.equal(replyConflicts([], [{ ...cmd, permission: { enabled: true, scope: 'private' } }], groups, true).length, 1);
  assert.deepEqual(replyConflicts([], [{ ...rule, trigger: '/柠檬管理未知', aliases: ['/柠檬状态未知'] }], groups, true), []);
  assert.deepEqual(replyConflicts([{ ...event, event: 'member.add' }], [cmd], groups), []);
});
test('diagnosis filters group permissions before reporting aliases and member overlaps', () => {
  const target = { platform: 'p', botId: 'b', groupId: 'g', channelId: 'c', userId: 'u', master: false, mention: false };
  const cmds = [
    {},
    { scope: 'private' },
    { bots: ['x'] },
    { platforms: ['x'] },
    { channels: ['g'] },
    { deniedChannels: ['c'] },
    { users: ['x'] },
    { deniedUsers: ['u'] },
    { master: true },
    { mention: true }
  ].map((p, i) => ({ ...rule, trigger: 'cmd' + i, aliases: ['alias' + i], permission: { enabled: true, scope: 'all', ...p } }));
  const result = diagnoseGroup(target, [event, { ...event, event: 'member.add' }], cmds, { welcome: 'hello' });
  assert.equal(result.checked, 1);
  assert.deepEqual(
    result.hits.map(h => h.trigger),
    ['cmd0', 'alias0']
  );
  assert.match(result.warnings.join(''), /欢迎/);
});
test('custom middleware precedes status routes and follows forwarded event replies', () => {
  const group = { platform: 'onebot', botId: 'b', groupId: 'g', master: true };
  const status = { enabled: true, trigger: '/柠檬状态' };
  const result = diagnoseGroup(group, [event], [status], {});
  assert.equal(result.warnings.length, 1);
  assert.match(result.hits[0].reasons.join(''), /自定义指令先于主人状态查询/);
  assert.equal(diagnoseGroup({ ...group, master: false }, [event], [status], {}).warnings.length, 1);
  assert.equal(diagnoseGroup(group, [event], [{ ...status, aliases: ['/其他'] }], {}).warnings.length, 1);
});
