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
    await page.route('**/api/statistics', async route => {
      const response = await route.fetch();
      const json = await response.json();
      if (json.data?.accounts) json.data.accounts = [{ platform: 'onebot', botId: '42' }];
      else json.data = {commands: Array.from({length: 400}, (_, i) => ({
        command: '/sample-' + i, kind:'exact', app:'catalog', completed:400-i, failed:0, denied:0, invalid:0
      })), trend:[], users:0, messages:0};
      await route.fulfill({response,json});
    });
    await page.goto(app.url + '#/statistics');
    await page.getByRole('button',{name:'指令统计',exact:true}).click();
    const first = page.getByText('/sample-0',{exact:true});
    await first.waitFor();
    const getPane = () => first.evaluateHandle(el => {
      while (el && !/auto|scroll/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
      return el || document.scrollingElement;
    });
    for (const width of [1366, 375]) {
      await page.setViewportSize({ width, height: 800 });
      const pane = await getPane();
      const position = () => pane.evaluate(el => el.scrollTop);
      await pane.evaluate(el => { el.scrollTop = 0; });
      await first.waitFor();
      await page.mouse.move(width * 0.75, 500);
      for (const delta of [240, -240]) {
        for (let i = 0; i < 14; i++) {
          const start = await position();
          await page.mouse.wheel(0, delta);
          await page.waitForTimeout(100);
          const end = await position();
          assert.ok(Math.abs(end - Math.max(0, start + delta)) < 3, `width ${width}, scroll ${start} → ${end}, wheel ${delta}`);
        }
      }
      assert.equal(await position(), 0);
      console.log('PASS', width, 'command statistics scroll down and up');
    }
  });
} finally {
  await app.close();
}
