import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cwd = process.cwd();
const dir = await mkdtemp(join(tmpdir(), 'ac-stats-'));
process.chdir(dir);
const { getConfig, shutdownLogger } = await import('alemonjs');
const { sql, close } = await import('../lib/infrastructure/sql.js');
const { owner, hash } = await import('../lib/infrastructure/storage.js');
const { messageStats } = await import('../lib/features/statistics/messages.js');
try {
  const account = { platform: 'onebot', botId: 'stats-benchmark' };
  const key = owner(account);
  const { messageStats: table, db } = await sql();
  const day = 86400000,
    from = Math.floor(Date.now() / day) * day - 89 * day;
  const users = Array.from({ length: 10000 }, (_, i) => hash(key, i));
  await db.transaction(async transaction => {
    for (let i = 0; i < 90000; i += 250) {
      await table.bulkCreate(
        Array.from({ length: 250 }, (_, j) => {
          const n = i + j;
          return {
            ...account,
            owner: key,
            id: hash(key, 'message', n),
            received: from + Math.floor(n / 1000) * day,
            scope: n % 2 ? 'group' : 'private',
            sender: users[n % users.length],
            outcome: 'completed',
            reply: 'success'
          };
        }),
        { transaction }
      );
    }
  });
  for (const days of [7, 90]) {
    const samples = [];
    for (let iteration = 0; iteration < 5; iteration++) {
      let queries = 0;
      db.addHook('beforeQuery', 'count', () => {
        queries++;
      });
      const start = performance.now();
      const result = await messageStats({ ...account, from, until: from + days * day });
      const ms = Math.round(performance.now() - start);
      db.removeHook('beforeQuery', 'count');
      assert.equal(queries, 1, 'aggregate statistics must use a single read snapshot');
      assert.equal(result.users, Math.min(days * 1000, 10000));
      assert.equal(result.messages, days * 1000);
      assert.equal(result.group, days * 500);
      assert.equal(result.replied, days * 1000);
      assert.equal(result.trend.length, days);
      assert.ok(result.trend.every(d => d.users === 1000));
      samples.push(ms);
    }
    samples.sort((a, b) => a - b);
    console.log('benchmark', { days, queries: 1, medianMs: samples[2], minMs: samples[0], maxMs: samples[4], messages: days * 1000 });
  }
} finally {
  await close();
  getConfig().dispose?.();
  await shutdownLogger();
  process.chdir(cwd);
  await rm(dir, { recursive: true, force: true });
}
