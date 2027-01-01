import { socialContacts } from '../../infrastructure/social-contacts.js';
import { ResultCode, useGuild } from 'alemonjs';
import { setTimeout as wait } from 'node:timers/promises';
import { hash, key, owner, type Account } from '../../infrastructure/storage.js';
import { context } from '../groups/platform.js';
import { policyFor, readPolicies } from './policy.js';

export type QQGroup = {
  at: number;
  name: string;
  members?: number;
  owner?: string;
  memo?: string;
  category?: string;
  tags?: string[];
  joinedAt?: string;
  role?: string;
};

export async function readQQGroup(a: Account, id: string) {
  const api = useGuild(context({ ...a, groupId: id }))[0];
  const [profile, state] = await Promise.allSettled([api.info({ guildId: id }), api.botInfo({ guildId: id })]);
  const info = profile.status === 'fulfilled' && profile.value.code === ResultCode.Ok ? (profile.value.data as any) : null;
  const bot = state.status === 'fulfilled' && state.value.code === ResultCode.Ok ? (state.value.data as any) : null;
  return { info, bot };
}

// Only update the existing ordinary-group entry. Re-read after network I/O so
// events, receipts and later permission decisions cannot be overwritten.
export async function refreshQQGroups(a: Account, active: () => boolean, interval: number, signal: AbortSignal, fetchGroup = readQQGroup) {
  if (a.platform !== 'qq-bot' || !active()) return;
  const groups = socialContacts.list(a, 'groups');
  if (!groups.length) return;
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync('data/alemonjs/contacts.sqlite');
  try {
    db.exec('PRAGMA busy_timeout=1500');
    const directory = key(a, 'groups');
    const update = db.prepare('UPDATE contacts SET payload=? WHERE id=? AND directory=? AND botId=? AND payload=?');
    const find = db.prepare('SELECT payload FROM contacts WHERE id=? AND directory=? AND botId=?');
    let failures = 0;
    let due = Date.now() + interval;
    for (const row of groups) {
      if (signal.aborted || !active()) break;
      const id = row.id;
      if (!/^[a-f0-9]{32}$/i.test(id) || row.reach.relation === 'removed') continue;
      const last = (row.reach as { qqGroup?: QQGroup }).qqGroup?.at || 0;
      const expires = Math.min(last, row.reach.permissionAt || 0) + interval;
      if (last && expires > Date.now()) {
        due = Math.min(due, expires);
        continue;
      }
      const pk = hash(directory, id);
      const at = Date.now();
      const { info, bot } = await fetchGroup(a, id);
      if (signal.aborted || !active()) break;
      const raw = find.get(pk, directory, a.botId)?.payload;
      if (typeof raw !== 'string') continue;
      const x = JSON.parse(raw);
      if (x.id !== id || x.relation === 'removed' || x.relationAt > at) continue;
      const valid = info?.GuildId === id && typeof info.GuildName === 'string';
      const name = valid ? info.GuildName.trim().slice(0, 128) : '';
      const permission = bot?.allowsProactiveMessages ?? bot?.AllowProactiveMessages;
      if (valid && !(x.qqGroup?.at >= at)) {
        if (name && (!x.name || x.name === id || x.name === x.qqGroup?.name)) x.name = name;
        x.qqGroup = {
          at,
          name: name || x.qqGroup?.name || '',
          members: info.MemberCount,
          category: info.Category,
          tags: info.Tags,
          owner: info.GuildOwnerId,
          memo: info.Description,
          role: bot?.role ?? x.qqGroup?.role,
          joinedAt: bot?.joinedAt ?? x.qqGroup?.joinedAt
        };
      }
      if (typeof permission === 'boolean' && !(x.permissionAt >= at)) {
        x.permissionAt = at;
        x.proactive = permission ? 'yes' : 'no';
      }
      update.run(JSON.stringify(x), pk, directory, a.botId, raw);
      failures = valid || typeof permission === 'boolean' ? 0 : failures + 1;
      await wait(failures >= 5 ? 5000 : 400, undefined, { signal });
    }
    return due;
  } finally {
    db.close();
  }
}

const jobs = new Map<string, { task: Promise<void>; cancel: AbortController }>();
const next = new Map<string, { at: number; interval: number }>();
export function scheduleQQGroups(a: Account, book: Awaited<ReturnType<typeof readPolicies>>, online: () => boolean, signal: AbortSignal) {
  if (a.platform !== 'qq-bot') return;
  const id = owner(a);
  const p = policyFor({ ...a, kind: 'groups' }, book);
  const interval = (p.overrides.some(x => x.values.intervalSeconds !== undefined) ? p.effective.intervalSeconds : 86400) * 1000;
  if (!p.effective.enabled || !online() || signal.aborted) {
    jobs.get(id)?.cancel.abort();
    next.delete(id);
    return;
  }
  const scheduled = next.get(id);
  if (jobs.has(id) || (scheduled?.interval === interval && scheduled.at > Date.now())) return;
  const cancel = new AbortController();
  const task = refreshQQGroups(a, online, interval, AbortSignal.any([signal, cancel.signal]))
    .then(due => {
      if (!cancel.signal.aborted && online()) next.set(id, { interval, at: Math.max(Date.now() + 60000, due ?? 0) });
    })
    .catch(() => {
      if (!signal.aborted && !cancel.signal.aborted) {
        next.set(id, { interval, at: Date.now() + 60000 });
        console.warn('[alemonjs-console] QQ 群资料同步失败');
      }
    })
    .finally(() => jobs.delete(id));
  jobs.set(id, { task, cancel });
}
export async function stopQQGroups() {
  for (const job of jobs.values()) job.cancel.abort();
  await Promise.allSettled([...jobs.values()].map(j => j.task));
  next.clear();
}
