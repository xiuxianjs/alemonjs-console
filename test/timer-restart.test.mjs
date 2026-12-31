import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('timer claims survive process exit and competing schedulers; storage errors fail closed', async t => {
  const root = mkdtempSync(join(tmpdir(), 'console-process-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const prepare = name => {
    const path = join(root, name + '.yaml');
    mkdirSync(path + '.console');
    const trigger = { kind: 'timer', days: [1, 2], at: '09:15', target: { scope: 'group', targetId: 'id', platform: 'test', botId: 'b' } };
    const flows = ['first', 'second'].map(id => ({
      id,
      name: id,
      enabled: true,
      trigger,
      steps: [{ kind: 'call', action: 'fixture:mark', input: id }]
    }));
    writeFileSync(path + '.console/workflows.json', JSON.stringify({ version: 1, flows }));
    return path;
  };
  const run = async (path, date = '2026-01-05T09:15', crash = false) => {
    const code = `
      import {tickFlows,recentFlows} from '${new URL('../lib/engine/workflow.js', import.meta.url).href}';
      import {ChildrenApp,getConfig,shutdownLogger} from '${import.meta.resolve('alemonjs')}';
      const calls=[];
      const app=new ChildrenApp('fixture');
      app.register({consoleActions:{mark:{title:'mark',example:'ok',run(input){if(process.env.FAIL_AFTER_CLAIM==='1')process.exit(77);calls.push(input);return 'ok'}}}});
      app.on();
      try {
        await tickFlows(new Date(process.env.AT));
        if (recentFlows().some(r=>r.status!=='success')) throw Error('Unexpected failure');
        console.log('CLAIMED='+JSON.stringify(calls));
      } finally { app.un(); getConfig().dispose(); await shutdownLogger(); }
    `;
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], {
      cwd: root,
      env: { ...process.env, CFG_PATH: path, AT: date, FAIL_AFTER_CLAIM: crash ? '1' : '0' },
      timeout: 20000
    });
    return JSON.parse(stdout.match(/CLAIMED=(.*)/)[1]);
  };
  const file = prepare('main');
  assert.deepEqual(await run(file, '2026-01-05T09:14'), []);
  assert(!existsSync(file + '.console/operations'));
  const results = await Promise.all([run(file), run(file), run(file)]);
  assert.deepEqual(results.flat().sort(), ['first', 'second']);
  assert.deepEqual(await run(file), []);
  assert.deepEqual((await run(file, '2026-01-06T09:15')).sort(), ['first', 'second']);
  assert.deepEqual((await run(prepare('other'))).sort(), ['first', 'second']);
  const interrupted = prepare('interrupted');
  await assert.rejects(run(interrupted, undefined, true), { code: 77 });
  assert.deepEqual(await run(interrupted), ['second'], 'the process exited before starting the second job');
  assert.deepEqual(await run(interrupted), []);
  const broken = prepare('broken');
  writeFileSync(broken + '.console/operations', 'blocked');
  await assert.rejects(run(broken), /EEXIST|ENOTDIR/);
});

test('reload, full slots, stale schedules and clock rollback do not consume unrelated work', async t => {
  const root = mkdtempSync(join(tmpdir(), 'timer-review-'));
  process.env.CFG_PATH = join(root, 'review.yaml');
  const { ChildrenApp, shutdownLogger, getConfig } = await import('alemonjs');
  const { tickFlows, runHook, stopFlows } = await import('../lib/engine/workflow.js');
  const { saveFlows } = await import('../lib/engine/workflow-store.js');
  const target = { scope: 'group', targetId: 'id', platform: 'test', botId: 'b' };
  const timer = id => ({
    id,
    name: id,
    enabled: true,
    trigger: { kind: 'timer', days: [1], at: '09:15', target },
    steps: [{ kind: 'call', action: 'review:mark', input: id }]
  });
  const app = new ChildrenApp('review');
  const calls = [];
  app.register({
    consoleActions: {
      mark: {
        title: 'mark',
        example: 'ok',
        run(input) {
          if (input === 'hold') return new Promise(resolve => setTimeout(() => resolve('ok'), 180));
          calls.push(input);
          if (input === 'reload') stopFlows();
          return 'ok';
        }
      }
    }
  });
  app.on();
  t.after(async () => {
    stopFlows();
    app.un();
    getConfig().dispose();
    await shutdownLogger();
    rmSync(root, { recursive: true, force: true });
  });
  const date = new Date('2026-01-05T09:15');
  saveFlows([timer('reload'), timer('following')]);
  await tickFlows(date);
  assert.deepEqual(calls, ['reload']);
  await tickFlows(date);
  assert.deepEqual(calls, ['reload', 'following']);
  const hold = { ...timer('hold'), trigger: { kind: 'webhook', target } };
  saveFlows([timer('free'), timer('disabled')]);
  for (let i = 0; i < 8; i++) runHook(hold, {});
  const queued = tickFlows(date);
  setTimeout(() => writeFileSync(process.env.CFG_PATH + '.console/workflows.json', JSON.stringify({ version: 1, flows: [timer('free')] })), 60);
  await queued;
  assert.deepEqual(calls, ['reload', 'following', 'free']);
  await tickFlows(new Date('2026-01-19T09:15'));
  await assert.rejects(tickFlows(date), /保留范围/);
  assert.deepEqual(calls, ['reload', 'following', 'free', 'free']);
});
