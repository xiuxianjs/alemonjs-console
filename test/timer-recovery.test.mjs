import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('queue expiry, hot reload, compensation interruption, write contention and late receipts', async t => {
  const root = mkdtempSync(join(tmpdir(), 'console-resume-'));
  process.env.CFG_PATH = join(root, 'test.yaml');
  const { MessageDirect, ResultCode, getConfig, shutdownLogger } = await import('alemonjs');
  const { saveFlows, storedTimers } = await import('../lib/engine/workflow-store.js');
  const { timerPanel, tickFlows, stopFlows } = await import('../lib/engine/workflow.js');
  const { claimTimer, enqueueTimers, decide, ledger } = await import('../lib/engine/timer-ledger.js');
  const create = MessageDirect.create;
  let db;
  t.after(async () => {
    MessageDirect.create = create;
    stopFlows();
    db?.close();
    getConfig().dispose();
    await shutdownLogger();
    rmSync(root, { recursive: true, force: true });
  });
  const trigger = { kind: 'timer', days: [1], at: '09:15', target: { scope: 'group', targetId: '201', platform: 'onebot', botId: '101' } };
  saveFlows([
    {
      id: 'weekly',
      name: 'weekly',
      enabled: true,
      trigger,
      steps: [
        {
          kind: 'send',
          blocks: [
            { type: 'text', text: 'one' },
            { type: 'text', text: 'two', newBubble: true }
          ]
        },
        { kind: 'send', text: 'three' }
      ]
    }
  ]);
  const jobs = storedTimers(),
    job = jobs[0];
  const date = new Date('2026-01-05T09:15');
  const minute = () => +date / 60000;
  const next = () => date.setDate(date.getDate() + 7);
  const latest = () =>
    ledger(jobs, 1, false)
      .rows.filter(r => r.minute === minute())
      .sort((a, b) => b.attempt - a.attempt)[0];
  const input = r => ({ id: r.id, updated: r.updated, decision: 'retry', confirm: true });
  const sent = [];
  let mode = 'reload';
  const ok = { code: ResultCode.Ok };
  MessageDirect.create = () => ({
    async sendToTarget({ format }) {
      sent.push(JSON.stringify(format.value).match(/one|two|three/g));
      if (mode === 'reload') stopFlows();
      if (mode === 'mixed') return [ok, { code: 4000 }];
      if (mode === 'none') return [];
      if (mode === 'lock') {
        db.exec('BEGIN IMMEDIATE');
        setTimeout(() => db.exec('ROLLBACK'), 90);
        mode = 'normal';
      }
      if (mode === 'late') {
        db.exec("UPDATE runs SET expires=1 WHERE status='sending'");
        assert.equal(latest().status, 'unknown');
      }
      return [ok];
    }
  });
  enqueueTimers(jobs, minute(), 60000);
  assert.equal(latest().status, 'queued');
  db = new DatabaseSync(join(process.env.CFG_PATH + '.console', 'operations/timer-claims.sqlite'));
  db.exec("UPDATE runs SET expires=1 WHERE status='queued'");
  assert.equal(latest().eligible, true);
  assert.equal(claimTimer(job, minute()), undefined);
  next();
  await tickFlows(date);
  await tickFlows(date);
  assert.equal(sent.length, 1);
  const interrupted = latest();
  assert.equal(interrupted.status, 'interrupted');
  assert.deepEqual(interrupted.preview, { pending: [1, 2], messages: 2, estimated: false, skipped: 1 });
  const first = decide(input(interrupted), jobs, 'admin');
  db.prepare('UPDATE runs SET expires=1 WHERE id=?').run(first.id);
  const again = latest();
  assert.equal(again.eligible, true);
  assert.equal(again.preview.skipped, 1);
  assert.throws(() => first.tracker.effect('send'));
  mode = 'normal';
  const results = await Promise.allSettled([1, 2].map(() => timerPanel(input(again), true, () => 'admin')));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  for (let i = 0; i < 100 && latest().status !== 'success'; i++) await new Promise(r => setTimeout(r, 10));
  assert.equal(latest().attempt, 2);
  assert.equal(latest().status, 'success');
  assert.equal(latest().confirmed, 3);
  assert.deepEqual(sent, [['one'], ['two'], ['three']]);
  assert.equal(latest().items.filter(d => d.state === 'confirmed').length, 3);
  for (const scenario of ['none', 'mixed', 'lock', 'late']) {
    next();
    mode = scenario;
    const before = sent.length;
    await tickFlows(date);
    await tickFlows(date);
    const row = latest();
    assert.equal(sent.length - before, scenario === 'lock' ? 3 : 1);
    if (scenario === 'lock') assert.equal(row.status, 'success');
    else if (scenario === 'late') {
      assert.equal(row.status, 'interrupted');
      assert.equal(row.confirmed, 1);
      assert.equal(row.preview.skipped, 1);
    } else {
      assert.equal(row.status, 'unknown');
      assert.equal(row.eligible, false);
      assert.throws(() => decide(input(row), jobs, 'admin'));
    }
  }
});
