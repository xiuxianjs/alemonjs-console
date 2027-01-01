import { memberStatus, seenGuild } from './qq-sync.js';
import { check } from 'alemonjs/panel';
import { socialPlatforms, socialCapabilities } from 'alemonjs';
import { Op, type Transaction } from 'sequelize';
import { sql, write } from '../../infrastructure/sql.js';
import { account, key, hash } from '../../infrastructure/storage.js';
import { config } from '../../app/config.js';
import { get, put } from './settings.js';
import type { ListScope } from './audience.js';

export type ConflictPolicy = 'review' | 'keep' | 'platform';
export type SyncPolicy = {
  channelMode?: 'auto' | 'always' | 'off';
  enabled: boolean;
  intervalSeconds: number;
  name: ConflictPolicy;
  note: ConflictPolicy;
  retentionDays: number;
  retries: number;
  retrySeconds: number;
  alertAfter: number;
};
export const layers = ['global', 'kind', 'platform', 'platformKind', 'bot', 'botKind'] as const;
export type PolicyLayer = (typeof layers)[number];
export type PolicyChange = ListScope & { layer: PolicyLayer; values: Partial<SyncPolicy>; revision: number; confirm: boolean };
type PolicyBook = { revision: number; rules: Record<string, Partial<SyncPolicy>> };
const policyKey = hash('contact-sync-policies');
export const readPolicies = (tx?: Transaction) => get<PolicyBook>(policyKey, { revision: 0, rules: {} }, tx);
export function scope(q: ListScope) {
  const a = account(q);
  check(socialPlatforms.includes(a.platform) && (q.kind === 'friends' || q.kind === 'groups'), '无效的平台或目录');
  return { ...a, kind: q.kind };
}
function layerId(q: ListScope, l: PolicyLayer) {
  return hash(
    l,
    ['global', 'kind'].includes(l) ? null : q.platform,
    l === 'bot' || l === 'botKind' ? q.botId : null,
    ['kind', 'platformKind', 'botKind'].includes(l) ? q.kind : null
  );
}
export function policyFor(q: ListScope, book: PolicyBook) {
  const defaults: SyncPolicy = {
    ...(q.platform === 'qq-bot' && q.kind === 'groups' ? { channelMode: 'auto' as const } : {}),
    enabled: true,
    intervalSeconds: Math.round(Math.min(86400, Math.max(60, Number(config().syncSeconds) || 1800))),
    name: 'review',
    note: 'review',
    retentionDays: 0,
    retries: 3,
    retrySeconds: 30,
    alertAfter: 3
  };
  const effective = { ...defaults };
  const overrides = layers.map((layer) => {
    const values = book.rules[layerId(q, layer)] ?? {};
    Object.assign(effective, values);
    return { layer, values };
  });
  return { revision: book.revision, defaults, overrides, effective };
}
export type ContactSyncPolicy = ReturnType<typeof policyFor>;
export const getContactSyncPolicy = async (q: ListScope) => policyFor(scope(q), await readPolicies());
const ranges = {
  intervalSeconds: [60, 86400],
  retentionDays: [0, 3650],
  retries: [0, 10],
  retrySeconds: [5, 3600],
  alertAfter: [0, 100]
} as const;
export const setContactSyncPolicy = (q: PolicyChange, authorize: () => void) =>
  write(async () => {
    const a = scope(q);
    check(
      q.confirm === true && layers.includes(q.layer) && q.values && typeof q.values === 'object' && !Array.isArray(q.values),
      '请确认策略层级和参数'
    );
    for (const [field, v] of Object.entries(q.values)) {
      if (field === 'enabled') check(typeof v === 'boolean', '开关必须为布尔值');
      else if (field === 'channelMode')
        check(a.platform === 'qq-bot' && a.kind === 'groups' && ['platformKind','botKind'].includes(q.layer) &&
          (v === 'always' || v === 'auto' || v === 'off'), '请选择 QQ 频道列表同步方式');
      else if (field === 'name' || field === 'note')
        check(['review', 'keep', 'platform'].includes(String(v)) && typeof v === 'string', '冲突策略无效');
      else {
        check(Object.prototype.hasOwnProperty.call(ranges, field), '未知策略字段');
        const [min, max] = ranges[field as keyof typeof ranges];
        check(typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max, '配置范围应为 ' + min + ' 至 ' + max);
      }
    }
    const book = await readPolicies();
    check(q.revision === book.revision, '策略已变化，请重新读取', 409);
    const id = layerId(q, q.layer);
    if (Object.keys(q.values).length) book.rules[id] = { ...q.values };
    else delete book.rules[id];
    book.revision++;
    authorize();
    await (
      await sql()
    ).db.transaction(async (tx) => {
      await put(policyKey, book, tx);
      authorize();
    });
    return policyFor(a, book);
  });

export type SyncState = {
  lastAttemptAt?: number;
  lastSuccessAt?: number;
  lastFailureAt?: number;
  lastError?: string;
  failures: number;
  attempt: number;
  acknowledgedAt?: number;
  recoveredAt?: number;
  requestedAt?: number;
  alertedAt?: number;
  incidentAt?: number;
};
const fresh = (): SyncState => ({ failures: 0, attempt: 0 });
const stateId = (q: ListScope) => key(q, q.kind);
export async function readState(q: ListScope, tx?: Transaction): Promise<SyncState> {
  const row = await (await sql()).syncStates.findByPk(stateId(q), { transaction: tx });
  return row ? JSON.parse(String(row.get('payload'))) : fresh();
}
async function saveState(q: ListScope, s: SyncState, tx: Transaction) {
  await (await sql()).syncStates.upsert({ id: stateId(q), ...account(q), kind: q.kind, payload: JSON.stringify(s) }, { transaction: tx });
}
export function describe(s: SyncState, p: SyncPolicy, q?: ListScope) {
  const qq = q?.platform === 'qq-bot' && q.kind === 'groups';
  const waiting = qq && p.enabled && p.channelMode === 'auto' && !s.lastSuccessAt && !seenGuild(q) && !s.requestedAt;
  const paused = waiting || (qq && p.channelMode === 'off');
  const cooling = qq && s.failures >= Math.max(3, p.retries + 1) && !s.requestedAt;

  const retrying = !paused && !cooling && s.attempt > 0 && s.attempt <= p.retries;
  const delay = cooling ? Math.min(86400, Math.max(3600, p.intervalSeconds) * 2 ** Math.min(5, s.failures - Math.max(3, p.retries + 1))) : retrying ? Math.min(3600, p.retrySeconds * 2 ** (s.attempt - 1)) : p.intervalSeconds;
  return {
    ...s,
    enabled: p.enabled && !paused,
    channelWaiting: waiting,
    cooling: cooling && !paused && p.enabled,
    retrying: p.enabled && retrying,
    nextAt: p.enabled && !paused ? s.requestedAt ?? (s.lastAttemptAt ? s.lastAttemptAt + delay * 1000 : 0) : undefined,
    alert: !paused && (!qq || p.enabled) && !!p.alertAfter && s.failures >= p.alertAfter && !s.acknowledgedAt
  };
}
export type SyncStatus = ReturnType<typeof describe>;
export async function getContactSyncStatus(q: ListScope) {
  const a = scope(q);
  const policy = (await getContactSyncPolicy(a)).effective;
  return {
    ...describe(await readState(a), policy, a),
    directoryEnabled: policy.enabled,
    ...(a.platform === 'qq-bot' && a.kind === 'groups' ? { memberStatus: memberStatus(a) } : {}),
    supported: socialCapabilities(a.platform)[a.kind]
  };
}
export type SyncControl = ListScope & { confirm: boolean; lastAttemptAt: number };
export const controlSync = (q: SyncControl, retry: boolean, authorize: () => void) =>
  write(async () => {
    const a = scope(q);
    const p = (await getContactSyncPolicy(a)).effective;
    const state = await readState(a);
    check(q.confirm === true && state.lastAttemptAt === q.lastAttemptAt && state.failures > 0, '任务已变化或没有失败，请刷新', 409);
    if (retry) {
      check(p.enabled && p.channelMode !== 'off' && socialCapabilities(a.platform)[a.kind], '目录已暂停或平台不支持自动同步');
      state.requestedAt ??= Date.now();
    } else {
      check(describe(state, p, a).alert, '告警已处理或未达到提醒阈值', 409);
      state.acknowledgedAt = Date.now();
    }
    authorize();
    await (
      await sql()
    ).db.transaction(async (tx) => {
      await saveState(a, state, tx);
      authorize();
    });
    return describe(state, p, a);
  });
export async function syncResult(q: ListScope, success: boolean, tx: Transaction, reason?: string) {
  const p = policyFor(q, await readPolicies(tx)).effective;
  const s = await readState(q, tx);
  const now = Math.max(Date.now(), (s.lastAttemptAt ?? 0) + 1);
  s.lastAttemptAt = now;
  delete s.requestedAt;
  if (success) {
    if (s.failures) s.recoveredAt = now;
    s.lastSuccessAt = now;
    s.attempt = 0;
    s.failures = 0;
    delete s.alertedAt;
    delete s.acknowledgedAt;
  } else {
    if (!s.failures) s.incidentAt = now;
    s.failures++;
    s.attempt = s.attempt >= p.retries + 1 ? 1 : s.attempt + 1;
    s.lastFailureAt = now;
    s.lastError = reason;
    if (describe(s, p, q).alert && !s.alertedAt) {
      s.alertedAt = now;
      tx.afterCommit(() => {
        console.warn('[alemonjs-console] 自动同步连续失败', q.platform, q.botId, p.channelMode ? '频道列表' : q.kind, s.failures, reason);
      });
    }
  }
  await saveState(q, s, tx);
  return p;
}
export async function states() {
  const rows = await (await sql()).syncStates.findAll();
  return new Map(
    rows.map((row) => [
      String(row.get('id')),
      {
        scope: { platform: String(row.get('platform')), botId: String(row.get('botId')), kind: row.get('kind') as ListScope['kind'] },
        state: JSON.parse(String(row.get('payload'))) as SyncState
      }
    ])
  );
}
export async function listContactSyncAlerts() {
  const book = await readPolicies();
  return [...(await states()).values()].flatMap(({ scope, state }) => {
    const status = describe(state, policyFor(scope, book).effective, scope);
    return status.alert ? [{ ...scope, ...status }] : [];
  });
}
export type SyncAlert = ListScope & SyncStatus;
export async function pruneHistory(now = Date.now()) {
  const { syncRecords, syncDetails, db, sets } = await sql();
  if (!Object.values((await readPolicies()).rules).some((x) => x.retentionDays)) return;
  const scopes = new Map<string, ListScope>();
  for (const [id, value] of await states()) scopes.set(id, value.scope);
  for (const row of await sets.findAll({
    where: { kind: { [Op.in]: ['friends', 'groups', 'manual'] } },
    attributes: ['platform', 'botId']
  })) {
    for (const kind of ['friends', 'groups'] as const) {
      const q = { ...account(row.get()), kind };
      scopes.set(stateId(q), q);
    }
  }
  for (const [directory, q] of scopes) {
    let more = true;
    while (more) {
      more = await write(async () => {
        const days = policyFor(q, await readPolicies()).effective.retentionDays;
        if (!days) return false;
        const rows = await syncRecords.findAll({
          where: { directory, createdAt: { [Op.lt]: now - days * 86400000 } },
          attributes: ['id'],
          limit: 100
        });
        if (!rows.length) return false;
        const ids = rows.map((x) => String(x.get('id')));
        await db.transaction(async (transaction) => {
          await syncDetails.destroy({ where: { record: { [Op.in]: ids } }, transaction });
          await syncRecords.destroy({ where: { id: { [Op.in]: ids } }, transaction });
        });
        return rows.length === 100;
      });
    }
  }
}
