import { after, test } from 'node:test';
import assert from 'node:assert/strict';

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const dir = mkdtempSync(join(tmpdir(), 'console-idle-'));
process.env.CFG_PATH = join(dir, 'bot.yaml');
const { getConfig, shutdownLogger } = await import('alemonjs');

const { startFlows, stopFlows } = await import('../lib/engine/workflow.js');
const { saveFlows, flows, activeFlows } = await import('../lib/engine/workflow-store.js');
after(async () => {
  stopFlows();
  getConfig().dispose();
  rmSync(dir, { recursive: true, force: true });
  await shutdownLogger();
});

test('workflow scheduling follows enabled timers, refresh, invalid files and shutdown', t => {
  const webhook = {
    id: 'msg',
    name: 'webhook',
    enabled: true,
    steps: [{ kind: 'send', text: 'hello' }],
    trigger: { kind: 'webhook', target: { scope: 'group', targetId: 'id', platform: 'test', botId: 'b' } }
  };
  const timer = {
    ...webhook,
    id: 'timer',
    trigger: {
      kind: 'timer',
      days: [(new Date().getDay() + 2) % 7],
      at: '00:00',
      target: { scope: 'group', targetId: 'id', platform: 'test', botId: 'b' }
    }
  };
  const off = { ...timer, enabled: false };
  const pending = new Set();
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    const handle = { fn, ms, unref() {} };
    pending.add(handle);
    return handle;
  });
  t.mock.method(globalThis, 'clearTimeout', handle => pending.delete(handle));
  startFlows();
  assert.equal(pending.size, 0);
  saveFlows([off, webhook]);
  assert.equal(pending.size, 0);
  assert.equal(activeFlows('webhook').length, 1);
  assert.equal(activeFlows('join').length, 0);
  saveFlows([timer]);
  assert.equal(pending.size, 1);
  assert.equal(activeFlows('webhook').length, 0);
  const [first] = pending;
  assert(first.ms > 0 && first.ms <= 60000);
  flows(true);
  assert(pending.has(first));
  pending.delete(first);
  first.fn();
  assert.equal(pending.size, 1);
  saveFlows([off]);
  assert.equal(pending.size, 0);
  saveFlows([timer]);
  assert.equal(pending.size, 1);
  writeFileSync(process.env.CFG_PATH + '.console/workflows.json', 'invalid');
  assert.throws(() => flows(true), /已暂停/);
  assert.throws(() => saveFlows([timer]));
  writeFileSync(process.env.CFG_PATH + '.console/workflows.json', JSON.stringify({ version: 1, flows: [] }));
  assert.equal(pending.size, 0);
  saveFlows([timer]);
  stopFlows();
  assert.equal(pending.size, 0);
  saveFlows([webhook, timer]);
  assert.equal(pending.size, 0);
});
