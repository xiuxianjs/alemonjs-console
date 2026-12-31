import { ResultCode, useRequest } from 'alemonjs';
import { available } from '../contacts/worker.js';
import { context } from './platform.js';
import { directory, group, type Group } from './rules.js';

function policies(g: Group) {
  if (g.platform !== 'qq-bot' || !available(g)) throw Error('平台自动审批需要在线 QQ 官方普通群');
  return useRequest(context(g))[0].policies;
}
export async function getJoinPolicy(input: Group) {
  const g = group(input),
    api = policies(g);
  let cursor = '';
  const visited = new Set<string>();
  let current = { id: '', enabled: false, shared: false, remark: '', expiresAt: '', whitelistCount: 0 };
  for (let i = 0; i < 100; i++) {
    if (visited.has(cursor)) throw Error('策略分页游标重复');
    visited.add(cursor);
    const r = await api.list({ pagination: { Cursor: cursor, Limit: 50 } });
    if (r.code !== ResultCode.Ok || !Array.isArray(r.data?.Items)) throw Error('无法读取平台策略');
    for (const x of r.data.Items) {
      if (!x.guildIds?.includes(g.groupId)) continue;
      if (!x.id || current.id) throw Error('本群存在不明确的策略绑定，请在平台核对');
      current = {
        id: x.id,
        enabled: !!x.enabled,
        shared: x.guildIds.length !== 1 || !!x.guildNumbers?.length,
        remark: x.remark || '',
        expiresAt: x.expiresAt || '',
        whitelistCount: Number(x.whitelistCount || 0)
      };
    }
    if (r.data.HasMore === false || (!r.data.HasMore && !r.data.NextCursor)) return current;
    cursor = r.data.NextCursor || '';
    if (!cursor) throw Error('策略分页不完整');
  }
  throw Error('策略分页过多');
}
const running = new Set<string>();
export async function setJoinPolicy(input: Group & { id: string; enabled: boolean; confirm: boolean }, _caller?: string, authorize: () => void = () => {}) {
  const g = group(input),
    k = directory(g);
  if (input.confirm !== true || typeof input.enabled !== 'boolean' || running.has(k)) throw Error('请确认操作或等待当前请求完成');
  running.add(k);
  try {
    const old = await getJoinPolicy(g);
    if (old.shared || old.id !== input.id) throw Error('策略跨群共享或已变更，请在平台核对');
    if (old.enabled === input.enabled) return old;
    authorize();
    const api = policies(g);
    const r = old.id
      ? await api.update({ id: old.id, enabled: input.enabled })
      : await api.create({ guildIds: [g.groupId], enabled: true, remark: 'alemonjs-console' });
    if (r.code !== ResultCode.Ok) throw Error('平台未确认策略变更，请核对后再操作');
    const actual = await getJoinPolicy(g);
    if (actual.enabled !== input.enabled) throw Error('策略尚未确认生效，请刷新核实');
    return actual;
  } finally {
    running.delete(k);
  }
}
