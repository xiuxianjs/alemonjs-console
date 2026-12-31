import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
try {
  const { authenticate } = await import(new URL('./application/runtime/console/auth.js', import.meta.resolve('alemonjs')));
  const roles = input => authenticate('auth-roles', 'Bearer ' + app.token, input);
  const name = 'content-reader';
  const access = [{ app: 'alemonjs-console', actions: ['view.assets', 'view.app-commands'] }];
  const initial = await roles({});
  const assigned = await roles({ op: 'role', name, revision: initial.revision, access });
  const role = assigned.roles.find(r => r.name === name).id;
  let { revision } = await roles({ op: 'account', revision: assigned.revision, name, password: app.password, enabled: true, role });
  for (const [width, route, label] of [[320, 'assets', '暂无可查看的素材。'], [1366, 'app-commands', '/example']]) {
    await withChrome(async page => {
      page.setDefaultTimeout(6000);
      assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href,
        { data: { method: 'member', name, value: app.password } })).ok());
      await page.setViewportSize({ width, height: 760 });
      await page.route('**/api/state', async route => {
        const response = await route.fetch();
        const json = await response.json();
        if (json.data) json.data.commands = [{ id: 'example', app: 'demo', trigger: '/example', kind: '精确' }];
        await route.fulfill({ response, json });
      });
      await page.goto(app.url + '#/' + route);
      await page.getByText(label, { exact: true }).first().waitFor();
      assert.equal(await page.getByText(/上传图片|配置权限/).count(), 0);
      const changed = await roles({ op: 'role', revision, id: role, name, access: [{ app: 'alemonjs-console', actions: ['view.statistics'] }] });
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.getByText(/会话已结束/).first().waitFor();
      assert.equal(await page.getByText(label, { exact: true }).count(), 0);
      const restored = await roles({ op: 'role', revision: changed.revision, id: role, name, access });
      revision = restored.revision;
      console.log('PASS read-only and revoke', route);
    });
  }
} finally {
  await app.close();
}
