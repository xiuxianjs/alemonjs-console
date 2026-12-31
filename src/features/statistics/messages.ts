import { randomUUID } from 'node:crypto';
import type { CommandFinishedContext, EventFinishedContext } from 'alemonjs';
import { check } from 'alemonjs/panel';
import { Op, QueryTypes } from 'sequelize';
import { socialConversation } from 'alemonjs';
import { account, owner, hash, type Account } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';

const day = 86400000;
const retention = 90 * day;
export type MessageQuery = Account & { from: number; until: number; scope?: 'group' | 'private' };
export async function recordMessage({ event, name, reason, hasSendAttempted, hasSendSucceeded }: EventFinishedContext, now = Date.now()) {
  if (name !== 'message.create' && name !== 'private.message.create') return;
  const e = event as unknown as Record<string, unknown>;
  if (!e.Platform || !e.BotId || e.IsBot === true || reason === 'filtered') return;
  const key = owner({ platform: String(e.Platform), botId: String(e.BotId) });
  const scope = name === 'message.create' ? 'group' : 'private';
  const destination = socialConversation(e.name === name ? e : { ...e, name });
  // A channel DM session identifies a route, not a participant.
  const user = String(e.UserId || (destination?.scope === 'direct' || scope === 'group' ? '' : e.OpenId) || '');
  const messageId = String(e.MessageId ?? '') || randomUUID();
  // Retain existing keys for ordinary conversations across upgrades.
  const distinct = destination?.scope === 'direct' || destination?.topic || (e.Platform === 'qq-bot' && destination?.scope === 'channel');
  const id = hash(key, scope, e.GuildId, e.ChannelId, user, messageId, ...(distinct ? [destination] : []));
  const data = {
    id,
    owner: key,
    platform: String(e.Platform),
    botId: String(e.BotId),
    received: now,
    scope,
    sender: user ? hash(key, user) : null,
    outcome: reason,
    reply: hasSendSucceeded ? 'success' : hasSendAttempted ? 'failed' : 'none'
  };
  await write(async () => {
    const { messageStats } = await sql();
    await messageStats.bulkCreate([data], { ignoreDuplicates: true });
  });
}
export async function recordCommand(c: CommandFinishedContext, now = Date.now()) {
  const { platform, botId, scope, app, kind, command, outcome } = c;
  const row = {
    platform,
    botId,
    scope,
    owner: owner({ platform, botId }),
    received: now,
    id: randomUUID(),
    command: JSON.stringify([app, kind, command]),
    outcome
  };
  await write(async () => {
    await (await sql()).messageStats.create(row);
  });
}
type CommandCounts = Pick<CommandFinishedContext, 'app' | 'kind' | 'command'> & {
  completed: number;
  failed: number;
  denied: number;
  invalid: number;
};
export function pruneMessages(now = Date.now()) {
  return write(async () => (await sql()).messageStats.destroy({ where: { received: { [Op.lt]: now - retention } } }));
}
export async function messageStats(q: MessageQuery) {
  const key = owner(account(q));
  const { from, until, scope } = q;
  check(
    Number.isSafeInteger(from) &&
      Number.isSafeInteger(until) &&
      from >= 0 &&
      until > from &&
      until <= 8640000000000000 &&
      until - from <= 91 * day,
    '请选择不超过 91 天的时间段'
  );
  check(scope === undefined || scope === 'private' || scope === 'group', '消息范围无效');
  const empty = () => ({ messages: 0, private: 0, group: 0, errors: 0, replied: 0, replyFailed: 0, users: 0 });
  let total = empty();
  const commands = new Map<string, CommandCounts>();
  const days = new Map<number, ReturnType<typeof empty>>();
  for (let t = Math.floor(from / day) * day; t < until; t += day) days.set(t, empty());

  const { db, messageStats: table } = await sql();
  const generator = db.getQueryInterface().queryGenerator as { quoteTable(name: ReturnType<typeof table.getTableName>): string };
  const tableName = generator.quoteTable(table.getTableName());
  const mysql = ['mysql', 'mariadb'].includes(db.getDialect());
  const date = mysql ? '(received DIV 86400000)' : '(received / 86400000)';
  const where = 'owner = :owner AND received >= :start AND received < :end' + (scope ? ' AND scope = :scope' : '');
  const metrics = `COUNT(*) AS amount, COUNT(DISTINCT sender) AS users,
    COUNT(CASE WHEN scope = 'group' THEN 1 END) AS groups_count,
    COUNT(CASE WHEN outcome = 'error' THEN 1 END) AS errors,
    COUNT(CASE WHEN reply = 'success' THEN 1 END) AS replied,
    COUNT(CASE WHEN reply = 'failed' THEN 1 END) AS reply_failed`;
  // One statement keeps totals, daily buckets and commands on the same read snapshot.
  const rows = await db.query<{
    bucket: string | number;
    label: string | null;
    outcome: string | null;
    amount: string | number;
    users: string | number;
    groups_count: string | number;
    errors: string | number;
    replied: string | number;
    reply_failed: string | number;
  }>(
    `
    SELECT -1 AS bucket, NULL AS label, NULL AS outcome, ${metrics}
    FROM ${tableName} WHERE ${where} AND command IS NULL
    UNION ALL
    SELECT ${date}, NULL, NULL, ${metrics}
    FROM ${tableName} WHERE ${where} AND command IS NULL GROUP BY 1
    UNION ALL
    SELECT -2, command, outcome, COUNT(*), 0, 0, 0, 0, 0
    FROM ${tableName} WHERE ${where} AND command IS NOT NULL GROUP BY command, outcome
  `,
    { type: QueryTypes.SELECT, replacements: { owner: key, start: Math.max(from, Date.now() - retention), end: until, scope } }
  );
  for (const row of rows) {
    const messages = Number(row.amount);
    const index = Number(row.bucket);
    if (index === -2) {
      const label = String(row.label);
      let counts = commands.get(label);
      if (!counts) {
        const [app, kind, command] = JSON.parse(label);
        counts = { app, kind, command, completed: 0, failed: 0, denied: 0, invalid: 0 };
        commands.set(label, counts);
      }
      const outcome = row.outcome;
      if (outcome === 'completed' || outcome === 'failed' || outcome === 'denied' || outcome === 'invalid') counts[outcome] += messages;
      continue;
    }
    const group = Number(row.groups_count);
    const summary = {
      messages,
      private: messages - group,
      group,
      errors: Number(row.errors),
      replied: Number(row.replied),
      replyFailed: Number(row.reply_failed),
      users: Number(row.users)
    };
    if (index === -1) total = summary;
    else days.set(index * day, summary);
  }
  return {
    ...total,
    commands: [...commands.values()].sort(
      (a, b) =>
        b.completed + b.failed - a.completed - a.failed ||
        a.app.localeCompare(b.app) ||
        a.kind.localeCompare(b.kind) ||
        a.command.localeCompare(b.command)
    ),
    trend: [...days].map(([date, b]) => ({ date, ...b }))
  };
}

export async function statisticsAccounts() {
  const rows = await (
    await sql()
  ).messageStats.findAll({
    attributes: ['platform', 'botId'],
    where: { received: { [Op.gte]: Date.now() - retention } },
    group: ['platform', 'botId'],
    order: [
      ['platform', 'ASC'],
      ['botId', 'ASC']
    ]
  });
  return rows.map(r => account(r.get()));
}

// sender already includes platform and bot identity. Exclude command detail rows.
export async function runtimeToday(now = Date.now()) {
  const { db, messageStats: table } = await sql();
  const generator = db.getQueryInterface().queryGenerator as { quoteTable(name: ReturnType<typeof table.getTableName>): string };
  const [row] = await db.query<Record<string, string | number>>(
    `SELECT COUNT(*) AS messages, COUNT(DISTINCT sender) AS users,
       COUNT(CASE WHEN reply = 'success' THEN 1 END) AS replied,
       COUNT(CASE WHEN reply = 'failed' THEN 1 END) AS failed,
       COUNT(CASE WHEN outcome = 'error' THEN 1 END) AS errors
     FROM ${generator.quoteTable(table.getTableName())}
     WHERE command IS NULL AND received >= :start AND received <= :now`,
    { type: QueryTypes.SELECT, replacements: {start: Math.floor(now / day) * day, now} }
  );
  return { messages: Number(row.messages), users: Number(row.users), replied: Number(row.replied), failed: Number(row.failed), errors: Number(row.errors) };
}
