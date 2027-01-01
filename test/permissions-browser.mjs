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
    friendsOnly: ['view.friends'],
    groupsOnly: ['view.groups'],
    requestsOnly: ['view.requests'],
    directory: ['view.recent'],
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
  page.setDefaultTimeout(7000);
  const main = page.locator('main');
  for (const [name, count] of [
    ['viewer', 1],
    ['friendsOnly',2],
    ['groupsOnly',2],
    ['requestsOnly',2],
    ['directory', 2],
    ['exporter', 2],
    ['auditor', 7],
    ['sender', 2]
  ]) {
    await page.goto('about:blank');
    await page.context().clearCookies();
    const result = await page.request.post(url.split('/apps/')[0] + '/api/console/auth-login', {
      data: { method: 'member', name, value: password }
    });
    if (!result.ok()) throw Error(String(result.status()));
    await page.goto(url + (name === 'requestsOnly' ? '#/settings' : '#/requests'));
    await nav.waitFor({ timeout: 5000 });
    await page.waitForURL('**/#/overview', { timeout: 5000 });
    const buttons = await nav.locator('button').count();
    if (buttons !== count) throw Error(name + ' menus ' + buttons);
    const sections = [
      ['friendsOnly','好友管理','好友','friends'],
      ['groupsOnly','群聊管理','群聊','groups'],
      ['requestsOnly','申请管理','新朋友','requests']
    ];
    if (sections.some(([role])=>role===name)) {
      await nav.getByText('联系人',{exact:true}).click();
      const categories = main.getByRole('group',{name:'联系人分类'});
      await categories.waitFor();
      assert.equal(await categories.getByRole('button').count(),1);
      // Check the granted tab first. Probing a denied hash takes us back to overview.
      for (const [role,keyword,label,path] of sections.sort(([a],[b])=>Number(b===name)-Number(a===name))) {
        assert.equal(await page.getByRole('combobox',{name:'搜索页面'}).count(),0);
        if (name === role) {
          await page.waitForURL('**/#/'+path);
          await main.getByRole('group',{name:'联系人分类'}).getByRole('button',{name:label,exact:true,pressed:true}).waitFor({timeout:5000});
        } else {
          await page.evaluate(hash=>{location.hash=hash},'#/'+path);
          await page.waitForURL('**/#/overview');
          await categories.waitFor({state:'detached',timeout:5000});
        }
      }
      continue;
    }
    if (name === 'directory') {
      await nav.getByText('聊天室',{exact:true}).click();
      await page.locator('summary[title="切换机器人"]').waitFor();
      const panelSession = await page.evaluate(async () => (await (await fetch('./api/session')).json()).data.id);
      const read = params => page.request.get(url + 'api/contacts?' + new URLSearchParams({
        platform:'onebot',botId:'42',...params
      }), {headers:{'X-Panel-Session':panelSession}});
      const recent = await read({kind:'recent'});
      assert.equal(recent.status(),200);
      assert.equal((await recent.json()).data.previews,undefined);
      assert.equal((await read({kind:'recent',previews:'1'})).status(),403);
      assert.equal((await read({kind:'chat',address:JSON.stringify({platform:'onebot',botId:'42',scope:'group',id:'777'})})).status(),403);
      assert.equal(await main.getByRole('log').count(),0);
      await main.locator('.qq-live-sidebar').waitFor();
      assert.equal(await main.locator('.chat-thread,.chat-editor,.qq-row-shortcuts button[title="发送消息"]').count(),0);
      continue;
    }
    if (name === 'sender') {
      assert.equal(await nav.getByText('联系人',{exact:true}).count(),0);
      await nav.getByText('消息推送',{exact:true}).click();
      await main.getByRole('button',{name:'新建推送'}).click();
      await page.getByRole('button',{name:'收件人'}).click();
      for (const label of ['指定好友', '指定群聊']) {
        const picker = main.locator('.push-address');
        await picker.getByRole('button',{name:label,exact:true}).click();
        await picker.getByText('加入', {exact:true}).waitFor({timeout:5000});
        if (await picker.getByRole('button', {name:/刷新列表|批量推送|推送给全部/}).count()) throw Error('directory access');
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
    await page.getByLabel('自定义指令状态').waitFor({ timeout: 5000 });
    if (await main.getByRole('button', { name: /新增指令|导入|编辑|批量|删除/ }).count()) throw Error('write controls');
    if ((await main.getByRole('button', { name: '导出', exact: true }).count()) !== (name === 'exporter' ? 1 : 0)) throw Error('export');
    if (name === 'auditor') {
      if (await nav.getByText('群管中心', { exact: true }).count()) throw Error('duplicate group menu');
      await nav.getByText('联系人', { exact: true }).click();
      if (page.url().endsWith('#/groups')) await main.getByRole('button', {name:'选择已知群聊'}).click({timeout:5000});
      await page.getByRole('main',{name:'群管中心', exact:true}).waitFor({timeout:5000});
      if (await main.getByRole('button', {name:/保存分群配置|迁移旧/}).count()) throw Error('moderation controls');
      for (const [label, blocked] of [
        ['事件响应', /编辑|导入|导出/],
        ['素材库', /上传图片/],
        ['自动化工作流', /Webhook|定时任务|执行记录|保存|模拟/],
        ['应用指令', /配置权限/]
      ]) {
        await nav.getByText(label, { exact: true }).click();
        await page.getByRole('main', { name: label, exact: true }).waitFor({ timeout: 5000 });
        await page.waitForTimeout(250);
        if ((await main.getByRole('button', { name: blocked }).count()) || (await main.getByText('上传图片', { exact: true }).count()))
          throw Error(label + ' controls');
      }
    }
  }
  if (errors.length) throw Error(errors.join(','));
  return 'permissions passed';
}
