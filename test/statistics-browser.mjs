import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  const { recordMessage } = await import('../lib/features/statistics/messages.js');
  const day = 86400000;
  const now = Date.now();
  for (const offset of [0, 0, 6, 29, 89]) {
    await recordMessage({
      name: 'message.create', reason: 'completed',
      event: { Platform: 'onebot', BotId: '42', UserId: '9' }
    }, now - offset * day);
  }
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href,
      { data: { method: 'password', value: app.password } })).ok());
    const period = page.getByLabel('统计周期', { exact: true });
    const trend = page.getByRole('region', { name: '每日消息量 · UTC' });
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(app.url + '?viewport=' + width + '#/statistics');
      await trend.waitFor();
      for (const [days, total] of [[1, 2], [7, 3], [30, 4], [90, 5]]) {
        await period.selectOption(String(days));
        await page.waitForFunction(expected => document.querySelectorAll('[aria-labelledby="stats-trend-title"] time').length === expected, days);
        const dates = await trend.locator('time').allTextContents();
        assert.equal(dates.length, days);
        const expected = Array.from({ length: days }, (_, index) =>
          new Date(now - (days <= 7 ? days - 1 - index : index) * day).toISOString().slice(0, 10));
        assert.deepEqual(await trend.locator('time').evaluateAll(nodes => nodes.map(node => node.dateTime)), expected);
        assert.deepEqual(dates, expected.map(date => days <= 7 ? date.slice(5) : date));
        assert.equal((await trend.locator('strong').allTextContents()).reduce((n, t) => n + Number(t), 0), total);
      }
      await trend.focus();
      await page.keyboard.press('End');
      await page.waitForFunction(() => {
        const el = document.querySelector('[aria-labelledby="stats-trend-title"]');
        return el.scrollTop > 0 && el.scrollHeight - el.scrollTop <= el.clientHeight + 1;
      });
      await page.getByRole('button', { name: '用户统计', exact: true }).click();
      const users = page.getByRole('region', { name: '每日活跃用户 · UTC' });
      await users.waitFor();
      assert.equal(await users.evaluate(el => el.scrollTop), 0);
      assert.equal(await users.locator('strong').first().textContent(), '1');
      await page.route('**/api/statistics', route => route.fulfill({ status: 503, json: { message: '模拟查询失败' } }), { times: 1 });
      const scope = page.getByLabel('会话范围', { exact: true });
      await scope.selectOption('private');
      await page.getByText(/模拟查询失败/).waitFor();
      await page.getByRole('button', { name: '重试当前查询' }).click();
      await users.waitFor();
      assert.equal(await scope.inputValue(), 'private');
      assert.equal(await period.inputValue(), '90');
      assert.equal(await users.locator('strong').first().textContent(), '0');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      console.log('PASS statistics', width);
    }
  });
} finally {
  await app.close();
}
