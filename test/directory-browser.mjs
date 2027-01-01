import { checkpoint } from './surface-review.mjs';
import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
try {
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    const login = await page.request.post(new URL('/api/console/auth-login', app.url).href, {
      data: { method: 'password', value: app.password }
    });
    assert.ok(login.ok());
    await page.route('**/api/state', async route => {
      const response = await route.fetch();
      const json = await response.json();
      json.data.commands = Array.from({ length: 17 }, (_, i) => ({
        id: 'demo' + i, trigger: '/demo' + i, app: i === 16 ? 'beta' : 'alpha', kind: '精确'
      }));
      json.data.rules = ['private', 'channel'].map(scope => ({
        trigger: '/' + scope, enabled: true, text: 'OK', aliases: [], permission: { scope }
      }));
      await route.fulfill({ response, json });
    });
    await page.goto(app.url + '#/commands');
    const entry = name => page.locator('nav .links').getByText(name, { exact: true }).click();
    const choose = name => page.locator('.directory-options').getByText(name, { exact: true }).click();
    const button = name => page.getByRole('button', { name, exact: true });
    await choose('仅群聊与频道');
    await page.getByText('/channel', { exact: true }).waitFor();
    await checkpoint(page, 19, '指令范围筛选');
    assert.equal(await page.getByText('/private', { exact: true }).count(), 0);
    await button('＋ 新增指令').click();
    await page.getByRole('dialog').waitFor();
    await checkpoint(page, 32, '新增指令');
    await page.keyboard.press('Escape');
    await entry('应用指令');
    await page.getByText('/demo16',{exact:true}).scrollIntoViewIfNeeded();
    assert.equal(await page.locator('.app-command').count(),17);
    await page.getByText('/demo16', { exact: true }).waitFor();
    await choose('alpha');
    await page.getByText('/demo0', { exact: true }).waitFor();
    await checkpoint(page, 20, '应用指令');
    await choose('beta');
    await page.getByText('/demo16', { exact: true }).waitFor();
    await entry('事件响应');
    await choose('成员变动');
    await button('编辑群成员加入').click();
    await page.getByRole('dialog').waitFor();
    await checkpoint(page, 21, '编辑事件响应');
    await page.keyboard.press('Escape');
    await page.getByRole('switch', { name: '仅已启用' }).click();
    await button('重置筛选').click();
    await button('编辑群聊消息').waitFor();
    await entry('数据分析');
    for (const name of ['用户统计', '指令统计', '消息统计']) {
      await button(name).click();
      await page.locator('main h2').filter({ hasText: name }).first().waitFor();
      await checkpoint(page, 25, '统计分类');
    }
    await entry('自动化工作流');
    await button('＋ 定时任务').click();
    await checkpoint(page, 22, '定时工作流');
    // A slow read must not lock the dialog or reopen it after dismissal.
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/timer-ledger', async route => {
      await gate;
      await route.continue();
    }, {times: 1});
    const ledger = page.getByRole('dialog', {name:'定时执行台账'});
    const loaded = page.waitForResponse('**/api/timer-ledger');
    try {
      await Promise.all([page.waitForRequest('**/api/timer-ledger'), button('定时执行台账').click()]);
      await ledger.waitFor();
      await checkpoint(page, 23, '执行台账');
      await page.keyboard.press('Escape');
      await ledger.waitFor({state:'detached'});
    } finally {
      release();
    }
    await loaded;
    assert.equal(await ledger.count(),0);
    await button('＋ Webhook').click();
    await checkpoint(page, 33, 'Webhook 工作流');
    console.log('PASS command scopes, application pagination and filters, event editing, analytics tabs, workflow tools');
  });
} finally {
  await app.close();
}
