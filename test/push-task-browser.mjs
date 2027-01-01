import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  app.fixture.batch = {
    rows: Array.from({ length: 31 }, (_, i) => ({
      id: String(100 + i),
      name: ['阿宁', '白露', '小飞', '江南', '周远', '木木', '小林', '晚风'][i] || '联系人' + i
    })),
    partial: false
  };
  await withChrome(async page => {
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      let text = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async source => {
            text = source;
          },
          readText: async () => text
        }
      });
    });
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, { data: { method: 'password', value: app.password } })).ok());
    await page.goto(app.url);
    const button = name => page.getByRole('button', { name, exact: true });
    const showActions = async () => {
      const trigger = page.locator('.contact-menu-trigger');
      await trigger.waitFor();
      if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
    };
    const nav = name => page.locator('nav .links').getByText(name, { exact: true }).click();
    const snap = async name => {
      if (process.env.PUSH_CAPTURE) await page.screenshot({ path: process.env.PUSH_CAPTURE + '/' + name + '.png' });
    };
    await nav('联系人');
    await showActions();
    await button('刷新列表').click();
    await page.locator('.contact-entry').first().waitFor();
    await nav('消息推送');
    await button('新建推送').click();
    await button('多选').click();
    await page.getByLabel('选择 阿宁', { exact: true }).check();
    await page.getByLabel('选择 白露', { exact: true }).check();
    await button('批量推送（2）').click();
    const name = page.getByLabel('任务名称', { exact: true });
    const body = page.getByLabel('推送正文', { exact: true });
    await name.fill('每周活动提醒');
    await body.fill('周六晚八点，记得来参加本周的活动！');
    await button('定时与重试').click();
    await page.locator('input[type=datetime-local]').fill('2099-04-04T20:00');
    await page.getByLabel('重复周期').selectOption('7');
    await page.getByLabel('总发送次数').fill('6');
    await button('保存草稿').click();
    await button('草稿已保存').waitFor();
    await page.reload();
    await button('草稿').click();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).click();
    await button('草稿已保存').waitFor();
    assert.equal(await body.inputValue(), '周六晚八点，记得来参加本周的活动！');
    assert.equal(await page.getByLabel('重复周期').inputValue(), '7');
    await snap('writing');
    await page.setViewportSize({ width: 375, height: 740 });
    await snap('writing-mobile');
    await button('确认周期推送（6 次）').click();
    await button('创建周期计划').click();
    await page.getByLabel('查看周期回执').waitFor();
    await snap('receipt-mobile');
    await button('返回任务列表').click();
    await button('计划中').click();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).waitFor();
    await snap('plans-mobile');
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).click();
    await page.getByLabel('查看周期回执').selectOption({ index: 1 });
    await page
      .locator('.client-push')
      .getByText(/04\/11|4\/11/)
      .first()
      .waitFor();
    await snap('receipt');
    await button('停止周期计划').click();
    await button('停止计划').click();
    await page.getByText('已取消 12 个待发目标').waitFor();
    await button('已结束').click();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).waitFor();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).click();
    await button('复用正文新建任务').click();
    await page.locator('.push-person').first().click();
    assert.equal(await body.inputValue(), '周六晚八点，记得来参加本周的活动！');
    await button('定时与重试').click();
    assert.equal(await page.locator('input[type=datetime-local]').inputValue(), '');
    assert.equal(await page.getByLabel('重复周期').inputValue(), '0');
    assert.equal(await page.getByText('核对推送对象（2）').count(), 0);
    assert.equal(app.fixture.sends.length, 0);
    assert.deepEqual(errors, []);
    console.log('PASS save, restore, schedule, mobile, plan receipts, cancel');
  });
} finally {
  await app.close();
}
