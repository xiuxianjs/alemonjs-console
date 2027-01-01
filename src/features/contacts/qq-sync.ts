import { key, owner, type Account } from '../../infrastructure/storage.js';

// An ordinary QQ group event is not evidence that the bot can list guilds.
const guilds = new Set<string>();
export function noteGuild(a: Account) {
  const id = owner(a);
  if (guilds.has(id)) return false;
  guilds.add(id);
  return true;
}
export const seenGuild = (a: Account) => guilds.has(owner(a));

type Gate = { failures: number; until: number };
type AccountGate = Gate & { lastLog: number; suppressed: number; reason: string };
const accounts = new Map<string, AccountGate>();
const targets = new Map<string, Gate>();
export function memberDue(a: Account, groupId: string, now = Date.now()) {
  return (accounts.get(owner(a))?.until ?? 0) <= now && (targets.get(key(a, 'members', groupId))?.until ?? 0) <= now;
}
export function memberStatus(a: Account) {
  const state = accounts.get(owner(a));
  if (state?.failures) return { failures: state.failures, until: state.until, reason: state.reason };
}
// Member changes invalidate cached lists on demand. A failed event never starts
// a retry timer. A shared cooldown also protects bots with thousands of groups.
export function memberResult(a: Account, groupId: string, error?: string, now = Date.now()) {
  const id = owner(a);
  const target = key(a, 'members', groupId);
  const state = accounts.get(id) ?? { failures: 0, until: 0, lastLog: 0, suppressed: 0, reason: '' };
  if (!error) {
    targets.set(target, { failures: 0, until: now + 60000 });
    state.failures = state.until = 0;
  } else {
    const failures = (targets.get(target)?.failures ?? 0) + 1;
    targets.set(target, { failures, until: now + Math.min(3600000, 60000 * 2 ** (failures - 1)) });
    state.failures++;
    state.reason = error;
    if (state.failures >= 3) state.until = now + Math.min(3600000, 60000 * 2 ** (state.failures - 3));
    if (!state.lastLog || now - state.lastLog >= 300000) {
      console.warn('[alemonjs-console] QQ 成员名单刷新失败', a.botId, error, '同类失败次数', state.suppressed + 1);
      state.lastLog = now;
      state.suppressed = 0;
    } else state.suppressed++;
  }
  accounts.set(id, state);
  if (targets.size > 4096) {
    for (const [k, v] of targets) if (v.until <= now) targets.delete(k);
    while (targets.size > 4096) targets.delete(targets.keys().next().value!);
  }
}
export function resetQQSync() {
  guilds.clear();
  accounts.clear();
  targets.clear();
}
