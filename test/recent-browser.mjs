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
    const back = page.getByRole('button', { name: '返回会话列表', exact: true });
    const search = page.getByRole('searchbox', { name: '搜索会话', exact: true });
    for (const width of [320, 1366]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(app.url + '?w=' + width + '#/chat');
      if (width === 320) await back.click();
      await search.fill('测试会话');
      await page.keyboard.press('Escape');
      const buttons = page.locator('.chat-room').filter({ hasText: '测试会话' });
      await buttons.nth(23).waitFor();
      const target = buttons.last();
      const label = await target.locator('b').textContent();
      await target.focus();
      await page.keyboard.press('Enter');
      await page.locator('.chat-title').filter({hasText:label}).waitFor();
      await page.waitForFunction(() => document.activeElement.matches('.chat-title'));
      if (width === 320) {
        await back.focus();
        await page.keyboard.press('Enter');
      } else {
        // Desktop keeps the list beside the thread.
        await target.focus();
      }
      await target.waitFor();
      assert.equal(await search.inputValue(), '测试会话');
      assert.equal(await target.getAttribute('aria-pressed'), 'true');
      assert.ok(await target.evaluate(el => el === document.activeElement));
      assert.ok(await target.evaluate(el => {
        const box = el.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= innerHeight && box.right <= innerWidth;
      }));
      if (width === 320) {
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.activeElement.matches('.chat-title'));
      }
      console.log('PASS recent return', width);
    }
  });
} finally {
  await app.close();
}
