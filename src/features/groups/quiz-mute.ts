import { ResultCode, useMember } from 'alemonjs';
import { sql, write } from '../../infrastructure/sql.js';
import { hash } from '../../infrastructure/storage.js';
import { available } from '../contacts/worker.js';
import { getGroupMuteState } from './access.js';
import { context, groupPlatform } from './platform.js';
import { group, settings, type Group } from './rules.js';
import { base } from './records.js';
import { exempt } from './guard.js';

export const temporary = {
  async lookup(g: Group, userId: string) {
    const item = (await getGroupMuteState(g)).members.find((x) => x.userId === userId);
    return item ? Date.parse(item.expiresAt) : 0;
  },
  async set(g: Group, userId: string, expires: number) {
    const r = await useMember(context(g))[0].muteMany({
      guildId: g.groupId,
      members: [{ userId, operation: expires ? 'add' : 'remove', expiresAt: expires ? new Date(expires).toISOString() : '' }]
    });
    return r.code === ResultCode.Ok;
  }
};
export async function hold(c: Group & { id: string; name: string; userId: string; expiresAt: number }) {
  const g = group(c),
    u = c.userId;
  if (g.platform !== 'qq-bot' || !available(g) || !settings(g).rules.muteDuring || exempt(g, u)) return;
  const { logs, challenges } = await sql();
  const expires = Math.floor(c.expiresAt / 1000) * 1000;
  if (expires <= Date.now() || (await temporary.lookup(g, u)) !== 0 || (await groupPlatform.role(g, u)) !== 'member') return;
  const id = hash('quiz-mute', c.id);
  await write(() =>
    logs.create({
      ...base(g, id, u, c.name, '验证期间临时禁言'),
      action: 'verifyMute',
      actor: 'auto',
      expiresAt: expires,
      seconds: Math.ceil((expires - Date.now()) / 1000),
      state: 'processing'
    })
  );
  let state = 'skipped';
  try {
    if (
      (await challenges.count({ where: { id: c.id, state: 'pending' } })) &&
      settings(g).rules.muteDuring &&
      !exempt(g, u) &&
      available(g)
    ) {
      state = 'unconfirmed';
      if (await temporary.set(g, u, expires)) state = 'held';
    }
  } finally {
    await write(() => logs.update({ state, updatedAt: Date.now() }, { where: { id } }));
  }
}
const releasing = new Set<string>();
async function releaseLog(id: string) {
  const { logs } = await sql();
  const row = await logs.findOne({ where: { id, state: 'held' } });
  if (!row) return;
  const data = row.get() as any,
    g = group(data),
    u = String(data.userId),
    expires = Number(data.expiresAt);
  let state = 'expired';
  if (expires > Date.now()) {
    if (!available(g)) return;
    // Never clear an administrator's later restriction.
    if ((await temporary.lookup(g, u)) !== expires) state = 'skipped';
    else state = (await temporary.set(g, u, 0)) ? 'released' : 'unconfirmed';
  }
  await write(() => logs.update({ state, updatedAt: Date.now() }, { where: { id: data.id, state: 'held' } }));
}
async function settle(id: string) {
  if (releasing.has(id)) return;
  releasing.add(id);
  try {
    await releaseLog(id);
  } catch {
    /* The platform expiry still applies. */
  } finally {
    releasing.delete(id);
  }
}
export function release(id: string) {
  return settle(hash('quiz-mute', id));
}
export async function releaseFinished() {
  const { logs, challenges } = await sql();
  const rows = await logs.findAll({
    where: { state: 'held', action: 'verifyMute' },
    attributes: ['id', 'expiresAt', 'platform', 'botId', 'groupId']
  });
  if (!rows.length) return;
  const pending = await challenges.findAll({ where: { state: 'pending' }, attributes: ['id'] });
  const active = new Set(pending.map((x) => hash('quiz-mute', x.get('id'))));
  for (const row of rows) {
    const id = String(row.get('id'));
    if (!active.has(id) || Number(row.get('expiresAt')) <= Date.now() || !settings(group(row.get() as Group)).rules.muteDuring)
      await settle(id);
  }
}
