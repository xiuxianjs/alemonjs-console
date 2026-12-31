import { support } from './support.js';
import { pool, sets } from './quiz.js';
import { account, hash, validId, type Account } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
export type Group = Account & { groupId: string };
export const defaults = {
  channelId: '',
  muteDuring: false,
  choiceCount: 9,
  choiceTargets: 4,
  choiceSets: ['upper', 'digit'],
  delaySeconds: 0,
  choicePrompt: '',
  successText: '',
  timeoutText: '',
  failKickText: '',
  remindText: '',
  ownerApproval: false,
  requestButtons: true,
  cards: true,
  autoApprove: false,
  allow: [] as string[],
  chat: false,
  admins: [] as string[],
  blacklist: [] as string[],
  notify: false,
  welcome: '',
  leave: '',
  verify: false,
  timeout: 300,
  attempts: 3,
  reminder: 60,
  penalty: 'review',
  guard: false,
  words: [] as string[],
  wordMute: 600,
  floodCount: 8,
  floodSeconds: 10,
  floodMute: 600,
  exempt: [] as string[]
};
export type Rules = typeof defaults;
export type Change = Group & { revision: number; confirm: boolean; patch: Partial<Rules> };
export const directory = (g: Group) => hash(g.platform, g.botId, g.groupId);
export function group(input: Group) {
  const a = account(input);
  if (!validId(input.groupId)) throw Error('群 ID 无效');
  return { ...a, groupId: input.groupId };
}
const cache = new Map<string, { revision: number; rules: Rules }>();
export async function loadRules() {
  cache.clear();
  const { rules } = await sql();
  for (const row of await rules.findAll())
    cache.set(String(row.get('id')), { revision: Number(row.get('revision')), rules: validate(JSON.parse(String(row.get('body')))) });
}
export function settings(g: Group) {
  return cache.get(directory(group(g))) ?? { revision: 0, rules: defaults };
}
export function cacheImported(g: Group, rules: Rules) {
  cache.set(directory(g), { revision: 1, rules });
}
export function validate(patch: Partial<Rules>, base = defaults) {
  if (
    !patch ||
    typeof patch !== 'object' ||
    Array.isArray(patch) ||
    Object.keys(patch).some((k) => !Object.prototype.hasOwnProperty.call(defaults, k))
  )
    throw Error('无效的群配置字段');
  const x = { ...base, ...patch };
  if (x.channelId !== '' && !validId(x.channelId)) throw Error('频道 ID 无效');
  for (const k of ['muteDuring', 'ownerApproval', 'requestButtons', 'cards', 'autoApprove', 'chat', 'notify', 'verify', 'guard'] as const)
    if (typeof x[k] !== 'boolean') throw Error('开关无效');
  for (const s of [x.welcome, x.leave, x.choicePrompt, x.successText, x.timeoutText, x.failKickText, x.remindText])
    if (typeof s !== 'string' || s.length > 500 || s.includes('\0')) throw Error('模板最多 500 字符');
  for (const [n, min, max] of [
    [x.timeout, 30, 86400],
    [x.attempts, 1, 20],
    [x.choiceCount, 4, 12],
    [x.choiceTargets, 1, 4],
    [x.delaySeconds, 0, 300],
    [x.reminder, 0, 86399],
    [x.floodSeconds, 1, 120],
    [x.floodCount, 0, 100],
    [x.wordMute, 0, 2592000],
    [x.floodMute, 0, 2592000]
  ]) {
    if (!Number.isInteger(n) || n < min || n > max) throw Error('数值超出范围');
  }
  if (
    !Array.isArray(x.choiceSets) ||
    !x.choiceSets.length ||
    x.choiceSets.some((k) => typeof k !== 'string' || !Object.prototype.hasOwnProperty.call(sets, k))
  )
    throw Error('请选择有效的验证字符集');
  x.choiceSets = [...new Set(x.choiceSets)];
  if (pool(x).length < x.choiceCount) throw Error('字符数量不足，请减少按钮数量或增加字符集');
  if (x.reminder >= x.timeout) throw Error('提醒需小于验证时限，0 表示关闭');
  if (!['review', 'kick'].includes(x.penalty)) throw Error('无效的验证处理方式');
  for (const items of [x.words, x.exempt, x.admins, x.blacklist, x.allow])
    if (!Array.isArray(items) || items.length > 200 || !items.every(validId)) throw Error('名单最多 200 项，请去除空项');
  if (x.blacklist.some((u) => x.admins.includes(u) || x.exempt.includes(u))) throw Error('管理员和豁免成员不能同时在黑名单中');
  return {
    ...x,
    allow: [...new Set(x.allow)],
    admins: [...new Set(x.admins)],
    blacklist: [...new Set(x.blacklist)],
    words: [...new Set(x.words)],
    exempt: [...new Set(x.exempt)]
  };
}
export async function update(input: Change, caller: string) {
  const g = group(input),
    id = directory(g);
  if (input.confirm !== true) throw Error('请确认修改');
  const p = support(g.platform);
  const proposed = validate(input.patch, settings(g).rules);
  if (!p.joinEvents && (proposed.verify || proposed.welcome || proposed.leave)) throw Error('此平台没有成员进退事件');
  if (!p.events) throw Error('不支持群管');
  if (!p.managed && (proposed.penalty === 'kick' || proposed.muteDuring || (proposed.blacklist.length && !p.approval)))
    throw Error('当前平台不支持该自动处置');
  if (!p.approval && (proposed.notify || proposed.autoApprove)) throw Error('当前平台无入群审批');
  if (proposed.channelId && !p.guild) throw Error('该平台无通知频道');
  if (p.guild) {
    if ((proposed.verify || proposed.welcome || proposed.leave) && !proposed.channelId) throw Error('请先选择通知频道');
    if (proposed.channelId && proposed.channelId !== settings(g).rules.channelId) {
      const { listGroupChannels } = await import('./community.js');
      if (!(await listGroupChannels(g)).items.some((x) => x.id === proposed.channelId && x.text)) throw Error('请选择本服务器的文字频道');
    }
  }
  const { rules, db, challenges } = await sql();
  return write(async () => {
    const old = settings(g);
    if (old.revision !== input.revision) throw Error('配置已更新，请刷新');
    const next = { revision: old.revision + 1, rules: proposed };
    if (next.rules.blacklist.includes(g.botId) || next.rules.admins.includes(g.botId)) throw Error('不能设置机器人自身');
    await db.transaction(async (transaction) => {
      const values = { ...g, id, revision: next.revision, body: JSON.stringify(next.rules) };
      if (!old.revision) await rules.create(values, { transaction });
      else if (!(await rules.update(values, { where: { id, revision: old.revision }, transaction }))[0]) throw Error('配置已更新，请刷新');
      if (!next.rules.verify)
        await challenges.update(
          { state: 'cancelled', actor: caller, updatedAt: Date.now() },
          { where: { directory: id, state: ['scheduled', 'sending', 'pending', 'review'] }, transaction }
        );
    });
    cache.set(id, next);
    return structuredClone(next);
  });
}
