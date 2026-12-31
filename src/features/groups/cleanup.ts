import { support } from '../groups/support.js';
import { randomUUID } from 'node:crypto';
import { collecting } from '../../app/config.js';
import { sql } from '../../infrastructure/sql.js';
import { platform } from '../../infrastructure/platform.js';
import { key, hash, validId } from '../../infrastructure/storage.js';
import { available } from '../contacts/worker.js';
import { activityVersion, flushActivity, clearVersions } from '../moderation/index.js';
import { group, directory, settings, type Group } from './rules.js';
import { apply, exempt, ordinaryMember } from './guard.js';

type Candidate = { userId: string; name: string; joinedAt: number; lastSeen: number };
type Plan = { id: string; expiresAt: number; items: Candidate[]; since: number; days: number; total: number };
type Pending = { plan: Plan; revision: number; versions: Map<string, number> };
const running = new Set<string>();
const plans = new Map<string, Pending>();
const slot = (g: Group, actor: string) => hash(directory(g), actor);
export function clearCleanup() {
  plans.clear();
  clearVersions();
}
export function expirePlans(now: number) {
  for (const [id, p] of plans) if (p.plan.expiresAt <= now) plans.delete(id);
}
async function scan(g: Group, days: number) {
  if (!collecting('activity')) throw Error('请先启用 activity 发言统计并积累记录');
  if (!available(g) || !support(g.platform).managed) throw Error('账号不可用');
  const { coverage, activity } = await sql();
  const since = Number((await coverage.findByPk(directory(g)))?.get('since'));
  if (!since) throw Error('本群尚无发言统计起点');
  const { rows, partial } = await platform.fetchList(g, 'members', g.groupId, undefined, true);
  if (partial || !rows.length || new Set(rows.map((x) => x.id)).size !== rows.length) throw Error('缺少完整成员列表');
  const versions = new Map(rows.map((x) => [x.id, activityVersion(g, g.groupId, x.id)]));
  await flushActivity();
  const seen = new Map(
    (await activity.findAll({ where: { groupKey: key(g, 'members', g.groupId) } })).map((x) => [
      String(x.get('userId')),
      Number(x.get('lastSeen'))
    ])
  );
  const cutoff = Date.now() - days * 86400000;
  const items: Candidate[] = [];
  for (const x of rows) {
    const joinedAt = x.joinedAt || 0,
      lastSeen = seen.get(x.id) || 0;
    if (!validId(x.id) || x.protected || exempt(g, x.id) || !ordinaryMember(x.role))
      continue;
    if (joinedAt < since || joinedAt >= cutoff || (days === 0 ? lastSeen >= joinedAt : lastSeen >= cutoff)) continue;
    if (versions.get(x.id) !== activityVersion(g, g.groupId, x.id)) continue;
    items.push({ userId: x.id, name: x.name, joinedAt, lastSeen });
  }
  return { items, since, versions };
}
export async function listInactive(input: Group & { days: number }) {
  const g = group(input);
  if (!Number.isInteger(input.days) || input.days < 0 || input.days > 3650) throw Error('天数应为 0–3650');
  return (await scan(g, input.days)).items;
}
export async function previewCleanup(input: Group & { days: number }, caller: string) {
  const g = group(input),
    days = input.days;
  if (!Number.isInteger(days) || days < 0 || days > 3650) throw Error('天数应为 0–3650，0 指从未发言');
  const revision = settings(g).revision;
  const { items, since, versions } = await scan(g, days);
  const plan = { id: randomUUID(), expiresAt: Date.now() + 300000, since, days, total: items.length, items: items.slice(0, 20) };
  plans.set(slot(g, caller), { plan, revision, versions: new Map(plan.items.map((x) => [x.userId, versions.get(x.userId)!])) });
  return structuredClone(plan);
}
export async function resolveCleanup(
  input: Group & { id: string; execute: boolean; confirm: boolean },
  caller: string,
  authorized: () => Promise<boolean> = async () => true
) {
  const g = group(input),
    k = slot(g, caller),
    p = plans.get(k);
  if (input.confirm !== true || typeof input.execute !== 'boolean' || !p || p.plan.id !== input.id || p.plan.expiresAt <= Date.now())
    throw Error('预览已过期或不属于当前操作者');
  plans.delete(k);
  const results: { userId: string; state: string }[] = [];
  if (!input.execute) return { cancelled: true, items: results };
  const gid = directory(g);
  if (running.has(gid)) throw Error('本群正在清理');
  running.add(gid);
  try {
    const { items, since } = await scan(g, p.plan.days);
    const valid = (u: string) =>
      since === p.plan.since &&
      Date.now() < p.plan.expiresAt &&
      p.revision === settings(g).revision &&
      p.versions.get(u) === activityVersion(g, g.groupId, u);
    for (const x of p.plan.items) {
      const u = x.userId;
      let state = 'skipped';
      if (valid(u) && items.some((y) => y.userId === u && y.joinedAt === x.joinedAt && y.lastSeen === x.lastSeen) && (await authorized())) {
        state = await apply(
          g,
          u,
          x.name,
          p.plan.days ? p.plan.days + ' 天未发言' : '从未发言',
          'kick',
          0,
          'cleanup:' + p.plan.id,
          undefined,
          () => valid(u),
          caller,
          x.joinedAt,
          authorized
        );
      }
      results.push({ userId: u, state });
    }
    return { cancelled: false, items: results };
  } finally {
    running.delete(gid);
  }
}
