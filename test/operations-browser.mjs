import { auditDialog } from './dialog-audit.mjs';
import { instance } from './instance.mjs';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const cli = join(dirname(createRequire(import.meta.url).resolve('@playwright/cli/package.json')), 'playwright-cli.js');
const app = await instance(true);
Object.assign(app.fixture.bots[0], { key: 'full', Platform: 'qq-bot', BotId: '102', features: [...app.fixture.bots[0].features, 'members', 'admin','mute','kick','card','requests','decide','rename','leave'] });
const run = async (...args) => {
  const { stdout } = await promisify(execFile)(process.execPath, [cli, '-s=ac' + process.pid, ...args], { cwd: app.dir, timeout: 180000 });
  if (stdout.includes('### Error'))
    throw Error(stdout.split('### Error')[1].split('###')[0].slice(0, 550).replaceAll(app.password, '[private]'));
  return stdout;
};
try {
  await run('open', app.url, '--browser=chrome');
  const file = join(app.dir, 'operations.js');
  writeFileSync(file, 'async page=>{const auditDialog='+auditDialog.toString()+';return (' + verify.toString() + ')(page,' + JSON.stringify(app.password) + ',' + JSON.stringify(app.url) + ')}', {mode: 0o600});
  const output = await run('run-code', '--filename=' + file);
  assert.match(output, /^### Result\n"passed/);
  console.log(output.split('\n')[1]);
} finally {
  await run('close').catch(() => {});
  await app.close();
}

async function verify(page, secret, entryUrl) {
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const check = (ok, label) => {
    if (!ok) throw Error(label);
  };
  const text = (name, root = page) => root.getByText(name, { exact: true });
  const navigate = async name => {
    const directory = {好友管理:'好友',群聊管理:'群聊',申请管理:'新朋友'}[name];
    if (!directory) return text(name, page.locator('nav .links')).click();
    await text('联系人',page.locator('nav .links')).click();
    await page.getByRole('button',{name:directory,exact:true}).click();
    if(name!=='申请管理'){
      await page.locator('.contact-book').waitFor();
      const tools = page.getByRole('button',{name:'名单工具',exact:true});
      if(await tools.count()) {
        await tools.first().click();
        await page.locator('.contact-layout.with-tools').waitFor();
      }
    }
  };
  const alert = page.getByRole('alertdialog');
  const answer = async name => {
    await text(name, alert).click();
    await alert.waitFor({ state: 'hidden' });
  };
  const group = page.getByRole('group', { name: '触发器类型' });
  const title = page.getByLabel('任务名称');
  const guard = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  await page.setViewportSize({ width: 1366, height: 840 });

  const login = await page.request.post(new URL('/api/console/auth-login', page.url()).href, {
    data: { method: 'password', value: secret }
  });
  check(login.ok(), 'login failed');
  // Anonymous navigation may already have redirected to the framework login page.
  await page.goto(entryUrl);
  await page.locator('nav').waitFor();
  check(await page.locator('#credential').count() === 0, 'standalone repeated login');
  {
    const pluginUrl = page.url();
    await page.goto(new URL('/', pluginUrl).href);
    // 宿主进入分组会直接打开首页。单插件的二级导航默认折叠。
    const host = page.locator('nav[data-slot=sidebar]');
    await host.waitFor();
    check(!await page.locator('#credential').count(), 'framework session not restored');
    const enterGroup = name => host.getByRole('button',{name:'进入'+name,exact:true}).click();
    await enterGroup('应用面板');
    const frame = page.frameLocator('iframe[title="运营控制台"]');
    await frame.getByRole('heading', { name: '运营概览', exact: true }).waitFor();
    check(!await frame.locator('#credential').count(), 'extra login');
    check(!await frame.locator('nav').getByText('性能监控').count(), 'duplicate metrics');
    await frame.locator('nav .links').getByText('自动化工作流').click();
    await frame.getByLabel('任务名称').fill('保留运营草稿');
    await enterGroup('框架配置');
    await answer('取消');
    check(await frame.getByLabel('任务名称').inputValue() === '保留运营草稿', 'embedded draft lost');
    await enterGroup('工作台');
    await answer('放弃修改');
    await page.locator('iframe').waitFor({state:'detached'});
    await page.goto(pluginUrl);
    await page.locator('nav').waitFor();
  }
  const notices = page.getByRole('region', { name: '控制台通知' });
  for (const action of ['event-reply', 'workflows']) {
    await page.route('**/api/' + action, async route => {
      await new Promise(resolve => setTimeout(resolve, 950));
      return route.continue();
    });
  }
  const locked = async control => {
    await text('正在保存，请稍候…').first().waitFor();
    check(await control.isDisabled(), 'editor still writable during save');
  };
  await page.route('**/api/contacts?*', route => {
    const kind = new URL(route.request().url()).searchParams.get('kind');
    if (kind === 'accounts') return route.fulfill({json:{data:[]}});
    const items = kind === 'members' ? [
      { id: 'u1', name: '测试成员', note: '', role: 'member' },
      { id: 'u2', name: '平台管理员', note: '', role: 'admin' },
      { id: 'u3', name: '保护对象', note: '', role: 'member', protected: true },
      { id: '102', name: '自己', note: '', role: 'member' },
      { id: 'u5', name: '未识别', note: '' },
      { id: 'u6', name: '创群者', note: '', role: 'owner' }
    ] :
      Array.from({ length: 35 }, (_, i) => ({ name: '对象' + i, id: String(i + 100), note: '1' }));
    if (kind === 'groups') items.unshift({ id: 'g1', name: '测试群', note: '1' });
    return route.fulfill({json:{data:{updatedAt: Date.now(), items, total: items.length, partial:false}}});
  });
  let failRefresh = true;
  await page.route('**/api/push', route => {
    if(route.request().postDataJSON().method!=='getPushCapabilities')return route.continue();
    return route.fulfill({json:{data:{supported:true,types:['text','image','canvas','link','mention','markdown','buttons'],image:'native',buttons:'both'}}});
  });
  await page.route('**/api/social', route => {
    const { op, uploads, bot, refresh } = route.request().postDataJSON();
    if (op === 'mediaInfo') {
      if (refresh && failRefresh) {
        failRefresh = false;
        return route.fulfill({ status: 503, json: { message: '模拟额度查询失败' } });
      }
      const accounts = [
        { key: 'small', id: '101' },
        { key: 'full', id: '102' }
      ];
      check(uploads === 1, 'only local Markdown images should count');
      const used = bot === 'full' ? 100 : 22;
      return route.fulfill({
        json: { data: { accounts, ...(bot && { bot, estimated: { uploads, quotaCost: uploads }, quota: { limit: 100, used, remaining: 100 - used } }) } }
      });
    }
    const data = {
      bots: [
        {
          key: 'full',
          BotId: '102',
          Platform: 'qq-bot',
          state: 'ready',
          seen: Date.now(),
          features: [
            'groups',
            'members',
            'friends',
            'requests',
            'card',
            'mute',
            'admin',
            'kick',
            'leave',
            'rename',
            'deleteFriend',
            'sendUser',
            'sendGroup',
            'decide'
          ]
        }
      ],
      groups: [{ id: 'g1', name: '测试群', note: '1' }],
      members: [{ id: 'u1', name: '测试成员', note: '' }]
    };
    if (op === 'requests' && route.request().postDataJSON().history)
      data.requests = [{ id:'processed', name:'已处理示例', note:'已同意', state:'accepted' }];
    if (['friends', 'groups', 'requests'].includes(op)) {
      data[op] = [...(data[op] || []), ...Array.from({ length: 35 }, (_, i) => ({ name: '对象' + i, id: String(i + 100), note: '1' }))];
    }
    return route.fulfill({ json: { data: data[op] || [] } });
  });
  await navigate('自动化工作流');
  await page.locator('.wfBody').waitFor();
  check(await page.locator('.wfBody').evaluate(el => getComputedStyle(el).display === 'grid'), 'workflow stylesheet missing');
  check((await group.getByRole('button').count()) === 2 && (await text('Webhook', group).isVisible()), 'only webhook and timer should be offered');
  await text('定时触发', group).click();
  check(!(await page.getByLabel('发送内容').textContent()).includes('payload.'), 'timer retained webhook example');
  const days = page.getByRole('group', { name: '执行日期' });
  await page.setViewportSize({ width: 320, height: 730 });
  const targetId = page.locator('.wfStart').getByRole('textbox', { name: '目标 ID' });
  await targetId.focus();
  await targetId.press('Tab');
  await text('请填写目标 ID').waitFor();
  check(
    await targetId.evaluate(el => el.getAttribute('aria-invalid') === 'true' && !!document.getElementById(el.getAttribute('aria-describedby'))),
    'invalid field not described'
  );
  await targetId.fill('123');
  check(!(await targetId.getAttribute('aria-invalid')), 'valid field still invalid');
  await targetId.fill('');
  await page.getByRole('button',{name:/执行时间 ·/}).click();
  await text('周一', days).press('End');
  check(await text('周日', days).evaluate(el => el === document.activeElement), 'weekday focus');
  check((await days.locator('[aria-pressed=true]').count()) === 7, 'arrow toggled a weekday');
  await page.keyboard.press('Space');
  await text('每周 6 天').waitFor();
  check(await days.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth), 'weekday layout overflow');
  await page.keyboard.press('Space');
  await text('每天').waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1366, height: 840 });
  await text('Webhook', group).click();
  await text('定时触发', group).click();
  await text('Webhook', group).click();
  check(!(await guard()), 'switch alone marked dirty');
  await text('定时触发', group).click();
  await targetId.fill('13579');
  await text('Webhook', group).click();
  check(await guard(), 'hidden draft unguarded');
  await navigate('运营概览');
  await answer('取消');
  await text('保存任务').click();
  await text('只保存当前触发器？').waitFor();
  await answer('取消');
  await text('定时触发', group).click();
  check((await targetId.inputValue()) === '13579', 'hidden draft lost');
  await targetId.fill('');
  await text('Webhook', group).click();
  check(!(await guard()), 'restored trigger left dirty');
  await title.fill('保留我的草稿');
  await page.locator('.wfStart').getByText('发送账号 · qq-bot · 102').waitFor();
  await targetId.fill('20001');
  await text('Webhook', group).press('ArrowRight');
  await text('定时触发', group).press('ArrowLeft');
  check((await targetId.inputValue()) === '20001', 'trigger draft lost');
  check(await guard(), 'page reload unguarded');
  await navigate('运营概览');
  await answer('取消');
  check((await title.inputValue()) === '保留我的草稿', 'sidebar discarded task');
  check((await targetId.inputValue()) === '20001', 'sidebar discarded task target');
  await text('＋ 定时任务').click();
  await answer('取消');
  await text('保存任务').click();
  await locked(title);
  check(await text('＋ 定时任务').isDisabled(), 'task switching during save');
  await text('正在保存，请稍候…').waitFor({ state: 'hidden' });
  check((await title.inputValue()) === '保留我的草稿' && !(await guard()), 'workflow save failed');
  const taskSearch = page.getByPlaceholder('搜索任务、触发方式或时间');
  await taskSearch.fill('不存在的任务');
  await text('没有匹配的任务').waitFor();
  await taskSearch.fill('Webhook');
  await text('匹配 1 个任务').waitFor();
  check(!(await guard()), 'task filter changed draft');
  await page.route('**/api/flow-history',route => route.fulfill({status:503,json:{message:'模拟归档不可用'}}),{times:1});
  await text('历史归档').click();
  await page.getByRole('alert').filter({hasText:'模拟归档不可用'}).waitFor();
  check(await title.inputValue() === '保留我的草稿', 'archive error lost task');
  await text('重新读取记录').click();
  await text('全部工作流（含已删除任务）').waitFor();
  check(await page.getByText(/模拟归档不可用/).count() === 0,'archive stale error');
  const pathHistory = '**/api/flow-history';
  const archiveCalls = [];
  const inspectArchive = async route => {
    const input = route.request().postDataJSON();
    archiveCalls.push(input);
    if (archiveCalls.length === 2) return route.fulfill({status:503,json:{message:'归档翻页失败'}});
    await route.fulfill({json:{data:{active:true,page:input.page,records:[],more:input.page===1}}});
  };
  await page.route(pathHistory,inspectArchive);
  const archiveFilter = page.getByLabel('归档状态');
  await archiveFilter.selectOption('failed');
  await page.waitForFunction(() => document.querySelector('[aria-label="归档状态"]').value === 'failed' &&
    !document.querySelector('[aria-label="归档状态"]').disabled);
  await page.locator('[data-stream-edge]').last().scrollIntoViewIfNeeded().catch(()=>{});
  await text('归档翻页失败').waitFor();
  check(archiveCalls.at(-1).page===2,'unexpected archive offset');
  await text('重新读取记录').click();
  await page.waitForFunction(()=>!document.body.innerText.includes('归档翻页失败'));
  check(archiveCalls.length === 3 && archiveCalls.slice(1).every(x=>x.all && x.page===2 && x.status==='failed' && !x.flowId),'archive retry changed scope');
  await page.unroute(pathHistory,inspectArchive);
  const enteredHistory = Promise.withResolvers();
  const allowHistory = Promise.withResolvers();
  const delayHistory = async route => {
    enteredHistory.resolve();
    await allowHistory.promise;
    await route.fulfill({json:{data:[]}});
  };
  await page.route(pathHistory,delayHistory);
  try {
    await text('返回实时记录').click();
    await enteredHistory.promise;
    check(await text('全部工作流（含已删除任务）').isVisible(), 'archive scope disappeared before live response');
    await text('← 返回模拟').click();
    const done = page.waitForResponse(r=>r.url().endsWith('/api/flow-history'));
    allowHistory.resolve();
    await (await done).finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    check(await text('▷ 模拟运行').isVisible(),'stale history replaced preview');
  } finally {
    allowHistory.resolve();
    await page.unroute(pathHistory,delayHistory);
  }
  const samples = [];
  const previewRoute = async route => {
    samples.push(route.request().postDataJSON());
    if (samples.length < 3) return route.fulfill({status:503,json:{message:'模拟服务暂不可用'}});
    await route.fulfill({json:{data:{status:'ok',steps:[{title:'恢复模拟',status:'ok',ms:1}]}}});
  };
  await page.route('**/api/flow-preview',previewRoute);
  await text('▷ 模拟运行').click();
  await text('重新模拟').waitFor();
  const sampleBody = page.getByLabel('模拟 JSON 请求体');
  const originalSample = await sampleBody.inputValue();
  await sampleBody.fill('{"source":"draft"}');
  await text('重新模拟').waitFor({state:'hidden'});
  await text('▷ 模拟运行').click();
  await text('重新模拟').click();
  await page.getByText(/1 · 恢复模拟/).waitFor();
  check(samples.length===3 && samples[1].sample.body==='{"source":"draft"}' &&
    JSON.stringify(samples[1])===JSON.stringify(samples[2]),'simulation retry changed input');
  await sampleBody.fill(originalSample);
  await page.unroute('**/api/flow-preview',previewRoute);
  await text('编辑流程').click();
  await page.getByRole('button',{name:/^执行步骤/}).click();
  await page
    .getByRole('button', { name: /编辑图文/ })
    .first()
    .click();
  const flowEditor = page.getByRole('dialog', { name: '工作流 · 图文消息' });
  const canvas = page.getByRole('dialog', { name: '气泡设计器' });
  const addButton = async (label = '查看帮助', command = '/帮助', target) => {
    const button = canvas.getByRole('button', { name: '拖入按钮', exact: true });
    if (target) await button.dragTo(target);
    else await button.click();
    await canvas.getByLabel('按钮文字').fill(label);
    await canvas.getByLabel('执行指令').fill(command);
  };
  await text('编辑气泡', flowEditor).click();
  await canvas.getByRole('button', { name: '添加按钮组' }).click();
  await addButton();
  await auditDialog(canvas,text('应用气泡', canvas));
  await text('应用气泡', canvas).click();
  await auditDialog(flowEditor,text('应用图文', flowEditor));
  await text('应用图文', flowEditor).click();
  await page
    .getByText(/按钮组.*帮助/)
    .first()
    .waitFor();
  await title.fill('另一个草稿');
  await navigate('运营概览');
  await answer('放弃修改');
  check(!(await guard()), 'stale guard after leaving');
  await navigate('事件响应');
  await page.getByRole('searchbox', {name:'搜索事件'}).fill('member.add');
  await text('编辑').click();
  const editor = page.getByRole('dialog', { name: '群成员加入' });
  await editor.getByRole('switch').click();
  await text('继续传递', editor).press('ArrowRight');
  await text('新增气泡', editor).click();
  await canvas.getByLabel('搜索消息组件').fill('图片');
  check(await canvas.getByLabel('添加图片',{exact:true}).isVisible(),'component search lost image');
  await canvas.getByLabel('搜索消息组件').fill('');
  await canvas.getByLabel('回复文字').fill('编辑画布内容');
  check(await canvas.getByText(/表单模式|画布模式/).count()===0,'removed mode toggle');
  check((await canvas.locator('.canvas-piece').first().innerText())==='编辑画布内容','canvas lost text');
  await text('撤销',canvas).click();
  const initialPieces = canvas.locator('.canvas-piece');
  check((await initialPieces.count()) === 1 && (await canvas.getByLabel('回复文字').inputValue()) === '' && await text('应用气泡',canvas).isDisabled(), 'new bubble default text');
  const blocks = canvas.locator('.message-block');
  await canvas.locator('.canvas-piece').first().dblclick();
  const inline = canvas.getByLabel('画布文字');
  await inline.fill('字');
  const unit = await inline.evaluate(el => el.parentElement.offsetWidth);
  await inline.fill('长文字随内容扩展，直到换行。'.repeat(9));
  check(
    await inline.evaluate(
      (el, w) =>
        el.parentElement.offsetWidth > w &&
        el.parentElement.offsetHeight > el.parentElement.parentElement.clientWidth / 12 &&
        el.scrollHeight <= el.clientHeight + 1,
      unit
    ),
    'dynamic text grid sizing'
  );
  await inline.fill('第一段');
  await canvas.getByLabel('画布文字').press('Control+Enter');
  check((await blocks.first().locator('textarea').inputValue()) === '第一段', 'inline text lost');
  await canvas.getByLabel('放大画布').click();
  await text('120%', canvas).click();
  await text('复制', blocks.first()).click();
  await blocks.first().locator('textarea').fill('第二段');
  await blocks.first().getByRole('button', { name: '上移消息' }).press('Enter');
  check((await blocks.first().locator('textarea').inputValue()) === '第二段', 'message order');
  check((await canvas.locator('.canvas-piece').first().innerText()) === '第二段', 'wrong canvas order');
  const pieces = canvas.locator('.canvas-piece');
  const removal = canvas.locator('.canvas-feedback');
  check((await canvas.locator('.canvas-bubble button').count()) === 2, 'unexpected insertion controls');
  await pieces.nth(1).dragTo(removal);
  check((await pieces.count()) === 1 && (await pieces.first().innerText()) === '第二段', 'drag removal of unselected piece failed');
  await text('撤销', canvas).click();
  check((await pieces.count()) === 2, 'removed piece was not restored');
  await text('重做', canvas).click();
  check((await pieces.count()) === 1, 'remove redo failed');
  await page.setViewportSize({ width: 375, height: 812 });
  await text('属性', canvas.getByRole('group', { name: '气泡面板' })).click();
  await canvas.locator('textarea').first().fill('欢迎加入');
  const insertName = canvas.getByRole('button', { name: '插入变量 user.name', exact: true });
  await insertName.click();
  await canvas.getByRole('button', { name: '选中变量 user.name' }).click();
  check(
    await canvas
      .locator('textarea')
      .first()
      .evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd) === '{{user.name}}'),
    'variable token selection'
  );
  await insertName.click();
  check((await canvas.locator('textarea').first().inputValue()) === '欢迎加入{{user.name}}', 'variable replacement');
  await text('查看预览', canvas).click();
  await text('返回编辑', canvas).click();
  await canvas.locator('.canvas-piece').first().waitFor();
  check(await canvas.evaluate(el => el.scrollWidth <= el.clientWidth), 'mobile canvas width');
  await page.setViewportSize({ width: 1366, height: 840 });
  await page.keyboard.press('Escape');
  await answer('取消');
  await canvas.getByRole('button', { name: '添加Markdown', exact: true }).click();
  const allTools = canvas.getByRole('button', { name: '全部积木', exact: true });
  const mdTool = name => canvas.getByRole('button', { name: '添加 Markdown ' + name, exact: true });
  const md = canvas.locator('[data-kind=markdown]');
  check((await allTools.isVisible()) && !(await canvas.getByLabel('添加按钮组').count()), 'parent tools visible in Markdown');
  await page.setViewportSize({ width: 320, height: 760 });
  check(await canvas.evaluate(el => el.scrollWidth <= el.clientWidth), 'mobile markdown palette overflow');
  await mdTool('原文').click();
  await page.setViewportSize({ width: 1366, height: 840 });
  const markdown = canvas.getByLabel('Markdown 源文');
  await markdown.fill('你好！');
  await markdown.press('ArrowLeft');
  await insertName.click();
  await insertName.click();
  check((await markdown.inputValue()) === '你好{{user.name}}{{user.name}}！', 'Markdown caret insertion');
  await mdTool('文字').click();
  await canvas.getByLabel('文字内容').fill('欢迎@');
  await canvas.getByRole('button', { name: '@发送者', exact: true }).click();
  check((await md.locator('[data-md=sender]').count()) === 1, 'inline mention failed');
  await mdTool('加粗').dragTo(md.locator('[data-child]').first(), { targetPosition: { x: 2, y: 5 } });
  await canvas.getByLabel('加粗内容').fill('欢迎');
  check((await md.locator('[data-child]').first().getAttribute('data-md')) === 'bold', 'Markdown drag failed');
  await md.locator('[data-md=bold]').dragTo(removal);
  check(!(await md.locator('[data-md=bold]').count()), 'Markdown drag removal failed');
  await text('撤销', canvas).click();
  await text('查看预览', canvas).click();
  check((await canvas.locator('.format-markdown b').innerText()) === '欢迎', 'markdown preview');
  await text('返回编辑', canvas).click();
  await canvas.locator('.canvas-bubble').click({ position: { x: 10, y: 450 } });
  check(!(await allTools.count()), 'blank grid did not reset palette');
  await md.locator('.nest-header').click();
  await text('移除', blocks).click();
  await canvas.getByLabel('文字样式').selectOption('bold');
  await canvas.getByRole('button', { name: '添加按钮组' }).dragTo(pieces.first(), { targetPosition: { x: 2, y: 6 } });
  const groups = canvas.locator('[data-container]');
  const children = groups.locator('[data-child]');
  check((await children.count()) === 0 && (await text('应用气泡', canvas).isDisabled()), 'empty group must be a draft');
  await addButton('帮助', '/帮助', groups.first());
  await addButton('签到', '/签到');
  check((await children.count()) === 2 && (await pieces.count()) === 2, 'children should not occupy top-level cells');
  await children.last().dragTo(children.first(), { targetPosition: { x: 3, y: 6 } });
  check((await children.first().innerText()) === '签到', 'button reorder failed');
  await allTools.click();
  await canvas.getByRole('button', { name: '添加按钮组', exact: true }).click();
  await children.first().dragTo(groups.last());
  check(
    (await groups.last().getByText('签到', { exact: true }).count()) === 1 && (await groups.first().locator('[data-child]').count()) === 1,
    'move between groups failed'
  );
  await groups.last().locator('[data-child]').dragTo(removal);
  check((await children.count()) === 1 && (await groups.count()) === 2, 'drag erased parent');
  await text('撤销', canvas).click();
  check((await children.count()) === 2, 'restore nested button');
  await groups
    .last()
    .getByRole('button', { name: /块 按钮组/ })
    .click();
  await text('移除', blocks).click();
  if (await allTools.count()) await allTools.click();
  await canvas.getByRole('button', { name: '添加下拉选择', exact: true }).click();
  await canvas.getByLabel('交互标识').fill('region');
  await children.first().dragTo(groups.last());
  check(
    (await groups.first().locator('[data-child]').count()) === 1 && (await groups.last().locator('[data-child]').count()) === 0,
    'incompatible container accepted a button'
  );
  await canvas.getByLabel('拖入选项').dragTo(groups.last());
  await canvas.getByLabel('选项文字').fill('广州');
  await canvas.getByLabel('选项值').fill('gz');
  await groups
    .last()
    .getByRole('button', { name: /块 下拉选择/ })
    .click();
  await text('移除', blocks).click();
  const newRow = canvas.getByLabel('新增按钮行');
  const rows = groups.first().locator('[data-row]');
  await newRow.click();
  check((await rows.count()) === 2 && (await children.count()) === 1 && (await text('应用气泡', canvas).isDisabled()), 'row plus must add only an empty row');
  await addButton('群规', '/群规', rows.last());
  await children.first().dragTo(rows.last(), { targetPosition: { x: 4, y: 12 } });
  check((await rows.last().locator('[data-child]').count()) === 2, 'button move into second row failed');
  await text('撤销', canvas).click();
  for (let j = 0; j < 3; j++) await newRow.click();
  check((await rows.count()) === 5 && (await newRow.isDisabled()), 'button row limit failed');
  for (let j = 5; j > 2; j--) await canvas.getByLabel('移除第 ' + j + ' 行').click();
  await text('查看预览', canvas).click();
  check((await canvas.locator('.format-buttons').count()) === 2, 'preview merged rows');
  await canvas.getByLabel('预览平台').selectOption('qq-bot');
  await text('根据会话能力自动匹配按钮组', canvas).waitFor();
  await canvas.getByLabel('预览平台').selectOption('qq-text');
  await text('按钮将转为文字', canvas).waitFor();
  check(!(await canvas.locator('.format-buttons').count()) && (await canvas.innerText()).includes('[群规]'), 'plain preview lost labels');
  await text('返回编辑', canvas).click();
  await canvas.getByLabel('第 1 块 按钮组').dragTo(pieces.last(), { targetPosition: { x: (await pieces.last().boundingBox()).width - 3, y: 6 } });
  await canvas.getByLabel('第 2 块 按钮组').waitFor();
  await text('撤销', canvas).click();
  await canvas.getByLabel('第 1 块 按钮组').waitFor();
  await text('重做', canvas).click();
  await canvas.getByLabel('第 2 块 按钮组').waitFor();
  check(await pieces.last().evaluate(el => el.offsetWidth >= el.parentElement.clientWidth - 5), 'buttons must span a row');
  await allTools.click();
  await canvas.getByRole('button', { name: '添加图片', exact: true }).click();
  await text('自行设计', canvas).click();
  await text('取消', page.getByRole('dialog', { name: '图片设计器' })).click();
  await canvas.getByPlaceholder('https://…').waitFor();
  await canvas.getByRole('button', { name: '添加视频', exact: true }).click();
  await canvas.getByLabel('视频地址').fill('https://example.org/video.mp4');
  check(
    await pieces.last().evaluate(el => el.offsetWidth >= el.parentElement.clientWidth - 5 && el.offsetTop > el.previousElementSibling.offsetTop),
    'video must span a row'
  );
  await text('移除', blocks).click();
  await text('移除', blocks).click();
  check((await pieces.count()) === 2, 'image cancellation changed other blocks');
  await text('应用气泡', canvas).click();
  await text('新增气泡', editor).click();
  await canvas.getByLabel('回复文字').fill('下一条消息');
  await canvas.getByRole('button', { name: '添加图片', exact: true }).click();
  await canvas.getByPlaceholder('https://…').fill(new URL('./assets/lemon.svg', page.url()).href);
  await text('应用气泡', canvas).click();
  const items = editor.locator('.bubble-list li');
  await items.last().getByLabel('上移气泡').click();
  check((await items.first().innerText()).includes('下一条消息'), 'bubble move failed');
  let responseDraft;
  await page.route('**/api/event-reply',async route => {
    responseDraft = route.request().postDataJSON();
    await route.fulfill({status:409,json:{message:'模拟事件保存冲突'}});
  },{times:1});
  await text('保存响应',editor).click();
  await editor.getByRole('alert').filter({hasText:'模拟事件保存冲突'}).waitFor();
  check(await guard(),'event dirty state lost on conflict');
  check((await items.first().innerText()).includes('下一条消息'),'conflict changed bubble order');
  const retryResponse = page.waitForRequest(req=>req.url().endsWith('/api/event-reply'));
  await text('保存响应', editor).click();
  check(JSON.stringify((await retryResponse).postDataJSON())===JSON.stringify(responseDraft),'retry changed response draft');
  await locked(text('编辑气泡', editor).first());
  await page.keyboard.press('Escape');
  check(await editor.isVisible(), 'closed during save');
  await text('已启用 · 阻止传递').waitFor();
  {
    await text('导出').click();
    const exporting=page.getByRole('dialog',{name:'导出事件响应'});
    const [download]=await Promise.all([page.waitForEvent('download'),text('导出所选 · 1',exporting).click()]);
    await text('导入').click();
    const importing=page.getByRole('dialog',{name:'导入事件响应'});
    const responseFile = importing.locator('input[type=file]');
    const downloadedFile = await download.path();
    await page.route('**/api/events-preview',route=>route.fulfill({status:503,json:{message:'模拟文件预览暂不可用'}}),{times:1});
    await responseFile.setInputFiles(downloadedFile);
    await text('模拟文件预览暂不可用',importing).waitFor();
    check(await responseFile.inputValue()==='','failed file cannot be reselected');
    check(await responseFile.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent.includes('32 MiB')),'missing file description');
    await responseFile.setInputFiles(downloadedFile);
    await text('2 个气泡 · 阻止传递',importing).waitFor();
    check(await text('确认导入 · 0',importing).isDisabled(),'默认不应覆盖事件');
    await importing.getByLabel('覆盖同名事件响应').check();
    await text('确认导入 · 1',importing).click();
    await answer('确认覆盖');
    await importing.waitFor({state:'hidden'});
    await page.getByRole('searchbox', {name:'搜索事件'}).fill('member.add');
  }
  await page
    .getByText(/欢迎加入.*按钮组/)
    .first()
    .waitFor();
  await text('编辑').click();
  check((await items.count()) === 2 && (await items.first().innerText()).includes('下一条消息'), 'bubble order did not persist');
  await text('编辑气泡', items.first()).click();
  await pieces.last().click();
  check((await canvas.getByPlaceholder('https://…').inputValue()).endsWith('/assets/lemon.svg'), 'URL image lost');
  await text('取消', canvas).click();
  await text('编辑气泡', items.last()).click();
  check((await pieces.count()) === 2, 'designer opened multiple bubbles');
  await canvas.getByLabel('第 2 块 按钮组').click();
  await canvas.getByLabel('新增按钮行').waitFor();
  check((await text('添加按钮', canvas).count()) === 0, 'unexpected inspector add button');
  check((await groups.first().locator('[data-row]').count()) === 2, 'lost second button row');
  check((await groups.first().locator('[data-row]').last().innerText()) === '群规', 'row order lost');
  await children.first().click();
  check((await canvas.getByLabel('执行指令').inputValue()) === '/帮助', 'nested command changed');
  await canvas.locator('.canvas-piece').first().click();
  check((await canvas.getByLabel('文字样式').inputValue()) === 'bold', 'event style lost');
  await page.keyboard.press('Escape');
  await canvas.waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await editor.waitFor({ state: 'hidden' });
  await page.getByRole('switch', { name: '仅已启用' }).click();
  await text('重置筛选').click();
  check(!(await page.getByRole('searchbox', {name:'搜索事件'}).inputValue()), 'event filter did not reset');
  await navigate('运营概览');
  await text('已启用指令').click();
  check((await page.getByLabel('自定义指令状态').inputValue()) === 'enabled', 'overview filter lost');
  await navigate('运营概览');
  await navigate('群聊管理');
  const search = page.getByPlaceholder('搜索名称或 ID');
  await page.locator('main').getByText('测试群',{exact:true}).last().waitFor();
  await search.fill('找不到的群');
  await text('没有匹配记录，请调整搜索条件').waitFor();
  await page.getByRole('button', { name: '清空搜索' }).click();
  check(await search.evaluate(el => !el.value && el === document.activeElement), 'clear did not return to search');
  await search.fill('不存在');
  await search.press('Escape');
  check(!(await search.inputValue()), 'Escape did not clear search');
  await search.fill('测试');
  const sendDemo = async (title, op) => {
    await text('单独推送',page.locator('.contact-detail')).click();
    const modal = page.getByRole('dialog', { name: title, exact: true });
    await text('新增气泡', modal).click();
    const body = canvas.getByRole('textbox', { name: '回复文字' });
    await body.fill('你好');
    await canvas.getByLabel('文字样式').selectOption('italic');
    const mention = canvas.getByRole('button', { name: '添加@指定用户' });
    if (op === 'sendGroup') {
      await mention.click();
      await canvas.getByLabel('上移消息').click();
      await canvas.getByRole('textbox', { name: '用户 ID' }).fill('10002');
    } else check((await mention.count()) === 0, 'private mention available');
    await canvas.getByRole('button', { name: '添加Markdown', exact: true }).click();
    check(!(await mdTool('@发送者').count()) && !(await mdTool('@所有人').count()), 'sender or everyone available on proactive send');
    if (op === 'sendGroup') {
      await mdTool('@指定用户').click();
      await canvas.getByPlaceholder('搜索群成员或 ID').fill('测试');
      await text('测试成员', canvas).click();
      check((await canvas.getByRole('textbox', { name: '用户 ID' }).inputValue()) === 'u1', 'member ID not applied');
    } else {
      check(!(await mdTool('@指定用户').count()) && !(await mdTool('@所有人').count()), 'private markdown mention');
      await mdTool('文字').click();
      await canvas.getByLabel('文字内容').fill('私信内容');
    }
    await allTools.click();
    await canvas.getByRole('button', { name: '添加链接' }).click();
    await canvas.getByRole('textbox', { name: '链接文字' }).fill('查看说明');
    await canvas.getByRole('textbox', { name: '链接地址' }).fill('https://example.org/docs');
    await canvas.getByRole('button', { name: '添加按钮组' }).click();
    await addButton();
    await page.setViewportSize({ width: 320, height: 760 });
    check(await canvas.evaluate(el => el.scrollWidth <= el.clientWidth), 'canvas overflow');
    await text('应用气泡', canvas).click();
    check(await modal.evaluate(el => el.scrollWidth <= el.clientWidth), 'sender overflow');
    const sent = page.waitForRequest(r => r.url().endsWith('/api/social') && r.postDataJSON().op === op);
    await text('确认' + title, modal).click();
    const outgoing = (await sent).postDataJSON();
    check(outgoing.blocks.at(-1).items?.[0]?.value === '/帮助', 'button not nested in outgoing action');
    check(
      outgoing.confirm && outgoing.blocks.map(x => x.type).join(',') === (op === 'sendGroup' ? 'mention,' : '') + 'text,markdown,link,buttons',
      'lost Format order ' + op + ' ' + outgoing.blocks.map(x => x.type).join(',')
    );
    await modal.waitFor({ state: 'hidden' });
    await page.setViewportSize({ width: 1366, height: 840 });
  };
  await sendDemo('发送群消息', 'sendGroup');
  await text('成员').click();
  const members = page.getByRole('dialog', { name: '测试群 · 群成员' });
  await text('测试成员', members).waitFor();
  await text('当前机器人', members).waitFor();
  await text('受保护成员', members).waitFor();
  await text('身份未确认，请刷新成员列表', members).waitFor();
  await text('群主', members).waitFor();
  check(await members.getByRole('button', { name: '取消管理员' }).count() === 1, 'administrator demotion action missing');
  check(await members.getByRole('button', { name: /更多操作/ }).count() === 1, 'unsafe member actions visible');
  const actions = members.getByRole('button', { name: '测试成员 更多操作' });
  await actions.press('ArrowUp');
  const menu = members.getByRole('menu');
  await menu.waitFor();
  check(
    await menu.evaluate(el => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
    }),
    'menu outside viewport'
  );
  check(await menu.getByRole('menuitem', { name: '取消管理员' }).count() === 0, 'ordinary member can be demoted');
  const focusedItem = () => menu.locator('[role="menuitem"]:focus').innerText();
  check((await focusedItem()) === '移出群聊', 'menu did not open at last action');
  await page.keyboard.press('ArrowDown');
  check((await focusedItem()) === '禁言', 'menu keyboard wrapping failed');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  check((await members.isVisible()) && (await actions.evaluate(el => el === document.activeElement)), 'Escape closed parent sheet or lost focus');
  for (const key of ['Tab', 'Shift+Tab']) {
    await actions.click();
    await page.keyboard.press(key);
    await menu.waitFor({ state: 'hidden' });
    check(await members.evaluate(el => el.contains(document.activeElement)), 'lost focus on ' + key);
  }
  await actions.click();
  await text('测试成员', members).click();
  await menu.waitFor({ state: 'hidden' });
  await actions.click();
  await members.getByRole('menuitem', { name: '禁言', exact: true }).click();
  const mute = page.getByRole('dialog', { name: '禁言', exact: true });
  await mute.waitFor();
  await auditDialog(mute,mute.getByRole('button',{name:'关闭',exact:true}));
  await page.keyboard.press('Escape');
  await mute.waitFor({ state: 'hidden' });
  await members.locator('button[aria-label*="更多操作"]:focus').waitFor();
  await page.keyboard.press('Escape');
  await members.waitFor({ state: 'hidden' });
  check((await search.inputValue()) === '测试', 'lost group filter');
  for (const name of ['群聊管理', '好友管理', '申请管理']) {
    if (name !== '群聊管理') await navigate(name);
    const filterBox=name==='申请管理'?page.locator('.inbox-body').getByRole('searchbox'):search;
    await filterBox.fill('对象12');
    await text('对象12').filter({visible:true}).last().waitFor();
    const response = page.waitForResponse(r => name === '申请管理' ? r.url().endsWith('/api/social') : r.url().includes('/api/contacts?') && r.request().method() === 'POST');
    if(name!=='申请管理')await page.locator('.contact-menu-trigger').click();
    await text('刷新列表').click();
    await response;
    await text('正在与适配器通信…').waitFor({ state: 'hidden' });
    check((await filterBox.inputValue()) === '对象12', 'refresh cleared ' + name);
  }
  await page.getByRole('button', { name: /同意 · 对象12/ }).click();
  await page.getByRole('dialog', { name: '同意 · 对象12' }).waitFor();
  await page.keyboard.press('Escape');
  let submittedDecisions = 0;
  const mockDecision = async route => {
    const body = route.request().postDataJSON();
    check(body.op==='decide' && body.id==='112' && body.value===false,'wrong request decision');
    submittedDecisions++;
    await route.fulfill({status:503,json:{message:'模拟审批超时'}});
  };
  await page.route('**/api/social', mockDecision);
  await page.getByRole('button',{name:/拒绝 · 对象12/}).click();
  await text('确认拒绝',page.getByRole('dialog')).click();
  const ambiguous = page.getByRole('status').filter({hasText:/对象12.*拒绝结果未确认/});
  await ambiguous.waitFor();
  await page.waitForFunction(()=>document.activeElement?.textContent.includes('拒绝结果未确认') && document.activeElement.getAttribute('role')==='status');
  check(submittedDecisions===1 && !(await page.getByRole('button',{name:/同意 · 对象12|拒绝 · 对象12/}).count()),'ambiguous decision still actionable');
  await page.unroute('**/api/social',mockDecision);
  await page.getByLabel('显示已处理申请').check();
  await text('已处理示例').waitFor();
  check(await page.getByRole('button',{name:/同意 · 已处理示例|拒绝 · 已处理示例/}).count()===0,'已处理的申请不能重审');
  await navigate('好友管理');
  await text('对象12').filter({visible:true}).last().waitFor();
  check((await search.inputValue()) === '对象12', 'lost query after navigation');
  await sendDemo('发送私信', 'sendUser');
  await search.fill(' 对象12 ');
  await text('对象12').filter({visible:true}).last().waitFor();
  await search.fill('');
  await text('对象30').first().scrollIntoViewIfNeeded();
  await navigate('群聊管理');
  await text('对象12').filter({visible:true}).last().waitFor();
  await navigate('好友管理');
  await text('对象30').first().waitFor();
  let galleryState;
  await page.route('**/api/state', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.commands = Array.from({ length: 17 }, (_, i) => ({ id: 'test-' + i, app: 'demo', trigger: '/demo' + i, kind: '精确' }));
    galleryState = json;
    json.data.assets = ['a', 'b'].map(x => x.repeat(64) + '.png');
    await route.fulfill({ response, json });
  });
  const assetPath = '**/api/assets/*';
  await page.route(assetPath, r => r.fulfill({ status: 404, body: '' }));
  await page.reload();
  await page.locator('nav .links').waitFor();
  await navigate('素材库');
  await page
    .getByRole('button', { name: /查看素材/ })
    .first()
    .click();
  const picture = page.getByRole('dialog', { name: '素材预览' });
  await text('重试加载', picture).waitFor();
  await page.unroute(assetPath);
  await page.route(assetPath, r =>
    r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>' })
  );
  await auditDialog(picture,text('重试加载', picture));
  await text('重试加载', picture).click();
  await picture.getByRole('img').waitFor();
  await picture.locator('img').evaluate(img => img.decode());
  await text('下一张', picture).click();
  await text('2 / 2', picture).waitFor();
  check(await picture.evaluate(el => el.contains(document.activeElement)), 'gallery lost focus');
  await page.keyboard.press('ArrowLeft');
  await text('1 / 2', picture).waitFor();
  await page.keyboard.press('Escape');
  check(!(await text('指令中心').count()) && !(await text('帮助菜单').count()), 'stale navigation');
  const assetSearch = page.getByPlaceholder('搜索文件名或引用名称');
  await assetSearch.fill('没有这个文件');
  await text('暂无匹配的素材').waitFor();
  const uploadId = 'c'.repeat(64) + '.png';
  const fileUpload = page.locator('main input[type=file]').first();
  await fileUpload.focus();
  check(await fileUpload.evaluate(el => el===document.activeElement && el.closest('label').matches(':focus-within')), 'upload focus missing');
  for (const [fileType,reason] of [['image/png','文件为空，请重新选择图片。'],['text/plain','请选择 PNG、JPEG、WebP 或 GIF 图片。']]) {
    await fileUpload.evaluate((input,type)=>{
      const transfer = new DataTransfer();
      transfer.items.add(new File(type==='image/png'?[]:['demo'],'bad.txt',{type}));
      input.files=transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    },fileType);
    await text(reason).waitFor();
    await text('知道了',page.getByRole('alertdialog')).click();
    check(await fileUpload.inputValue()==='','invalid upload remains selected');
  }
  const uploadFixture = () => fileUpload.evaluate(input => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['fixture'],'test.png',{type:'image/png'}));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.route('**/api/upload', async route => {
    await route.fulfill({status:503,json:{message:'模拟图片上传失败'}});
  }, {times:1});
  await uploadFixture();
  await page.getByText(/模拟图片上传失败/).first().waitFor();
  check(await assetSearch.inputValue() === '没有这个文件','素材筛选状态错误');
  await page.route('**/api/upload', async route => {
    const json = structuredClone(galleryState);
    json.data.assets = ['a','b','c'].map(x=>x.repeat(64)+'.png');
    json.data.uploaded = uploadId;
    await route.fulfill({json});
  },{times:1});
  await uploadFixture();
  await page.getByText('图片已入库',{exact:true}).first().waitFor();
  check(await assetSearch.inputValue() === uploadId,'素材筛选状态错误');
  check(await page.getByRole('button',{name:/查看素材/}).count() === 1);
  await text('重置筛选').click();
  check(await page.getByRole('button',{name:/查看素材/}).count() === 3);
  await navigate('应用指令');
  check(!(await text('＋ 新增指令').count()), 'custom controls in application commands');
  await text('/demo16').scrollIntoViewIfNeeded();
  await text('/demo16').waitFor();
  check(await page.locator('.app-command').count()===17,'command list not continuous');
  await navigate('素材库');
  await navigate('应用指令');
  await text('/demo16').waitFor();
  const commandSearch = page.getByPlaceholder('搜索指令、描述或应用');
  await commandSearch.fill('DEMO   /demo0');
  await text('匹配 1 条应用指令').waitFor();
  await navigate('素材库');
  await navigate('应用指令');
  check(await commandSearch.inputValue() === 'DEMO   /demo0','command query lost');
  await commandSearch.fill('missing-application');
  await text('没有匹配的应用指令').waitFor();
  await commandSearch.press('Escape');
  await text('应用指令 · 17').waitFor();
  check(await commandSearch.evaluate(el=>document.activeElement===el),'search reset focus lost');
  await commandSearch.fill('/demo0');
  await text('/demo0').waitFor();
  await navigate('自定义指令');
  check(!(await text('/demo0').count()), 'application commands in custom commands');
  await text('＋ 新增指令').click();
  const newCommand = page.getByRole('dialog', { name: '新增指令' });
  await page.setViewportSize({ width: 320, height: 812 });
  await text('回复气泡', newCommand).click();
  await text('新增气泡', newCommand).click();
  await canvas.getByLabel('气泡画布').waitFor();
  await text('取消', canvas).click();
  check((await newCommand.locator('.bubble-list li').count()) === 0, 'cancel persisted bubble');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1366, height: 840 });
  await text('＋ 新增指令').click();
  await text('新增气泡', newCommand).click();
  await canvas.getByLabel('回复文字').fill('触屏甲');
  {
    await page.setViewportSize({ width: 375, height: 812 });
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const point = async (el, offset = 0.5) => {
      const r = await el.boundingBox();
      return { x: r.x + r.width * offset, y: r.y + r.height / 2 };
    };
    const gesture = async (target, dest, cancel = false) => {
      const start = await point(target);
      const send = (type, pt) => session.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [pt] : [] });
      await send('touchStart', start);
      if (dest) {
        for (let i = 1; i <= 5; i++) await send('touchMove', { x: start.x + ((dest.x - start.x) * i) / 5, y: start.y + ((dest.y - start.y) * i) / 5 });
      }
      await send(cancel ? 'touchCancel' : 'touchEnd');
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
    };
    await text('积木', canvas.getByRole('group', { name: '气泡面板' })).click();
    const toolText = canvas.getByRole('button', { name: '添加文字', exact: true });
    // Wait for the mobile panel to settle before sending viewport coordinates.
    await toolText.click({ trial: true });
    await gesture(toolText);
    check((await pieces.count()) === 2 && (await pieces.last().getAttribute('data-kind')) === 'text', 'touch tap add');
    await canvas.getByLabel('回复文字').fill('触屏乙');
    await gesture(pieces.last(), await point(pieces.first(), 0.1), true);
    check((await pieces.first().innerText()) === '触屏甲', 'touch cancel reordered');
    await gesture(pieces.last(), await point(pieces.first(), 0.1));
    check((await pieces.first().innerText()) === '触屏乙', 'touch reorder');
    await gesture(pieces.last(), await point(removal));
    check((await pieces.count()) === 1 && (await pieces.first().innerText()) === '触屏乙', 'touch removed wrong block');
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await session.detach();
    await text('取消', canvas).click();
    await answer('放弃修改');
    await page.setViewportSize({ width: 1366, height: 840 });
    await text('新增气泡', newCommand).click();
  }
  {
    await canvas.getByLabel('回复文字').fill('保留的正文');
    const problems = [];
    const expectState = (ok, label) => {
      if (!ok) problems.push(label);
    };
    const tool = name => canvas.getByRole('button', { name: '添加' + name, exact: true });
    const undo = () => text('撤销', canvas).click();
    const redo = () => text('重做', canvas).click();
    const active = canvas.locator('[data-child][aria-pressed=true]');
    const panel = () => canvas.locator('.workspace').getAttribute('data-panel');
    const field = canvas.getByLabel('文字内容');
    await tool('Markdown').click();
    for (const value of ['甲', '乙', '丙']) {
      await mdTool('文字').click();
      await field.fill(value);
    }
    const parts = groups.first().locator('[data-child]');
    await parts.first().dragTo(removal);
    expectState((await active.count()) === 1 && (await active.innerText()) === '丙', 'removing sibling dropped child selection');
    await undo();
    expectState((await active.count()) === 1 && (await active.innerText()) === '丙', 'undo lost child selection');
    await parts.last().click();
    await pieces.first().dragTo(removal);
    expectState((await active.count()) === 1 && (await active.innerText()) === '丙', 'removing other parent dropped child selection');
    await undo();
    await parts.last().click();
    await canvas.getByLabel('向前移动').click();
    expectState((await parts.nth(1).innerText()) === '丙' && (await active.innerText()) === '丙', 'child arrow selection');
    await undo();
    await redo();
    expectState((await active.count()) === 1 && (await active.innerText()) === '丙', 'redo lost moved child');
    await groups.first().locator('.nest-header').click();
    await allTools.click();
    await tool('Markdown').click();
    await parts.nth(1).dragTo(groups.last());
    expectState((await groups.last().locator('[data-child]').innerText()) === '丙' && (await field.inputValue()) === '丙', 'cross Markdown move');
    await text('移除子积木', blocks).click();
    expectState(!(await groups.last().locator('[data-child]').count()) && (await allTools.isVisible()), 'empty Markdown selection');
    await undo();
    expectState((await active.count()) === 1 && (await active.innerText()) === '丙', 'undo last child deletion');
    await groups.last().locator('.nest-header').click();
    await text('移除', blocks).click();
    await groups.first().locator('.nest-header').click();
    await text('移除', blocks).click();
    expectState((await panel()) === 'properties' && (await canvas.getByLabel('回复文字').isVisible()), 'stale panel after parent deletion');
    await page.setViewportSize({ width: 375, height: 812 });
    await text('移除', blocks).click();
    expectState(
      (await tool('Markdown').isVisible()) && !(await pieces.count()) && (await text('应用气泡', canvas).isDisabled()),
      'empty mobile canvas hid palette'
    );
    await undo();
    expectState(await canvas.getByLabel('回复文字').isVisible(), 'undo empty canvas');
    await redo();
    await page.setViewportSize({ width: 1366, height: 840 });
    await tool('文字').click();
    await canvas.getByLabel('回复文字').fill('继续编辑');
    for (const label of ['图片', '@发送者', '@指定用户', '链接', '卡片', '音频', '视频', '附件', '指令目录']) {
      await tool(label).click();
      check((await pieces.count()) === 2 && (await pieces.last().getAttribute('aria-pressed')) === 'true', 'selection after adding ' + label);
      await pieces.first().click();
      await pieces.last().dragTo(removal);
      check((await pieces.count()) === 1 && (await canvas.getByLabel('回复文字').inputValue()) === '继续编辑', 'wrong drop deletion ' + label);
    }
    await tool('下拉选择').click();
    const addOption = canvas.getByLabel('拖入选项');
    for (const option of ['西湖', '黄山']) {
      await addOption.click();
      await canvas.getByLabel('选项文字').fill(option);
    }
    await allTools.click();
    await tool('下拉选择').click();
    await parts.first().dragTo(groups.last());
    check((await canvas.getByLabel('选项文字').inputValue()) === '西湖', 'cross select lost option');
    await groups.first().locator('[data-child]').click();
    await groups.last().locator('[data-child]').dragTo(removal);
    check((await canvas.getByLabel('选项文字').inputValue()) === '黄山', 'foreign child removed selection');
    await text('移除选项', blocks).click();
    check(!(await groups.locator('[data-child]').count()) && (await groups.count()) === 2, 'delete last option removed parent');
    await undo();
    check((await canvas.getByLabel('选项文字').inputValue()) === '黄山', 'undo select lost option');
    await allTools.click();
    await tool('文字').click();
    check(await text('重做', canvas).isDisabled(), 'new edit retained redo');
    check(!problems.length, problems.join(', '));
    await text('取消', canvas).click();
    await answer('放弃修改');
  }
  const scopeChoice = (form, name) => form.getByRole('group', { name: '会话范围' }).getByRole('button', { name, exact: true });
  check((await scopeChoice(newCommand, '群聊和私聊').getAttribute('aria-pressed')) === 'true', 'default command scope');
  await scopeChoice(newCommand, '仅群聊').click();
  await newCommand.getByRole('textbox', { name: '触发词', exact: true }).fill('/帮助');
  await text('新增气泡', newCommand).click();
  // Leaving the only container clears the selection, not the bubble or its parent form.
  await canvas.getByLabel('回复文字').fill('');
  for (const name of ['Markdown', '按钮组', '下拉选择']) {
    await canvas.getByRole('button', { name: '添加' + name, exact: true }).click();
    check((await pieces.count()) === 1, 'expected a single ' + name);
    await allTools.click();
    check(!(await text('自定义指令加载失败').count()), 'page boundary triggered leaving single ' + name);
    await canvas.getByRole('group', { name: '消息积木' }).waitFor();
    check((await pieces.count()) === 1 && (await newCommand.isVisible()), 'return lost ' + name);
    await canvas.locator('.nest-header').click();
    await canvas.locator('.canvas-bubble').click({ position: { x: 10, y: 450 } });
    await canvas.getByRole('group', { name: '消息积木' }).waitFor();
    await text('撤销', canvas).click();
  }
  check((await newCommand.getByRole('textbox', { name: '触发词', exact: true }).inputValue()) === '/帮助', 'return lost command draft');
  await canvas.getByLabel('回复文字').fill('可用指令');
  await canvas.getByRole('button', { name: '添加指令目录', exact: true }).click();
  check((await canvas.getByLabel('回复文字').inputValue()) === '{{help.commands}}', 'catalog block missing');
  await text('应用气泡', canvas).click();
  const commandWrites = [];
  await page.route('**/api/rules',async route => {
    commandWrites.push(route.request().postDataJSON());
    await route.fulfill({status:409,json:{message:'模拟指令版本冲突，请重新加载'}});
  },{times:1});
  await text('保存指令', newCommand).click();
  const conflict = newCommand.getByRole('alert').filter({hasText:'模拟指令版本冲突'});
  await conflict.waitFor();
  check(await conflict.evaluate(el => {
    const r=el.getBoundingClientRect();
    return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth;
  }),'command conflict outside viewport');
  check(await newCommand.getByRole('textbox',{name:'触发词',exact:true}).inputValue()==='/帮助','command conflict lost trigger');
  check(await guard(),'conflicted command lost draft guard');
  check(commandWrites.length === 1,'command retried without confirmation');
  await text('保存指令', newCommand).click();
  await newCommand.waitFor({ state: 'hidden' });
  await page.getByPlaceholder('搜索触发词、别名或回复内容').fill('/帮助');
  await text('/帮助').waitFor();
  await text('编辑').click();
  const savedCommand = page.getByRole('dialog', { name: '编辑指令' });
  await savedCommand.waitFor();
  check((await scopeChoice(savedCommand, '仅群聊').getAttribute('aria-pressed')) === 'true', 'group scope did not persist');
  await page.setViewportSize({ width: 320, height: 812 });
  await scopeChoice(savedCommand, '仅私聊').click();
  await text('回复气泡', savedCommand).click();
  check(await savedCommand.evaluate(el => el.scrollWidth <= el.clientWidth), 'mobile command scope overflow');
  await text('编辑气泡').click();
  await canvas.getByLabel('气泡画布').waitFor();
  await text('积木', canvas.getByRole('group', { name: '气泡面板' })).click();
  await canvas.getByRole('button', { name: '添加图片', exact: true }).click();
  await text('自行设计', canvas).click();
  const studio = page.getByRole('dialog', { name: '图片设计器' });
  check(await studio.evaluate(el => getComputedStyle(el).position === 'fixed' && el.clientWidth >= innerWidth - 2), 'studio stylesheet missing');
  await studio.getByText(/^图层 ·/).click();
  await text('＋ 色块', studio).click();
  const editHistory = studio.getByRole('group', { name: '编辑历史' });
  await text('撤销', editHistory).click();
  await text('重做', editHistory).click();
  check(await studio.evaluate(x => x.scrollWidth <= x.clientWidth), 'mobile studio overflows');
  await page.keyboard.press('Escape');
  await answer('取消');
  await text('应用到回复', studio).click();
  await studio.waitFor({ state: 'hidden' });
  await canvas.getByLabel('编辑设计图').waitFor();
  await text('积木', canvas.getByRole('group', { name: '气泡面板' })).click();
  await canvas.getByRole('button', { name: '添加图片', exact: true }).click();
  await canvas.getByLabel('在线图片地址').fill(new URL('./assets/lemon.svg', page.url()).href);
  await text('查看预览', canvas).click();
  const galleryPlatform = canvas.getByLabel('预览平台');
  for (const [id, size] of [
    ['qq-bot', 2],
    ['onebot', 1],
    ['qq-text', 2]
  ]) {
    await galleryPlatform.selectOption(id);
    check((await canvas.locator('.delivery-preview .bubble').count()) === size, 'gallery preview ' + id);
  }
  await text('返回编辑', canvas).click();
  await text('取消', canvas).click();
  await answer('放弃修改');
  await canvas.waitFor({ state: 'hidden' });
  check((await page.locator('.bubble-list li').count()) === 1, 'cancel changed help bubbles');
  await text('编辑气泡', savedCommand).click();
  await text('积木', canvas.getByRole('group', { name: '气泡面板' })).click();
  await canvas.getByRole('button', { name: '添加Markdown', exact: true }).click();
  await mdTool('图片').click();
  const urlInput = canvas.getByLabel('在线图片地址');
  const imageUrl = new URL('./assets/lemon.svg', page.url()).href;
  const width = canvas.getByLabel('显示宽度', { exact: true });
  const height = canvas.getByLabel('显示高度', { exact: true });
  const imageSize = async () => (await width.inputValue()) + 'x' + (await height.inputValue());
  check((await imageSize()) === '208x320', 'Markdown URL default size');
  await urlInput.fill(imageUrl);
  await width.fill('0');
  check(await text('应用气泡', canvas).isDisabled(), 'invalid width was allowed');
  await text('恢复默认', canvas).click();
  check((await imageSize()) === '208x320', 'reset URL dimensions');
  await width.fill('150');
  await height.fill('100');
  await text('自行设计', canvas).click();
  await text('取消', studio).click();
  check((await urlInput.inputValue()) === imageUrl, 'cancel lost Markdown URL');
  await text('自行设计', canvas).click();
  await text('应用到回复', studio).click();
  await canvas.getByLabel('编辑设计图').waitFor();
  const nestedImage = canvas.locator('[data-md=image] img[alt="设计图实时预览"]');
  await nestedImage.waitFor();
  const canvasLabel = await canvas.getByLabel('编辑设计图').innerText();
  check(canvasLabel.includes((await imageSize()).replace('x', ' × ')), 'design should use canvas dimensions');
  await width.fill('120');
  await height.fill('80');
  check(await canvas.evaluate(x => x.scrollWidth <= x.clientWidth), 'mobile Markdown design overflow');
  await text('图片 URL', canvas).click();
  await urlInput.waitFor();
  check((await urlInput.inputValue()) === imageUrl && (await imageSize()) === '150x100', 'switch lost Markdown URL or dimensions');
  await text('自行设计', canvas).click();
  await nestedImage.waitFor();
  await text('查看预览', canvas).click();
  const platformSelect = canvas.getByLabel('预览平台');
  await platformSelect.selectOption('qq-bot');
  check(await canvas.locator('.md-picture').evaluate(el => el.offsetWidth === 120 && el.offsetHeight === 80), 'Markdown preview dimensions');
  check(!(await canvas.getByLabel('预判账号').count()), 'unexpected local robot selector');
  await text('素材 100 / 100', canvas).waitFor();
  check((await canvas.innerText()).includes('剩余额度可能不足'), 'missing quota warning');
  await text('刷新额度', canvas).click();
  await text('额度查询失败，请重试', canvas).waitFor();
  check(!(await text('素材 100 / 100', canvas).count()), 'failed refresh kept a stale quota');
  check((await page.locator('.client-head [aria-pressed=true]').getAttribute('data-account')) === 'full', 'failed refresh discarded selection');
  await text('刷新额度', canvas).click();
  await text('素材 100 / 100', canvas).waitFor();
  await platformSelect.selectOption('discord');
  check((await canvas.locator('.delivery-preview .bubble').count()) === 2, 'Discord should send text then image');
  await platformSelect.selectOption('onebot');
  check((await canvas.locator('.delivery-preview .bubble').count()) === 1, 'OneBot should use segments');
  check(await canvas.evaluate(x => x.scrollWidth <= x.clientWidth), 'mobile platform preview overflow');
  await text('返回编辑', canvas).click();
  await nestedImage.waitFor();
  await page.setViewportSize({ width: 1366, height: 840 });
  const provideImage = async (target, type) => {
    await target.evaluate(async (el, type) => {
      const data = new DataTransfer();
      const pic = document.createElement('canvas');
      const blob = await new Promise(resolve => pic.toBlob(resolve));
      data.items.add(new File([blob], 'test.png', { type: 'image/png' }));
      const opts = { bubbles: true, cancelable: true };
      if (type === 'paste') el.dispatchEvent(new ClipboardEvent('paste', { ...opts, clipboardData: data }));
      else {
        const r = el.getBoundingClientRect();
        for (const event of ['dragover', 'drop'])
          el.dispatchEvent(new DragEvent(event, { ...opts, clientX: r.left + 4, clientY: r.top + 4, dataTransfer: data }));
      }
    }, type);
  };
  await provideImage(nestedImage, 'paste');
  await urlInput.waitFor();
  check((await md.locator('[data-md=image]').count()) === 1, 'paste should replace selected child');
  await text('撤销', canvas).click();
  await nestedImage.waitFor();
  await provideImage(nestedImage, 'drop');
  await md.locator('[data-md=image]').nth(1).waitFor();
  check(!(await canvas.locator('.canvas-piece[data-kind=image]').count()), 'drop escaped Markdown');
  await text('撤销', canvas).click();
  await nestedImage.waitFor();
  await md.locator('.nest-header').click();
  await provideImage(md, 'paste');
  await md.locator('[data-md=image]').nth(1).waitFor();
  await text('撤销', canvas).click();
  await nestedImage.waitFor();
  await text('应用气泡', canvas).click();
  await text('保存指令', savedCommand).click();
  await savedCommand.waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1366, height: 840 });
  await text('编辑').click();
  await text('编辑气泡', savedCommand).click();
  await nestedImage.click();
  check((await imageSize()) === '120x80', 'design dimensions lost after save');
  await nestedImage.dblclick();
  await studio.waitFor();
  await text('取消', studio).click();
  await text('取消', canvas).click();
  check((await scopeChoice(savedCommand, '仅私聊').getAttribute('aria-pressed')) === 'true', 'private scope did not persist');
  await page.keyboard.press('Escape');
  await savedCommand.waitFor({ state: 'hidden' });
  {
    const commands = page.getByRole('dialog', { name: '导出自定义指令' });
    const importer = page.getByRole('dialog', { name: '导入自定义指令' });
    const transferButton = name => page.getByRole('button', { name, exact: true });
    await transferButton('导出').click();
    check(await commands.getByLabel('导出 /帮助').isChecked(), 'filtered export omitted command');
    const [download] = await Promise.all([page.waitForEvent('download'), text('导出所选 · 1', commands).click()]);
    const file = await download.path();
    const selectFile = async () => {
      await transferButton('导入').click();
      await importer.locator('input[type=file]').setInputFiles(file);
    };
    await page.setViewportSize({ width: 320, height: 812 });
    await selectFile();
    await text('跳过', importer).waitFor();
    check(await text('确认导入 · 0', importer).isDisabled(), 'should not overwrite by default');
    await importer.getByLabel('覆盖同名指令').check();
    check(await importer.evaluate(el => el.scrollWidth <= el.clientWidth), 'mobile import overflow');
    await auditDialog(importer,text('确认导入 · 1',importer));
    await text('确认导入 · 1', importer).click();
    await answer('取消');
    await text('取消', importer).click();
    await page.setViewportSize({ width: 1366, height: 840 });
    await transferButton('删除').click();
    await answer('删除');
    await text('/帮助').waitFor({ state: 'hidden' });
    await selectFile();
    await auditDialog(importer,text('确认导入 · 1',importer));
    await text('确认导入 · 1', importer).click();
    await importer.waitFor({ state: 'hidden' });
    await page.getByPlaceholder('搜索触发词、别名或回复内容').fill('/帮助');
    await text('编辑').click();
    check((await scopeChoice(savedCommand, '仅私聊').getAttribute('aria-pressed')) === 'true', 'import lost permission');
    await text('编辑气泡', savedCommand).click();
    await nestedImage.click();
    check((await imageSize()) === '120x80', 'import lost Markdown design');
    await text('取消', canvas).click();
    await page.keyboard.press('Escape');
    await savedCommand.waitFor({ state: 'hidden' });
  }
  const menuCount = await page.locator('nav .links button').count();
  check(menuCount>0,'missing navigation');
  let count = 0;
  for (const width of [1366, 961, 960, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    if (width === 375) {
      await page.locator('nav .menu').click();
      await page.locator('.mobile-navigation .theme').click();
      await page.keyboard.press('Escape');
    }
    for (let i = 0; i < menuCount; i++) {
      await page.locator('nav .menu:visible, nav .links:visible').first().waitFor();
      const mobile = await page.locator('nav .menu').isVisible();
      if (mobile) await page.locator('nav .menu').click();
      const link = page.locator((mobile ? 'dialog' : 'nav') + ' .links button').nth(i);
      const name = await link.getAttribute('aria-label') || await link.innerText();
      await link.click();
      await page.getByRole('main', { name, exact: true }).waitFor();
      await text('正在加载页面…').waitFor({ state: 'hidden' });
      await page.waitForTimeout(100);
      check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflows at ' + width);
      count++;
    }
  }
  check(!errors.length, errors.join(', '));
  return 'passed operations editors, social management and ' + count + ' layouts';
}
