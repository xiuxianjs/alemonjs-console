import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
try {
  const { authenticate } = await import(new URL('./application/runtime/console/auth.js', import.meta.resolve('alemonjs')));
  const roles = input => authenticate('auth-roles', 'Bearer ' + app.token, input);
  let { revision } = await roles({});
  for (const [action, label, route] of [
    ['view.statistics', '数据分析', 'statistics'],
    ['view.requests', '联系人', 'requests'],
    ['push.history', '推送记录', 'push-history']
  ]) {
    const name = 'reader-' + route;
    const assigned = await roles({ op: 'role', name, revision, access: [{ app: 'alemonjs-console', actions: [action] }] });
    const role = assigned.roles.find(r => r.name === name).id;
    const account = await roles({ op: 'account', revision: assigned.revision, name, password: app.password, enabled: true, role });
    revision = account.revision;
    await withChrome(async page => {
      page.setDefaultTimeout(5000);
      const login = await page.request.post(new URL('/api/console/auth-login', app.url).href,
        { data: { method: 'member', name, value: app.password } });
      assert.ok(login.ok());
      for (const width of [320, 1366]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(app.url + '#/overview');
        const buttons = page.locator('.quick-actions button');
        await buttons.first().waitFor();
        assert.deepEqual((await buttons.allTextContents()).map(t => t.trim()), [label]);
        assert.ok(await buttons.first().evaluate(el => el.getBoundingClientRect().right <= innerWidth));
        await buttons.first().focus();
        await page.keyboard.press('Enter');
        await page.waitForURL('**/#/' + route);
        await buttons.first().waitFor({ state: "detached" });
        await page.waitForFunction(() => document.readyState === 'complete');
        await page.evaluate(() => history.back());
        await page.waitForURL("**/#/overview");
        await buttons.first().waitFor().catch(async err => {
          console.log(route,width,page.url(),await page.locator('body').innerText().then(t=>t.slice(0,140)));
          throw err;
        });
      }
      console.log('PASS overview', route);
    });
  }
} finally {
  await app.close();
}
