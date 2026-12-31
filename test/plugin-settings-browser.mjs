import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, { data: { method: 'password', value: app.password } })).ok());
    await page.goto(app.url);
    await page.locator('nav .links').getByText('插件配置', { exact: true }).click();
    const button = name => page.getByRole('button', { name, exact: true });
    const interval = page.getByLabel('同步间隔（秒）');
    const recent = page.getByRole('switch', { name: '最近会话' });
    await button('恢复默认值').click();
    assert.equal(await recent.getAttribute('aria-checked'), 'false');
    await button('撤销修改').click();
    assert.equal(await recent.getAttribute('aria-checked'), 'true');
    await interval.fill('180');
    await button('添加账号').click();
    await page.getByLabel('平台1').fill('icqq');
    await page.getByLabel('机器人 ID1').fill('001');
    await button('保存配置 · 2').click();
    await button('确认保存').click();
    await page.getByText(/已保存，请重载插件/).waitFor();
    await page.reload();
    assert.equal(await interval.inputValue(), '180');
    assert.equal(await page.getByLabel('机器人 ID1').inputValue(), '001');
    for (const width of [390, 1280]) {
      await page.setViewportSize({width, height: 800});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.deepEqual(errors, []);
    console.log('PASS settings');
  });
} finally {
  await app.close();
}
