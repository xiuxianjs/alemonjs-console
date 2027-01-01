import { selectRobot } from './select-robot.mjs';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { instance } from './instance.mjs';

const app = await instance(true);
const robotKey = JSON.stringify(['onebot','101']);
app.fixture.bots.push({...app.fixture.bots[0], BotId:'101', key:robotKey});
let browser;
try {
  const dir = process.env.CFG_PATH + '.console';
  mkdirSync(dir, { recursive: true });
  const { cacheImported, defaults } = await import('../lib/features/groups/rules.js');
  cacheImported({ platform: 'onebot', botId: '101', groupId: '201' }, { ...defaults, welcome: 'private welcome', verify: true, leave: 'private departure' });
  const seed = (file, ...rules) => writeFileSync(join(dir, file), JSON.stringify({ version: 1, rules }));
  seed('rules.json', { trigger: '/旧指令', aliases: [], enabled: true, text: '旧版', image: '', help: false, automatic: false });
  seed(
    'event-replies.json',
    ...['message.create', 'member.add', 'member.remove'].map(event => ({
      event,
      enabled: true,
      forward: true,
      blocks: [{ type: 'text', text: '欢迎' }]
    }))
  );
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1366, height: 840 } });
  page.setDefaultTimeout(10000);
  const login = await page.request.post(new URL('/api/console/auth-login', app.url).href, {
    data: { method: 'password', value: app.password }
  });
  assert(login.ok());
  await page.goto(app.url);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  for (const [label, file] of [
    ['自定义指令', 'rules.json'],
    ['事件响应', 'event-replies.json']
  ]) {
    await page.locator('nav .links').getByText(label, { exact: true }).click();
    await click('识别并迁移');
    const record = page.locator('button.detail-trigger').filter({ hasText: '迁移记录' });
    await record.filter({ hasText: '旧副本已保留' }).waitFor();
    assert(existsSync(join(dir, file)));
    if (label === '事件响应') continue;
    await page.reload();
    await record.click();
    await click('删除旧副本');
    await click('确认删除旧副本');
    await page.keyboard.press('Escape');
    await page.locator('button.detail-trigger').filter({ hasText: '旧副本已移除' }).waitFor();
    assert(!existsSync(join(dir, file)));
    assert(existsSync(join(dir, 'operations', 'commands', file)));
    await page.getByText('/旧指令', { exact: true }).first().waitFor();
  }
  await page
    .getByText(/可能收到两份回复/)
    .first()
    .waitFor();
  await page.getByText(/可能重复欢迎/).waitFor();
  await page.getByText(/入群回复和验证提示/).waitFor();
  await page.getByText(/可能重复通知/).waitFor();
  assert(!/private welcome|private departure/.test(await page.locator('body').innerText()));
  await click('编辑群聊消息');
  const dialog = page.getByRole('dialog').last();
  await dialog.getByText(/可能收到两份回复/).waitFor();
  await dialog.getByText('阻止传递', { exact: true }).click();
  await dialog.getByText(/无法执行/).waitFor();
  await dialog.getByText(/验证答案无法处理/).waitFor();
  await click('保存响应');
  await dialog.waitFor({ state: 'hidden' });
  await page
    .getByText(/无法执行/)
    .first()
    .waitFor();
  await selectRobot(page,robotKey);
  await click('按群诊断');
  for (const [label, value] of [
    ['群或服务器 ID', '201']
  ])
    await dialog.getByLabel(label, { exact: true }).fill(value);
  await click('检查冲突');
  await dialog
    .getByText(/群消息被拦截/)
    .first()
    .waitFor();
  await page.reload();
  const { saveFlows, storedTimers } = await import('../lib/engine/workflow-store.js');
  const { claimTimer } = await import('../lib/engine/timer-ledger.js');
  const trigger = { kind: 'timer', days: [1], at: '09:15', target: { scope: 'group', targetId: '201', platform: 'onebot', botId: '101' } };
  saveFlows([{ id: 'fixture', name: 'fixture', enabled: true, trigger, steps: [{ kind: 'call', action: 'fixture:missing', input: 'ok' }] }]);
  claimTimer(storedTimers()[0], Math.floor(new Date('2026-01-05T09:15').getTime() / 60000)).finish('failed');
  await page.locator('nav .links').getByText('自动化工作流', { exact: true }).click();
  await click('定时执行台账');
  await click('补执行一次');
  await click('确认补执行');
  await dialog.getByText(/fixture · 人工补执行/).waitFor();
  await click('刷新台账');
  await dialog.getByText(/第 1 次补偿/).waitFor();
  await dialog
    .getByText(/恢复步骤 1/)
    .first()
    .waitFor();
  assert.equal(await page.getByRole('button', { name: '补执行一次', exact: true }).count(), 1);
  await click('标记已核对');
  await click('确认核对');
  await dialog.getByText(/已核对，未发送消息/).waitFor();
  assert.equal(await page.getByRole('button', { name: '补执行一次', exact: true }).count(), 0);
  console.log('passed manual command/event migration, reload, deletion, retention and command/group conflict warnings');
} finally {
  await browser?.close();
  await app.close();
}
