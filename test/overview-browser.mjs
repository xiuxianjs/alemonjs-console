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
    ['push.history', '消息推送', 'push-history']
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
        const overview = page.locator('.overview-body');
        await overview.waitFor({state: 'attached'});
        assert.equal(await overview.locator('.quick-actions, .client-shortcuts').count(), 0);
        if (width === 320) await page.locator('nav .menu').click();
        const links = page.locator(width === 320 ? '.mobile-navigation' : 'nav');
        const target = links.getByRole('button', {name: label, exact: true});
        await target.waitFor();
        assert.deepEqual(await links.locator('[data-route]:not([aria-current])').evaluateAll(
          nodes => nodes.map(node => node.getAttribute('aria-label'))), [label]);
        await target.press('Enter');
        await page.waitForURL('**/#/' + route);
        await overview.waitFor({state: 'detached'});
        await page.goBack();
        await page.waitForURL('**/#/overview');
        await overview.waitFor({state: 'attached'});
      }
      console.log('PASS overview', route);
    });
  }
} finally {
  await app.close();
}
