import { instance } from './instance.mjs';
import {withChrome} from './chrome.mjs';
import assert from 'node:assert/strict';
const app = await instance(true);

try {
  const { authenticate } = await import(new URL('./application/runtime/console/auth.js', import.meta.resolve('alemonjs')));
  const auth = (body) => authenticate('auth-roles', 'Bearer ' + app.token, body);
  let v = await auth({});
  const roles = {
    viewer: [],
    sender: ['view.push', 'push.createPush'],
    exporter: ['view.commands', 'rules-export'],
    auditor: ['view.commands', 'view.events', 'view.workflows', 'view.assets', 'view.push', 'view.app-commands', 'view.moderation']
  };
  for (const [name, actions] of Object.entries(roles)) {
    v = await auth({ op: 'role', revision: v.revision, name, access: [{ app: 'alemonjs-console', actions }] });
    v = await auth({
      op: 'account',
      revision: v.revision,
      name,
      password: app.password,
      enabled: true,
      role: v.roles.find((r) => r.name === name).id
    });
  }
  assert.equal(await withChrome(page=>verify(page,app.password,app.url)), 'permissions passed');
  console.log('permissions passed');
} finally {
  await app.close();
}
async function verify(page, password, url) {
  const errors = [];
  page.on('response', (res) => {
    if (res.url().startsWith(url + 'api/') && res.status() === 403) errors.push(res.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  const nav = page.locator('nav .links');
  const main = page.locator('main');
  for (const [name, count] of [
    ['viewer', 1],
    ['exporter', 2],
    ['auditor', 7],
    ['sender', 3]
  ]) {
    await page.goto('about:blank');
    await page.context().clearCookies();
    const result = await page.request.post(url.split('/apps/')[0] + '/api/console/auth-login', {
      data: { method: 'member', name, value: password }
    });
    if (!result.ok()) throw Error(String(result.status()));
    await page.goto(url + '#/requests');
    await nav.waitFor({ timeout: 5000 });
    await page.waitForURL('**/#/overview', { timeout: 5000 });
    const buttons = await nav.locator('button').count();
    if (buttons !== count) throw Error(name + ' menus ' + buttons);
    if (name === 'sender') {
      for (const label of ['好友管理', '群聊管理']) {
        await nav.getByText(label, { exact: true }).click();
        await main.getByText('按 ID 发送', {exact:true}).waitFor({timeout:5000});
        if (await main.getByRole('button', {name:/刷新列表|批量推送|推送给全部/}).count()) throw Error('directory access');
      }
      continue;
    }
    await page.evaluate(() => {
      location.hash = '#/friends';
    });
    await page.waitForURL('**/#/overview', { timeout: 5000 });
    if (name === 'viewer') {
      if (await main.getByText('快捷操作', { exact: true }).count()) throw Error('shortcuts');
      continue;
    }
    await nav.getByText('自定义指令', { exact: true }).click();
    await main.getByLabel('自定义指令状态').waitFor({ timeout: 5000 });
    if (await main.getByRole('button', { name: /新增指令|导入|编辑|批量|删除/ }).count()) throw Error('write controls');
    if ((await main.getByRole('button', { name: '导出', exact: true }).count()) !== (name === 'exporter' ? 1 : 0)) throw Error('export');
    if (name === 'auditor') {
      if (await nav.getByText('群管中心', { exact: true }).count()) throw Error('duplicate group menu');
      await nav.getByText('群聊管理', { exact: true }).click();
      if (page.url().endsWith('#/groups')) await main.getByRole('button', {name:'选择已知群聊'}).click({timeout:5000});
      await main.locator('h1').filter({hasText:'群管中心'}).waitFor({timeout:5000});
      if (await main.getByRole('button', {name:/保存分群配置|迁移旧/}).count()) throw Error('moderation controls');
      for (const [label, blocked] of [
        ['事件响应', /编辑|导入|导出/],
        ['素材库', /上传图片/],
        ['自动化工作流', /Webhook|定时任务|执行记录|保存|模拟/],
        ['应用指令', /配置权限/]
      ]) {
        await nav.getByText(label, { exact: true }).click();
        await main
          .locator('h1')
          .getByText(label, { exact: true })
          .or(main.locator('h1').filter({ hasText: label }))
          .first()
          .waitFor({ timeout: 5000 });
        await page.waitForTimeout(250);
        if ((await main.getByRole('button', { name: blocked }).count()) || (await main.getByText('上传图片', { exact: true }).count()))
          throw Error(label + ' controls');
      }
    }
  }
  if (errors.length) throw Error(errors.join(','));
  return 'permissions passed';
}
