import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
test('timer recovery fences expired owners and atomically limits manual dispatch', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'recovery-'));
  process.env.CFG_PATH = join(dir, 'cfg.yaml');
  const home = process.env.CFG_PATH + '.console';
  mkdirSync(home);
  const trigger = { kind: 'timer', days: [1], at: '09:15', target: { scope: 'group', targetId: 'id', platform: 'test', botId: 'b' } };
  const flow = { id: 'first', name: 'first', enabled: true, trigger, steps: [{ kind: 'call', action: 'fixture:mark', input: 'ok' }] };
  writeFileSync(join(home, 'workflows.json'), JSON.stringify({ version: 1, flows: [flow] }));
  const { getConfig, shutdownLogger } = await import('alemonjs');
  t.after(async () => {
    getConfig().dispose();
    await shutdownLogger();
    rmSync(dir, { recursive: true, force: true });
  });
  const { storedTimers } = await import('../lib/engine/workflow-store.js');
  const { ledger, claimTimer, decide } = await import('../lib/engine/timer-ledger.js');
  const jobs = storedTimers(),
    job = jobs[0];
  let minute = Math.floor(new Date('2026-01-05T09:15').getTime() / 60000);
  const next = () => claimTimer(job, minute++);
  const row = id => ledger(jobs, 1, false).rows.find(r => r.id === id);
  const request = id => ({ id, updated: row(id).updated, decision: 'retry', confirm: true });
  const original = next();
  const db = new DatabaseSync(join(home, 'operations/timer-claims.sqlite'));
  db.prepare('UPDATE runs SET expires=1 WHERE id=?').run(original.id);
  db.prepare('INSERT INTO claims(minute,job) VALUES(?,?)').run(minute++, 'legacy');
  db.close();
  assert.equal(row(original.id).status, 'interrupted');
  assert.throws(() => original.effect('send'));
  assert.equal(ledger(jobs, 1, true).rows.find(r => r.job === 'legacy').eligible, false);
  for (const kind of ['send', 'partial', 'call']) {
    const tr = next();
    tr.effect(kind === 'call' ? 'call' : 'send');
    if (kind === 'partial') tr.receipt(0, true);
    tr.finish('failed');
    assert.equal(row(tr.id).status, kind === 'partial' ? 'failed' : 'unknown');
    const req = request(tr.id);
    assert.throws(() => decide(req, jobs, 'admin'));
    decide({ ...req, decision: 'review' }, [], 'admin');
    assert.throws(() => decide(req, jobs, 'admin'));
  }
  const req = request(original.id);
  assert.throws(() => decide({ ...req, confirm: false }, jobs, 'admin'));
  assert.throws(() => decide({ ...req, updated: 1 }, jobs, 'admin'));
  assert.throws(() => decide(req, [{ ...job, name: 'changed' }], 'admin'));
  const code = `
 import {timerPanel} from './lib/engine/workflow.js';
 import {ChildrenApp,getConfig,shutdownLogger} from 'alemonjs';
 import {appendFileSync} from 'node:fs';
 const app=new ChildrenApp('fixture');
 app.register({consoleActions:{mark:{title:'mark',example:'ok',run(){appendFileSync(process.env.MARK,'x');return 'ok'}}}});
 app.on();
 try{await timerPanel(JSON.parse(process.env.REQ),true,()=> 'admin');await new Promise(r=>setTimeout(r,120));}
 catch(e){if(!String(e).includes('记录已变化'))throw e}
 finally{app.un();getConfig().dispose();await shutdownLogger()}`;
  const mark = join(dir, 'calls');
  await Promise.all(
    [1, 2].map(() =>
      promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], {
        env: { ...process.env, REQ: JSON.stringify(req), MARK: mark },
        timeout: 15000
      })
    )
  );
  const retries = ledger(jobs, 1, false).rows.filter(r => r.attempt === 1);
  assert.equal(retries.length, 1);
  assert.equal(retries[0].status, 'success');
  assert.equal((await import('node:fs')).readFileSync(mark, 'utf8'), 'x');
  assert.throws(() => decide(req, jobs, 'admin'));
});
