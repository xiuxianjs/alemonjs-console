import { platformCallbacks } from '../card-delivery.js';
import { groupCommand, helpCommand } from '../../command-patterns.js';
import {runReports,pruneReports} from './reports.js';
import { countInteraction, inScope, pruneInteraction } from './interaction.js';
import { handleInteraction, type InteractionRoute } from './interaction-chat.js';
import { guildMemberSubjects, guildEventDetails } from 'alemonjs';
import { support } from '../groups/support.js';
import { clearReplies } from './details.js';
import { available } from '../contacts/worker.js';
import { hold, release, releaseFinished } from './quiz-mute.js';
import { config } from '../../app/config.js';
import { takeButton, clearButtons, expireButtons } from './cards.js';
import { clearCleanup, expirePlans } from './cleanup.js';
import { handleChat, resetChat } from './commands.js';
import { expireMutes, markMute } from './mutes.js';
import { trackSpeaker } from './stats.js';
import { draw, message } from './quiz.js';
import { randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import { sql, write } from '../../infrastructure/sql.js';
import { hash, validId } from '../../infrastructure/storage.js';
import { directory, group, settings, type Group } from './rules.js';
import { incoming, base, rememberGroup, clearObserved } from './records.js';
import { apply, exempt, ordinaryMember, guard, sweepWindows, clearWindows } from './guard.js';
import { context, groupPlatform, type Event } from './platform.js';

const lanes = new Map<string, Promise<unknown>>();
let stopped = true,
  timer: NodeJS.Timeout | undefined,
  working: Promise<void> | undefined;
function serial<T>(g: Group, user: string, run: () => Promise<T>) {
  const k = hash(directory(g), user);
  const task = (lanes.get(k) ?? Promise.resolve())
    .catch(() => {})
    .then(run)
    .finally(() => {
      if (lanes.get(k) === task) lanes.delete(k);
    });
  lanes.set(k, task);
  return task;
}
const render = (template: string, user: string, id: string) => template.replace(/\{(user|id)\}/g, (_, k) => (k === 'user' ? user : id));
type Challenge = Group & {
  userId: string;
  name: string;
  answer: string;
  id: string;
  expiresAt: number;
  remaining: number;
  penalty: string;
  detail: string;
};
const basicPrompt = (c: Challenge) =>
  c.name +
  '（' +
  c.userId +
  '），请在 ' +
  Math.max(1, Math.ceil((Number(c.expiresAt) - Date.now()) / 1000)) +
  ' 秒内回复「入群验证 ' +
  c.answer +
  '」，剩余 ' +
  c.remaining +
  ' 次。';
function prompt(c: Challenge, reminder = false) {
  const r = settings(c).rules;
  const template = reminder ? r.remindText : r.choicePrompt;
  if (!template) return basicPrompt(c);
  const text = message(template, c, r.timeout);
  return text.includes('入群验证 ' + c.answer) ? text : text + '\n请回复「入群验证 ' + c.answer + '」';
}
const current = (g: Group, userId: string) => ({ directory: directory(g), userId, state: ['scheduled', 'sending', 'pending', 'review'] });
async function change(id: string, state: string | string[], values: Record<string, unknown>, authorize: () => void = () => {}) {
  const { challenges } = await sql();
  const [n] = await write(() => {
    authorize();
    return challenges.update({ ...values, updatedAt: Date.now() }, { where: { id, state } });
  });
  return n > 0;
}
async function start(g: Group, userId: string, name: string, event: Event, manual = '', authorize: () => void = () => {}) {
  const { rules } = settings(g);
  const { challenges } = await sql();
  const eventId = guildEventDetails(event).eventId;
  const id = eventId ? hash(directory(g), userId, eventId) : randomUUID();
  if (
    !eventId &&
    (await challenges.findOne({
      where: { directory: directory(g), userId, createdAt: { [Op.gte]: Date.now() - 60000 }, state: { [Op.ne]: 'left' } }
    }))
  )
    return;
  if (await challenges.findByPk(id)) return;
  if (!manual && (await challenges.findOne({ where: current(g, userId) }))) return;
  const now = Date.now(),
    answer = draw(rules),
    delay = manual ? 0 : rules.delaySeconds * 1000;
  const c = {
    ...base(g, id, userId, name, '等待验证', now),
    answer,
    progress: 0,
    attempts: rules.attempts,
    remaining: rules.attempts,
    expiresAt: now + delay + rules.timeout * 1000,
    remindAt: delay ? now + delay : rules.reminder ? now + (rules.timeout - rules.reminder) * 1000 : 0,
    state: delay ? 'scheduled' : 'sending',
    penalty: rules.penalty
  };
  await write(async () => {
    if (!manual) {
      await challenges.create(c);
      return;
    }
    const { db } = await sql();
    await db.transaction(async (transaction) => {
      await challenges.update(
        { state: 'cancelled', actor: manual, answer: '', updatedAt: Date.now(), detail: '已重新出题' },
        { where: current(g, userId), transaction }
      );
      await challenges.create({ ...c, actor: manual }, { transaction });
      authorize();
    });
  });
  if (delay) return { id, state: 'scheduled' };
  return deliver(c, event, authorize);
}
async function deliver(c: Challenge, event: Event, authorize: () => void = () => {}) {
  const g = group(c),
    id = c.id;
  let sent = false,
    buttons = false;
  try {
    buttons = await groupPlatform.buttons(g, event);
    authorize();
    if (settings(g).rules.verify && !stopped) sent = await groupPlatform.say(g, prompt(c), event, buttons ? c : undefined);
  } catch {}
  const activated = await change(id, 'sending', {
    state: sent ? 'pending' : 'review',
    detail: sent ? '等待验证' : '题目未确认送达，需人工复核'
  });
  if (activated && sent && buttons) await hold(c).catch(() => console.warn('[alemonjs-console] 跳过验证临时禁言'));
  return { id, state: sent ? 'pending' : 'review' };
}
export async function restartVerification(input: Group & { userId: string; confirm: boolean }, actor: string, authorize: () => void = () => {}) {
  const g = group(input),
    u = input.userId;
  if (!validId(u) || input.confirm !== true) throw Error('请确认验证对象');
  return serial(g, u, async () => {
    if (stopped || !available(g) || !settings(g).rules.verify || exempt(g, u) || settings(g).rules.blacklist.includes(u))
      throw Error('验证未开启或成员受保护');
    const m = await groupPlatform.info(g, u);
    if (
      m.protected ||
      (support(g.platform).managed && !ordinaryMember(m.role)) ||
      exempt(g, u) ||
      !settings(g).rules.verify
    )
      throw Error('仅允许普通成员重新验证');
    const result = await start(g, u, m.name || u, { ...context(g), MessageId: randomUUID(), UserId: u }, actor, authorize);
    if (!result) throw Error('未能开始验证');
    return result;
  });
}
export async function bypassVerification(input: Group & { userId: string; confirm: boolean }, actor: string, authorize: () => void = () => {}) {
  const g = group(input);
  if (!validId(input.userId) || input.confirm !== true) throw Error('请确认放行对象');
  const row = await (await sql()).challenges.findOne({ where: { ...current(g, input.userId), state: ['scheduled', 'pending', 'review'] } });
  if (!row) throw Error('没有待验证记录');
  return review({ ...g, id: String(row.get('id')), accept: true, confirm: true }, actor, authorize);
}
async function fail(c: Challenge, detail: string) {
  const g = group(c);
  const shouldKick =
    !stopped &&
    c.penalty === 'kick' &&
    settings(g).rules.verify &&
    settings(g).rules.penalty === 'kick' &&
    Date.now() - Number(c.expiresAt) < 30000;
  if (!(await change(c.id, 'pending', { state: shouldKick ? 'processing' : 'review', detail, remaining: c.remaining }))) return;
  await release(c.id);
  if (!shouldKick) return;
  const result = await apply(
    g,
    c.userId,
    c.name,
    detail,
    'kick',
    0,
    'verify:' + c.id,
    undefined,
    () => !stopped && settings(g).rules.verify && settings(g).rules.penalty === 'kick'
  );
  const notice = detail === '验证超时' ? settings(g).rules.timeoutText : settings(g).rules.failKickText;
  await change(c.id, 'processing', {
    state: result === 'confirmed' ? 'removed' : 'review',
    detail: detail + (result === 'confirmed' ? '，已移出' : '，未确认移出，需复核')
  });
  if (result === 'confirmed' && notice) await groupPlatform.say(g, message(notice, c, settings(g).rules.timeout));
}
async function answer(g: Group, userId: string, event: Event) {
  const match = String(event.MessageText ?? '')
    .trim()
    .match(/^\/?入群验证\s+([a-zA-Z0-9\u4e00-\u9fff]{1,4})$/);
  const choice =
    event.name === 'interaction.create' && g.platform === 'qq-bot'
      ? String(event.MessageText || '')
          .replace(/^notAutoConfirmation:/, '')
          .match(/^acv:([a-f0-9-]{16}):([A-Za-z0-9\u4e00-\u9fff])$/)
      : null;
  if (!match && !choice) return false;
  const { challenges } = await sql();
  const row = await challenges.findOne({ where: { ...current(g, userId), state: 'pending' } });
  if (!row) return false;
  const c = row.get() as Challenge;
  if (match && match[1].length !== c.answer.length) return false;
  if (choice && choice[1] !== c.id.slice(0, 16)) return false;
  if (Date.now() >= c.expiresAt) {
    await fail(c, '验证超时');
    return true;
  }
  const mid = String(event.InteractionId || event.MessageId || '');
  const seen = JSON.parse(String(row.get('seen') || '[]')) as string[];
  if (mid && seen.includes(mid)) return true;
  if (mid) seen.push(mid);
  const progress = Number(row.get('progress') ?? 0);
  const correct = choice
    ? c.answer[progress] === choice[2]
    : c.answer === match![1] || (!settings(g).rules.choiceSets.includes('lower') && c.answer === match![1].toUpperCase());
  if (choice && correct && progress + 1 < c.answer.length) {
    await change(c.id, 'pending', { progress: progress + 1, seen: JSON.stringify(seen) });
    return true;
  }
  if (correct) {
    if (await change(c.id, 'pending', { state: 'passed', answer: '', detail: '验证通过', actor: userId })) {
      await release(c.id);
      await groupPlatform.say(
        g,
        message(settings(g).rules.successText || settings(g).rules.welcome || '{user}，验证通过。', c, settings(g).rules.timeout),
        event,
        undefined,
        userId
      );
    }
  } else if (--c.remaining <= 0) await fail(c, '验证次数用尽');
  else if (await change(c.id, 'pending', { remaining: c.remaining, progress: 0, seen: JSON.stringify(seen) }))
    await groupPlatform.say(g, '验证字符不正确。' + prompt(c), event);
  return true;
}
export async function review(input: Group & { id: string; accept: boolean; confirm: boolean }, caller: string, authorize: () => void = () => {}) {
  const g = group(input);
  if (!validId(input.id) || typeof input.accept !== 'boolean' || input.confirm !== true) throw Error('请确认验证记录');
  const { challenges } = await sql();
  const row = await challenges.findOne({ where: { directory: directory(g), id: input.id } });
  if (!row) throw Error('验证不存在');
  return serial(g, String(row.get('userId')), async () => {
    const state = input.accept ? 'passed' : 'cancelled';
    if (
      !(await change(input.id, ['scheduled', 'pending', 'review'], {
        state,
        answer: '',
        actor: caller,
        detail: input.accept ? '人工放行' : '人工取消，不移出成员'
      }, authorize))
    )
      throw Error('验证已结束');
    await release(input.id);
    return { id: input.id, state };
  });
}
function groupContext(e: Event) {
  if (stopped || !e.Platform || !e.BotId) return;
  const { request, guildId: groupId, userId, time, isBroadcast, isBot } = guildEventDetails(e);
  if (!request && !['member.add', 'member.remove', 'member.update', 'message.create', 'interaction.create'].includes(e.name)) return;
  if (!validId(groupId)) return;
  const g = group({ platform: String(e.Platform), botId: String(e.BotId), groupId });
  const profile = support(g.platform);
  if (!profile.events || (profile.guild && !e.GuildId) || (e.IsPrivate && !request) || (request && !profile.approval)) return;
  if (isBroadcast) return;
  if (profile.guild && isBot) return;
  if (g.platform === 'qq-bot' && (e.Target?.scope === 'channel' || String(e.SpaceId || '').startsWith('GUILD:'))) return;
  return { g, profile, request, userId, time, isBot };
}

export async function dispatchGroupCommand(e: Event, parsed: ReturnType<typeof groupCommand>) {
  if (!parsed || e.name !== 'message.create') return false;
  const context = groupContext(e);
  if (!context || context.request) return false;
  const { g, userId, isBot } = context;
  if (!validId(userId) || userId === g.botId || isBot || e.IsBot) return false;
  return serial(g, userId, async () => {
    if (stopped || (!settings(g).rules.chat && parsed.cmd !== '帮助' && parsed.cmd !== '总帮助')) return false;
    return handleChat(g, userId, e, undefined, parsed);
  });
}

// Only messages that passed verification and moderation may reach the interaction DSL.
const interactionReady = new WeakMap<Event, { revision: number; actor: string }>();
const failedReceipts = new Map<string, number>();

export async function dispatchInteraction(e: Event, route: InteractionRoute) {
  const ready = interactionReady.get(e);
  interactionReady.delete(e);
  const context = groupContext(e);
  if (!ready || !context || e.name !== 'message.create') return false;
  const { g, userId } = context;
  if (ready.actor !== hash(directory(g), userId, String(e.ChannelId || ''))) return false;
  return serial(g, userId, async () => {
    if (stopped || settings(g).revision !== ready.revision) return false;
    return handleInteraction(g, userId, e, route);
  });
}

export const groupButtonPattern = /^(?:notAutoConfirmation:)?ac[vg]:/;
export async function dispatchGroupButton(e: Event) {
  const raw = String(e.MessageText || '');
  if (e.name !== 'interaction.create' || !groupButtonPattern.test(raw)) return false;
  const context = groupContext(e);
  if (!context || context.request) return false;
  const { g, userId, time, isBot } = context;
  if (!platformCallbacks(g.platform) || !validId(userId) || userId === g.botId || isBot || e.IsBot) return false;
  if (time > 0 && Date.now() - (time < 1e12 ? time * 1000 : time) > 120000) return false;
  await rememberGroup(g, e);
  return serial(g, userId, async () => {
    const { rules, revision } = settings(g);
    if (stopped || !revision) return false;
    const key = raw.replace(/^notAutoConfirmation:/, '');
    if (key.startsWith('acv:')) return rules.verify && answer(g, userId, e);
    if (!rules.chat || !rules.cards) return false;
    const button = takeButton(g, userId, raw);
    return !!button && handleChat(g, userId, { ...e, MessageText: '/柠檬管理' + button.command }, raw);
  });
}

export async function processEvent(e: Event) {
  if (e.name === 'interaction.create') return;
  interactionReady.delete(e);
  if (stopped || !e.Platform || !e.BotId) return;

  const subjects = guildMemberSubjects(e);
  if (subjects[0] !== e) {
    for (const member of subjects) await processEvent(member as Event);
    return;
  }
  const context = groupContext(e);
  if (!context) return;
  const { g, profile, request, userId, time, isBot } = context;
  if (request) {
    if (profile.douyin) {
      try {
        g.groupId = await groupPlatform.resolveRequestGroup(g);
      } catch {
        // Preserve an unresolved request for manual processing without applying another group's rules.
        await serial(g, 'requests', () => incoming(g, e, true));
        return;
      }
    }
    await serial(g, 'requests', () => incoming(g, e));
    return;
  }
  await rememberGroup(g, e);

  if (!validId(userId) || userId === g.botId || isBot || e.IsBot) return;
  const name = String(e.UserName || userId).slice(0, 256);

  if (time > 0 && Date.now() - (time < 1e12 ? time * 1000 : time) > 120000) return;
  if (['member.add', 'member.update', 'message.create'].includes(e.name))
    await trackSpeaker(g, userId, name, e.name === 'message.create', String(e.MessageId || '')).catch(() =>
      console.warn('[alemonjs-console] 发言记录写入失败')
    );
  if (e.name === 'member.update' || !settings(g).revision) return;
  await serial(g, userId, async () => {
    if (stopped) return;
    const { rules, revision } = settings(g);
    let eligible = false;
    if (e.name === 'message.create' && inScope(g, e.ChannelId)) {
      const now = Date.now();
      const stamp = time > 0 ? (time < 1e12 ? time * 1000 : time) : Number(e.Timestamp);
      const mid = String(e.MessageId || '');
      const channel = String(e.ChannelId || g.groupId);
      const receipt = mid && hash(directory(g), channel, mid);
      const retry = receipt && (failedReceipts.get(receipt) ?? 0) > now;
      try {
        const fresh = await countInteraction(g, userId, name, mid, channel,
          Number.isFinite(stamp) && stamp <= now && stamp > now - 120000 ? stamp : now);
        eligible = fresh && !retry;
      } catch {
        console.warn('[alemonjs-console] 群聊互动统计写入失败');
        // A failed transaction leaves no SQL receipt. Suppress immediate redelivery locally.
        eligible = !retry;
        if (receipt && !retry) {
          if (failedReceipts.size >= 2000) failedReceipts.delete(failedReceipts.keys().next().value!);
          failedReceipts.set(receipt, now + 120000);
        }
      }
    }
    if (e.name === 'member.remove') {
      markMute(g, userId);
      const { challenges } = await sql();
      await write(() =>
        challenges.update({ state: 'left', answer: '', updatedAt: Date.now(), detail: '成员已离群' }, { where: current(g, userId) })
      );
      if (rules.leave) await groupPlatform.say(g, render(rules.leave, name, userId), e);
    } else if (e.name === 'member.add') {
      if (profile.managed && rules.blacklist.includes(userId)) {
        await apply(g, userId, name, '黑名单成员入群', 'kick', 0, 'blocked:' + (e.MessageId || randomUUID()), e, () =>
          settings(g).rules.blacklist.includes(userId)
        );
        return;
      }
      if (rules.verify && !exempt(g, userId, e)) await start(g, userId, name, e);
      else if (rules.welcome) await groupPlatform.say(g, render(rules.welcome, name, userId), e, undefined, userId);
    } else if (e.name === 'message.create' && (helpCommand.test(e.MessageText) || (rules.chat && groupCommand(String(e.MessageText || ''))))) return;
    else if (rules.verify && (await answer(g, userId, e))) return;
    else if (e.name === 'message.create') {
      if(await guard(g, userId, name, e))return;
      if (eligible && !rules.blacklist.includes(userId)) {
        interactionReady.set(e, { revision, actor: hash(directory(g), userId, String(e.ChannelId || '')) });
      }
    }
  });
}
async function sweep() {
  const now = Date.now(),
    { challenges, requests } = await sql();
  sweepWindows(now);
  expirePlans(now);
  expireButtons(now);
  expireMutes(now);
  await write(() => requests.update({ state: 'expired', updatedAt: now }, { where: { state: 'pending', expiresAt: { [Op.lte]: now } } }));
  await releaseFinished();
  const queued = await challenges.findAll({
    where: { state: 'scheduled', remindAt: { [Op.lte]: now } },
    limit: 100,
    order: [['remindAt', 'ASC']]
  });
  for (const row of queued) {
    const c = row.get() as Challenge;
    await serial(c, c.userId, async () => {
      if (stopped) return;
      const r = settings(c).rules;
      if (!r.verify || exempt(c, c.userId) || r.blacklist.includes(c.userId)) {
        await change(c.id, 'scheduled', { state: 'cancelled', answer: '' });
        return;
      }
      if (c.expiresAt <= Date.now()) {
        await change(c.id, 'scheduled', { state: 'review', detail: '发题窗口已过，请复核' });
        return;
      }
      if (!available(c)) return;
      c.expiresAt = Date.now() + r.timeout * 1000;
      if (
        await change(c.id, 'scheduled', {
          state: 'sending',
          expiresAt: c.expiresAt,
          remindAt: r.reminder ? c.expiresAt - r.reminder * 1000 : 0
        })
      )
        await deliver(c, { ...context(c), UserId: c.userId });
    });
  }
  const due = await challenges.findAll({
    where: { state: 'pending', [Op.or]: [{ expiresAt: { [Op.lte]: now } }, { remindAt: { [Op.gt]: 0, [Op.lte]: now } }] },
    limit: 100,
    order: [['expiresAt', 'ASC']]
  });
  for (const row of due) {
    if (stopped) break;
    const c = row.get() as Challenge;
    await serial(c, c.userId, async () => {
      if (c.expiresAt <= Date.now()) await fail(c, '验证超时');
      else if (await change(c.id, 'pending', { remindAt: 0 })) {
        try {
          await groupPlatform.say(c, prompt(c, true));
        } catch {}
      }
    });
  }
}
let maintenance: Promise<void> | undefined;
let nextMaintenance = 0;
let reporting:Promise<void>|undefined;
let reportMinute=-1,prunedAt=0;
export function tick() {
  const now=Date.now(),minute=Math.floor(now/60000);
  if (!stopped && !maintenance && now >= nextMaintenance) {
    nextMaintenance = now + 3600000;
    maintenance = pruneInteraction(now, () => stopped)
      .catch(() => {
        nextMaintenance = Date.now() + 60000;
        console.warn('[alemonjs-console] 群聊互动归档或清理失败，稍后重试');
      })
      .finally(() => { maintenance = undefined; });
  }
  if(!stopped&&!reporting&&minute!==reportMinute){
    reportMinute=minute;
    reporting=runReports(now,()=>stopped).then(async()=>{
      if(now-prunedAt>=3600000){await pruneReports(now);prunedAt=now}
    }).catch(()=>console.warn('[alemonjs-console] 群报表调度失败')).finally(()=>reporting=undefined);
  }
  if (!stopped && !working) working = sweep().finally(() => (working = undefined));
  return working;
}
export async function startEngine() {
  const { requests, challenges, logs, coverage, events,groupReportRuns } = await sql();
  await groupReportRuns.update({state:'unconfirmed'},{where:{state:'pending'}});
  if (!config().activity) await coverage.destroy({ where: {} });
  // A plugin moderation request may already have reached the platform before shutdown.
  await events.update({ state: 'unconfirmed' }, { where: { state: 'pending' } });
  await requests.update({ state: 'unconfirmed' }, { where: { state: 'processing' } });
  await logs.update({ state: 'unconfirmed' }, { where: { state: 'processing' } });
  await challenges.update(
    { state: 'review', detail: '重启前未完成，需人工复核' },
    { where: { [Op.or]: [{ state: ['sending', 'processing'] }, { state: 'pending', expiresAt: { [Op.lte]: Date.now() } }] } }
  );
  stopped = false;
  nextMaintenance = 0;
  reportMinute=-1;
  await tick();
  timer = setInterval(() => void tick()?.catch(() => console.warn('[alemonjs-console] 群管任务扫描失败')), 5000).unref();
}
export async function stopEngine() {
  stopped = true;
  clearInterval(timer);
  await Promise.allSettled([maintenance,reporting,working, ...lanes.values()]);
  clearWindows();
  clearCleanup();
  clearButtons();
  clearReplies();
  expireMutes(Infinity);
  failedReceipts.clear();
  resetChat();
  clearObserved();
}
