import { callback } from './management-cards.js';
import { renderRequest } from './request-template.js';
import { guildEventDetails, guildRequestDetails } from 'alemonjs';
import { support } from '../groups/support.js';
import { ResultCode, useRequest } from 'alemonjs';
import { context } from './platform.js';
import { collecting } from '../../app/config.js';
import { Op, fn, col } from 'sequelize';
import { sql, write } from '../../infrastructure/sql.js';
import { hash, validId } from '../../infrastructure/storage.js';
import { available } from '../contacts/worker.js';
import { group, directory, settings, type Group } from './rules.js';
import { groupPlatform, type Event } from './platform.js';
export type Collection = 'requests' | 'challenges' | 'logs';
export type Filter = Group & { state?: string; limit?: number; offset?: number };
export type Decision = Group & { id: string; approve: boolean; reason?: string; confirm: boolean };
export function base(g: Group, id: string, userId: string, name: string, detail: string, now = Date.now()) {
  return {
    ...group(g),
    id,
    directory: directory(g),
    userId,
    name: name.slice(0, 256),
    detail: detail.slice(0, 1000),
    state: 'pending',
    createdAt: now,
    updatedAt: now,
    expiresAt: 0,
    actor: ''
  };
}
// The contact inbox is scoped to one bot; never expose the approval flag.
export async function joinInbox(owner: Pick<Group, 'platform' | 'botId'>, offset: number) {
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error('分页无效');
  const { requests } = await sql();
  const rows = await requests.findAll({
    attributes: ['id', 'groupId', 'userId', 'name', 'detail', 'state', 'createdAt'],
    where: { platform: owner.platform, botId: owner.botId },
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    offset,
    limit: 50
  });
  return rows.map(row => {
    const r = row.get();
    return {
      id: String(r.id), groupId: String(r.groupId), userId: String(r.userId),
      name: String(r.name || r.userId), note: String(r.detail || ''), state: String(r.state), time: Number(r.createdAt)
    };
  });
}

export async function records(kind: Collection, input: Filter) {
  const g = group(input),
    { state = '', limit = 30, offset = 0 } = input;
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    typeof state !== 'string' ||
    state.length > 24
  )
    throw Error('筛选条件无效');
  const db = await sql();
  const { count, rows } = await db[kind].findAndCountAll({
    where: { directory: directory(g), ...(state ? { state } : {}) },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC']
    ],
    limit,
    offset
  });
  return {
    total: count,
    items: rows.map((row) => {
      const r = row.get() as Record<string, any>;
      return {
        id: String(r.id),
        userId: String(r.userId),
        name: String(r.name),
        state: String(r.state),
        detail: String(r.detail),
        actor: String(r.actor),
        createdAt: Number(r.createdAt),
        updatedAt: Number(r.updatedAt),
        expiresAt: Number(r.expiresAt),
        remaining: Number(r.remaining ?? 0),
        action: String(r.action ?? ''),
        seconds: Number(r.seconds ?? 0),
        reason: String(r.reason ?? '')
      };
    })
  };
}
const observed = new Map<string, string>();
export function clearObserved() {
  observed.clear();
}
export async function rememberGroup(g: Group, e: Event) {
  const id = directory(g);
  const name = guildEventDetails(e).guildName.trim().slice(0, 160);
  if (observed.has(id) && (!name || observed.get(id) === name)) return;
  const { rooms, coverage } = await sql();
  await write(async () => {
    if (observed.has(id) && (!name || observed.get(id) === name)) return;
    const old = await rooms.findByPk(id);
    if (!old || (name && name !== old.get('name'))) await rooms.upsert({ ...group(g), id, name });
    if (collecting('activity') && !(await coverage.findByPk(id))) await coverage.create({ id, since: Date.now() });
    observed.set(id, name || String(old?.get('name') || ''));
  });
}
export async function knownGroups() {
  const { rooms, rules, requests, challenges, sets, entries, logs } = await sql();
  const unique = new Map<string, Group>();
  for (const model of [rules, requests, challenges, logs]) {
    for (const row of await model.findAll({ attributes: ['platform', 'botId', 'groupId'], group: ['platform', 'botId', 'groupId'] })) {
      const g = group(row.get() as Group);
      unique.set(directory(g), g);
    }
  }
  for (const row of await sets.findAll({ where: { kind: 'members' }, attributes: ['platform', 'botId', 'groupId'] })) {
    const g = group(row.get() as Group);
    unique.set(directory(g), g);
  }
  const names = new Map<string, string>();
  const dirs = new Map(
    (await sets.findAll({ where: { kind: 'groups' }, attributes: ['id', 'botId', 'platform'] })).map((x) => [String(x.get('id')), x.get()])
  );
  const keys = [...dirs.keys()];
  for (let i = 0; i < keys.length; i += 200) {
    for (const item of await entries.findAll({ where: { directory: keys.slice(i, i + 200) }, attributes: ['directory', 'id', 'name'] })) {
      const source = dirs.get(String(item.get('directory')))!;
      const g = group({ platform: String(source.platform), botId: String(source.botId), groupId: String(item.get('id')) });
      const id = directory(g);
      if (g.platform === 'qq-bot') {
        unique.delete(id);
        continue;
      }
      unique.set(id, g);
      names.set(id, String(item.get('name') || ''));
    }
  }
  for (const row of await rooms.findAll()) {
    const g = group(row.get() as Group);
    unique.set(directory(g), g);
    if (row.get('name')) names.set(directory(g), String(row.get('name')));
  }
  const counts = await requests.findAll({
    where: { state: 'pending', expiresAt: { [Op.gt]: Date.now() } },
    attributes: ['directory', [fn('COUNT', col('id')), 'pending']],
    group: ['directory']
  });
  const pending = new Map(counts.map((x) => [String(x.get('directory')), Number(x.get('pending'))]));
  return [...unique]
    .map(([id, g]) => ({ ...g, name: names.get(id) || '', pending: pending.get(id) ?? 0 }))
    .sort((a, b) => b.pending - a.pending || a.groupId.localeCompare(b.groupId));
}
export async function incoming(g: Group, e: Event, manualOnly = false) {
  const request = guildRequestDetails(e);
  if (!support(g.platform).approval || !request) return;
  const { userId, flag, name, createdAt, risk, source, questions, comment } = request;
  if (!flag || flag.length > 2048 || !validId(userId)) return;
  const now = Date.now(),
    created = createdAt ? Math.min(now, createdAt) : now,
    id = hash(directory(g), userId, flag),
    detail = [comment, ...questions.map((x) => x.question + ' ' + x.answer), risk && '风险提示：' + risk, source && '来源：' + source]
      .filter(Boolean)
      .join(' · ');
  const { requests } = await sql();
  const inserted = await write(async () => {
    if (await requests.findByPk(id)) return false;
    const expiresAt = created + 86400000;
    const state = request.approved ? 'approved' : expiresAt <= now ? 'expired' : request.filtered ? 'filtered' : 'pending';
    await requests.create({
      ...base(g, id, userId, name, detail, created),
      flag,
      reason: '',
      state,
      expiresAt,
      filtered: !!request.filtered,
      subtype: request.subtype
    });
    return state === 'pending';
  });
  if (manualOnly) return;
  if (inserted && settings(g).rules.blacklist.includes(userId) && available(g)) {
    await decide({ ...g, id, approve: false, confirm: true, reason: '本群黑名单' }, 'auto', 'blacklist');
    return;
  }
  const policy = settings(g).rules;
  if (inserted && policy.autoApprove && policy.allow.includes(userId) && !request.risk && !request.isBot && available(g)) {
    await decide({ ...g, id, approve: true, confirm: true, reason: '本群审批白名单' }, 'allowlist', 'allowlist');
    return;
  }
  if (!inserted || !policy.notify) return;
  const custom = renderRequest(policy.requestTemplate, request);
  if (policy.cards && policy.requestButtons && policy.chat && g.platform === 'qq-bot') {
    const { transport } = await import('./cards.js');
    await transport.send(
      g,
      {
        title: '收到入群申请',
        subtitle: '请核对申请人及验证信息',
        rows: custom
          ? [
              { label: '成员 ID', value: userId },
              ...custom
                .split('\n')
                .filter(Boolean)
                .slice(0, 10)
                .map((value) => ({ label: '申请', value }))
            ]
          : [
              { label: '申请人', value: name },
              { label: '成员 ID', value: userId },
              { label: '申请说明', value: detail || '未填写' }
            ],
        buttons: [
          callback('同意入群', '同意 ' + id),
          callback('拒绝申请', '拒绝 ' + id)
        ]
      },
      e
    );
    return;
  }
  await groupPlatform.say(g, custom || '收到入群申请：' + name + '（' + userId + '），请在群管中心审核。');
}
export async function decide(input: Decision, caller: string, policy?: 'blacklist' | 'allowlist', authorize: () => void = () => {}) {
  const g = group(input),
    { id, approve, reason = '' } = input;
  if (input.confirm !== true || typeof approve !== 'boolean' || !validId(id) || typeof reason !== 'string' || reason.length > 200)
    throw Error('请确认审批对象和理由');
  if (!available(g)) throw Error('机器人离线或账号不唯一');
  const { requests } = await sql();
  function verify(userId: string, expiresAt: number) {
    authorize();
    if (!available(g) || expiresAt <= Date.now()) throw Error('机器人离线或申请已过期');
    const rules = settings(g).rules;
    if (policy === 'blacklist' && !rules.blacklist.includes(userId)) throw Error('审批策略已变更');
    if (policy === 'allowlist' && (!rules.autoApprove || !rules.allow.includes(userId))) throw Error('审批策略已变更');
    if (approve && rules.blacklist.includes(userId)) throw Error('请先解除本群黑名单');
  }
  const row = await write(async () => {
    const now = Date.now();
    const where = { id, directory: directory(g), state: 'pending', expiresAt: { [Op.gt]: now } };
    const target = await requests.findOne({ where });
    if (!target) throw Error('申请已过期、已处理或正在审批');
    const original = target.get() as Record<string, any>;
    verify(original.userId, Number(original.expiresAt));
    const [claimed] = await requests.update({ state: 'processing', actor: caller, updatedAt: now, reason }, { where });
    if (!claimed) throw Error('申请已过期、已处理或正在审批');
    return original;
  });
  // Only release the claim before dispatch. A missing platform receipt can never prove non-delivery.
  try {
    verify(row.userId, Number(row.expiresAt));
  } catch (error) {
    await write(() => requests.update(
      { state: 'pending', actor: row.actor, reason: row.reason, updatedAt: row.updatedAt },
      { where: { id, state: 'processing', actor: caller } }
    ));
    throw error;
  }
  let state = 'unconfirmed';
  try {
    const ok = await groupPlatform.decide({
      ...g,
      userId: row.userId,
      flag: row.flag,
      subtype: row.subtype,
      filtered: row.filtered,
      approve,
      reason
    });
    if (ok) state = approve ? 'approved' : 'rejected';
  } catch {
  } finally {
    await write(() => requests.update({ state, updatedAt: Date.now() }, { where: { id, state: 'processing' } }));
  }
  return { id, state };
}

// Fetch the full remote list before writing anything. Historical entries never trigger automation.
export async function syncJoinRequests(input: Group, _caller?: string, authorize: () => void = () => {}) {
  const g = group(input);
  if (g.platform !== 'qq-bot' || !available(g)) throw Error('需要在线的 QQ 官方普通群');
  const check = () => {
    authorize();
    if (!available(g)) throw Error('账号不可用');
  };
  const api = useRequest(context(g))[0];
  const pages = new Set<string>(),
    rows = new Map<string, Record<string, unknown>>();
  let cursor = '';
  for (;;) {
    if (pages.has(cursor) || pages.size >= 100) throw Error('申请列表分页异常');
    check();
    pages.add(cursor);
    const r = await api.list({ guildId: g.groupId, pagination: { Cursor: cursor, Limit: 50 } });
    check();
    if (r.code !== ResultCode.Ok || !Array.isArray(r.data?.Items)) throw Error('平台申请列表不可用');
    for (const item of r.data.Items) {
      if ((item.guildId && item.guildId !== g.groupId) || !validId(item.id) || !validId(item.userId)) throw Error('平台申请标识或归属异常');
      const id = hash(directory(g), item.userId, item.id);
      const applied = Date.parse(item.appliedAt || '');
      const now = Date.now(),
        created = Number.isFinite(applied) ? Math.min(now, applied) : now,
        expiresAt = created + 86400000;
      const detail = [
        item.risk,
        item.verification?.message,
        ...(item.verification?.questions ?? []).map((x) => x.question + ' ' + x.answer),
        item.source
      ]
        .filter(Boolean)
        .join(' · ');
      rows.set(id, {
        ...base(g, id, item.userId, item.userName || item.userId, detail, created),
        state: item.approvedByStrategyId ? 'approved' : expiresAt <= now ? 'expired' : 'pending',
        expiresAt,
        flag: item.id,
        subtype: 'add',
        reason: '',
        filtered: false
      });
    }
    if (r.data.HasMore === false || (!r.data.HasMore && !r.data.NextCursor)) break;
    cursor = r.data.NextCursor || '';
  }
  const { db, requests } = await sql();
  return write(() =>
    db.transaction(async (transaction) => {
      let inserted = 0;
      const ids = [...rows.keys()];
      for (let i = 0; i < ids.length; i += 100) {
        check();
        const chunk = ids.slice(i, i + 100);
        const existing = new Set(
          (await requests.findAll({ where: { id: chunk }, attributes: ['id'], transaction })).map((x) => String(x.get('id')))
        );
        const missing = chunk.filter((id) => !existing.has(id)).map((id) => rows.get(id)!);
        if (missing.length) await requests.bulkCreate(missing, { transaction });
        inserted += missing.length;
      }
      check();
      return { total: rows.size, inserted };
    })
  );
}
