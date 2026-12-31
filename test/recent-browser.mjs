import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
try {
  const { remember, flush } = await import('../lib/app/lifecycle.js');
  for (let i = 0; i < 24; i++) {
    const id = String(7000 + i);
    remember({ platform: 'onebot', botId: '42' }, 'user', id, '测试会话' + id, '', '', { scope: 'user', id });
  }
  await flush();
  await withChrome(async page => {
    page.setDefaultTimeout(6000);
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href,
      { data: { method: 'password', value: app.password } })).ok());
    const back = page.getByRole('button', { name: '返回运营控制台', exact: true });
    const search = page.getByPlaceholder('搜索名称、备注或 ID', { exact: true });
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(app.url + '?w=' + width + '#/chat');
      await back.click();
      await search.fill('测试会话');
      const buttons = page.getByRole('button', { name: /^打开聊天 · 测试会话/ });
      await buttons.nth(23).waitFor();
      const target = buttons.last();
      const label = await target.getAttribute('aria-label');
      await target.focus();
      await page.keyboard.press('Enter');
      await back.waitFor();
      assert.ok(await page.locator('h2[tabindex="-1"]').evaluateAll(nodes => nodes.includes(document.activeElement)));
      await back.focus();
      await page.keyboard.press('Enter');
      await target.waitFor();
      assert.equal(await search.inputValue(), '测试会话');
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), label);
      assert.ok(await target.evaluate(el => {
        const box = el.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth;
      }));
      if (width === 1366) {
        await page.keyboard.press('Enter');
        await page.getByRole('button', { name: '会话快捷操作' }).click();
        await page.getByRole('button', { name: '选择会话', exact: true }).click();
        await target.waitFor();
        assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), label);
      }
      console.log('PASS recent return', width);
    }
  });
} finally {
  await app.close();
}
