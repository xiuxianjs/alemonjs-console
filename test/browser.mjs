import { bubbleEditor } from './bubble-editor.mjs';
import { checkpoint } from './surface-review.mjs';
import { selectRobot } from './select-robot.mjs';
import { instance } from './instance.mjs';
import {withChrome} from './chrome.mjs';
import assert from 'node:assert/strict';
const app = await instance(true);

try {
  app.fixture.bots[0].features.push('members','mute','kick','rename','leave');
  for (const [Platform, features] of [
    ['discord', ['groups', 'sendGroup', 'channels']],
    ['telegram', ['sendUser', 'sendGroup']],
    ['zulip', ['sendUser','sendGroup']],
    ['qq-bot',['sendUser','sendGroup','channels']]
  ]) {
    app.fixture.bots.push({ Platform, BotId: '42', key: JSON.stringify([Platform, '42']), features, state: 'ready', seen: Date.now() });
  }
  const { sync } = await import('../lib/features/contacts/index.js');
  const a = { platform: 'onebot', botId: '42' };
  const {remember,flush}=await import('../lib/app/lifecycle.js');
  const { recordChat } = await import('../lib/features/contacts/chat.js');
  const address = {...a,scope:'group',id:'777',destination:{scope:'group',id:'777'}};
  const event = {UserId:'333',UserName:'测试成员',MessageText:'网页关闭期间收到的群消息',MessageId:'browser-offline'};
  await recordChat(address,{UserId:'42',IsBot:true,MessageId:'keyboard',MessageText:'通知[按钮]结束'},
    undefined,{plugin:'test-plugin',receipts:['keyboard'],existing:false},[{offset:2,rows:[['查看'],['帮助'],['继续','返回']]}]);
  await recordChat(address,event);
  await recordChat(address,event);
  await recordChat({...address,scope:'user',destination:{scope:'user',id:'777'}},{...event,MessageText:'私聊隔离测试'});
  remember(a,'user','777','会话好友','','',{scope:'user',id:'777'});
  remember(a,'group','777','会话群聊','','',{scope:'group',id:'777'});
  remember({platform:'zulip',botId:'42'},'group','project','话题会话','','',{scope:'group',id:'project',topic:'事故调查'});
  remember({platform:'zulip',botId:'42'},'group','19','旧版会话');
  remember({platform:'discord',botId:'42'},'group','777','频道会话','','',{scope:'channel',id:'777',guildId:'19'});
  for(const [scope,name] of [['user','QQ好友会话'],['group','QQ普通群'],['channel','QQ文字频道'],['direct','QQ频道私信']]){
    remember({platform:'qq-bot',botId:'42'},['user','direct'].includes(scope)?'user':'group','qq-same-id',name,'','',{scope,id:'qq-same-id'});
  }
  await flush();
  const {recordMessage,recordCommand}=await import('../lib/features/statistics/messages.js');
  for(let i=0;i<21;i++) await recordCommand({platform:'onebot',botId:'42',scope:'group',command:'/demo-'+i,kind:'custom',app:'test-catalog',outcome:'denied'});
  await recordCommand({platform:'onebot',botId:'42',scope:'group',command:'/sample',kind:'custom',app:'demo',outcome:'completed'});
  await recordMessage({name:'message.create',reason:'completed',event:{Platform:'onebot',BotId:'42',UserId:'9',MessageId:'stat'}});
  const {pushCall,tickReports}=await import('../lib/features/contacts/push.js')
  const defaults=await pushCall('getContactSyncReportSchedule',{...a,period:'day',kind:'friends'})
  const scheduled=await pushCall('setContactSyncReportSchedule',{...defaults,enabled:true,retries:0,confirm:true,targets:[{scope:'user',id:'67',sender:{platform:'icqq',botId:'test-offline'}}]})
  await tickReports(scheduled.nextAt)
  await sync(a,'friends',async()=>[{id:'19',name:'柠檬',note:'测试好友'}]);
  for(let i=0;i<3;i++)await assert.rejects(sync(a,'friends',async()=>{throw Error('ETIMEDOUT mock-private-token')}));
  await sync({platform:'telegram',botId:'stored'},'friends',async()=>[{id:'55',name:'离线示例'}]);
  await sync(a, 'groups', async () => [{ id: '19', name: '测试群', note: '1' }]);
  await sync({ ...a, groupId: '19' }, 'members', async () => [{ id: '16', name: '已同步成员', note: 'member', role: 'member' }]);
  const { incoming } = await import('../lib/features/groups/records.js');
  const { groupPlatform } = await import('../lib/features/groups/platform.js');
  const { observe } = await import('../lib/features/contacts/worker.js');
  const { platform } = await import('../lib/infrastructure/platform.js');
  const { sql } = await import('../lib/infrastructure/sql.js');
  const { directory } = await import('../lib/features/groups/rules.js');
  const joinedAt = Date.now() - 40 * 86400000,
    kicks = [];
  await (await sql()).coverage.create({ id: directory({ ...a, groupId: '19' }), since: joinedAt - 86400000 });
  const fetch = platform.fetchList;
  platform.fetchList = async (...args) =>
    args[1] === 'members' && args[2] === '19'
      ? { rows: [{ id: '16', name: '已同步成员', role: 'member', note: 'member', joinedAt }], partial: false }
      : fetch(...args);
  groupPlatform.info = async (g, id) => ({ joinedAt, role: id === g.botId ? 'admin' : 'member', protected: false });
  groupPlatform.punish = async (g, u, action) => {
    kicks.push([g.groupId, u, action]);
    return true;
  };
  const { trackSpeaker } = await import('../lib/features/groups/stats.js');
  await trackSpeaker({ ...a, groupId: '19' }, '81', '测试旧昵称', true, 'old');
  await trackSpeaker({ ...a, groupId: '19' }, '81', '测试新昵称', true, 'new');
  const { legacyFixture } = await import('./legacy.mjs');
  legacyFixture('19');
  const decisions = [];
  groupPlatform.decide = async (data) => {
    decisions.push(data);
    return true;
  };
  observe(a, 'connection.ready');
  await incoming(
    { ...a, groupId: '19' },
    { UserId: '77', UserName: '测试申请人', value: { flag: 'fixture-request', comment: '同学推荐' } }
  );
  const { operations } = await import('../lib/features/groups/api.js');
  for (const platform of ['discord', 'kook', 'douyin']) observe({ platform, botId: '42' }, 'connection.ready');
  operations.listGroupChannels = async () => ({ partial: false, items: [{ id: '501', text: true, name: '群管通知' }] });
  operations.listGroupRoles = async () => ({ partial: false, items: [{ id: '22', locked: false, name: '新朋友' }] });
  operations.searchGroupMembers = async () => ({ partial: false, items: [{ id: '81', name: '成员示例' }] });
  assert.equal(await withChrome(async page=>{
    await page.goto(app.url);
    return verify(page,app.password,process.env.CONSOLE_SCREENSHOT||'',app.url);
  }), 'passed');
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].userId, '77');
  assert.equal(decisions[0].approve, true);
  assert.deepEqual(
    app.fixture.sends.slice(0,8).map((x) => [x.op, x.bot, x.user ?? x.group, x.confirm]),
    [
      ['sendUser', app.fixture.bots[0].key, '19', true],
      ['sendGroup', app.fixture.bots[0].key, '19', true],
      ['sendGroup', app.fixture.bots[1].key, '501', true],
      ['sendGroup', app.fixture.bots[2].key, '-822', true],
      ['sendUser', app.fixture.bots[0].key, '777', true],
      ['sendGroup', app.fixture.bots[0].key, '777', true],
      ['sendGroup', app.fixture.bots[1].key, '777', true],
      ['sendGroup', app.fixture.bots[3].key, 'project', true]
    ]
  );
  assert.equal(app.fixture.sends[2].channel, true);
  assert.equal(app.fixture.sends[2].guildId, '19');
  assert.deepEqual(app.fixture.sends.slice(8).map(r=>[r.bot,r.deliveryScope,r.user??r.group]),['c2c','group','channel','direct'].map(scope=>[app.fixture.bots[4].key,scope,'qq-same-id']));
  assert.equal(app.fixture.sends[6].channel,true);
  assert.equal(app.fixture.sends[6].guildId,'19');
  assert.equal(app.fixture.sends[7].topic,'事故调查');
  assert.deepEqual(kicks, [['19', '16', 'kick']]);
  console.log(
    'passed: migration, summary, filters, cleanup preview, cancel, confirm, access, group rules, approval, login, list sync, private and group targets, recent, mobile'
  );
} finally {
  await app.close();
}
async function verify(page, password, screenshot, entryUrl) {
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const text = (name, root = page) => root.getByText(name, { exact: true });
  async function contactAction(name) {
    const menu=page.locator('.contact-menu');
    if(!await menu.isVisible()) await page.locator('.contact-menu-trigger').click();
    await text(name,menu).click();
  }
  const nav = async name => {
    const tab = { '群聊管理': '群聊', '好友管理': '好友' }[name];
    const links = page.locator('nav .links');
    if (tab) {
      await text('联系人',links).click();
      await page.locator('main').getByRole('button',{name:tab,exact:true}).click();
      await page.locator('.contact-book').waitFor();
      const tools=page.getByRole('button',{name:'名单工具',exact:true});
      if (await tools.count()) {
        await tools.click();
        await page.locator('.contact-layout.with-tools').waitFor();
      }
    } else await text(name, links).click();
  };
  await page.setViewportSize({ width: 1366, height: 840 });
  const login = await page.request.post(new URL('/api/console/auth-login', page.url()).href, {
    data: { method: 'password', value: password }
  });
  if (!login.ok()) throw Error('框架登录失败');
  // Anonymous navigation may already have redirected to the framework login page.
  await page.goto(entryUrl);
  await page.locator('nav .links').waitFor();
  if (await page.locator('#credential').count()) throw Error('插件不应重复登录');
  const monitor=page.locator('.robot-monitor');
  await monitor.getByText('事件循环延迟 P99').waitFor();
  await checkpoint(page, 1, '运营概览');
  await monitor.getByRole('button',{name:'刷新运行状态'}).click();
  await monitor.getByRole('button',{name:'账号与应用明细'}).click();
  await monitor.getByText('本分钟处理异常',{exact:true}).waitFor();
  await checkpoint(page, 29, '账号与应用明细');
  await page.keyboard.press('Escape');
  const avatar = page.locator('.bot-avatar:visible');
  await avatar.waitFor();
  await avatar.click();
  await page.locator('.client-head .client-popup:visible').waitFor();
  await checkpoint(page, 30, '机器人账号菜单');
  const accounts = page.locator('.client-head .robot-options');
  assert.ok(await accounts.evaluate(el => el.scrollHeight > el.clientHeight));
  await accounts.locator('button').last().focus();
  assert.ok(await page.locator('.robot-tools').evaluate(el => {
    const box = el.getBoundingClientRect();
    return box.bottom <= el.parentElement.getBoundingClientRect().bottom + 1;
  }));
  await page.keyboard.press('Escape');
  await page.locator('.client-head .client-popup').waitFor({state:'hidden'});
  assert.ok(await page.locator('.client-head summary').evaluate(el => el === document.activeElement));
  const warning=page.getByText(/自动同步异常 · /).first();
  await warning.click();
  await text('查看与处理').first().click();
  const alertDialog=page.getByRole('dialog',{name:'自动同步策略',exact:true});
  await alertDialog.getByText(/平台请求超时/).waitFor();
  await checkpoint(page, 35, '同步异常处理');
  if((await alertDialog.innerText()).includes('mock-private-token'))throw Error('泄露原始错误');
  await text('确认异常',alertDialog).click();
  await text('已确认本次异常',alertDialog).waitFor();
  await alertDialog.getByRole('button',{name:'关闭'}).click();
  await warning.waitFor({state:'hidden'});
  await checkpoint(page, 38, '异常确认后顶栏');
  assert.equal(await text('群管中心', page.locator('nav')).count(), 0);
  await nav('群聊管理');
  const manage = name => page.getByRole('button', { name, exact: true }).click();
  const searchGroup = page.getByPlaceholder('搜索名称或 ID');
  await manage('群管理');
  await page.waitForURL('**/#/moderation?platform=onebot&botId=42&groupId=19');
  await page.reload();
  await text('累计处置').waitFor();
  await checkpoint(page, 13, '群概览');
  const sections = page.getByRole('group', { name: '群管理功能' });
  assert.deepEqual(await sections.locator('button').allTextContents(), ['群概览','群管理设置','入群申请','成员管理','活跃统计','处置记录']);
  await manage('返回群列表');
  await searchGroup.fill('测试群');
  await manage('群管理');
  await text('累计处置').waitFor();
  await page.goBack();
  await page.waitForFunction(() => document.querySelector('input[placeholder="搜索名称或 ID"]')?.value === '测试群');
  await searchGroup.fill('');
  await page.goForward();
  await sections.getByText('处置记录', { exact: true }).waitFor();
  let capabilityReads = 0;
  const countChecks = request => {
    if (request.url().endsWith('/getGroupCapabilities')) capabilityReads++;
  };
  page.on('request', countChecks);
  await manage('处置记录');
  const recordState = page.getByLabel('筛选记录状态');
  await recordState.selectOption('confirmed');
  const recordControl = await recordState.elementHandle();
  await manage('处置记录');
  assert.equal(await recordState.inputValue(), 'confirmed');
  assert.ok(await recordControl.evaluate(el => el.isConnected));
  await manage('群管理设置');
  const saveGroup = page.getByRole('button', { name: '保存分群配置', exact: true });
  const saveNode = await saveGroup.elementHandle();
  assert.equal(capabilityReads, 0);
  let resumeRules;
  const pausedRules = new Promise(resolve => { resumeRules = resolve; });
  await page.route('**/api/groups/getGroupRules', async route => {
    await pausedRules;
    await route.continue();
  }, { times: 1 });
  const waiting = page.waitForRequest('**/api/groups/getGroupRules');
  const rulesDone = page.waitForResponse('**/api/groups/getGroupRules');
  await manage('刷新本群');
  await waiting;
  try {
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(el => el.textContent === '刷新本群' && el.disabled));
    assert.ok(await saveNode.evaluate(el => el.isConnected));
  } finally {
    resumeRules();
  }
  await rulesDone;
  assert.equal(capabilityReads, 1);
  page.off('request', countChecks);
  await page.getByRole("button",{name:"群聊互动",exact:true}).click();
  await text("启用本群互动与发言统计").click();
  for(const name of ['/柠檬互动 · 本群菜单','/柠檬活跃榜 · 持续参与','/柠檬我的群名片 · 个人足迹','/柠檬群年度报告 · 全群回顾','/柠檬我的年度报告 · 本人回顾'])await text(name).click();
  await text('/柠檬群周报').click();
  await text('自动推送到本群').click();
  await page.getByLabel('群周报推送日期').selectOption('3');
  await page.getByLabel('群周报推送时间').fill('10:32');
  await text('活跃高峰').click();
  await text("保存分群配置").click();
  await text("确认保存",page.getByRole("alertdialog")).click();
  await text("本群配置已保存").waitFor();
  await verifyRankingScroll(page);
  await page.getByLabel("互动统计周期").selectOption("week");
  await text("该时段暂无发言记录").waitFor();
  await page.getByText(/活跃榜按活跃天数/).waitFor();
  await page.getByLabel("年度报告年份").selectOption({ index: 1 });
  await text("本年度暂无发言记录").waitFor();
  await text('预览群周报').click();
  await page.getByAltText('群周报卡片').waitFor();
  await checkpoint(page, 41, '群周报预览');
  await page.getByLabel('筛选报表类型').selectOption('weekly');
  await page.getByLabel('推送开始时间').fill('2024-01-01T10:00');
  await page.getByLabel('推送结束时间').fill('2023-01-01T10:00');
  await text('结束时间须晚于开始时间').waitFor();
  await page.getByLabel('推送结束时间').fill('');
  await text('测试发送').click();
  await text('确认发送',page.getByRole('alertdialog')).click();
  await page.locator('article').filter({hasText:'群周报 · 测试'}).first().waitFor();
  await page.getByLabel('筛选报表类型').selectOption('daily');
  await text('暂无匹配的推送记录').waitFor();
  if (await page.getByLabel('群周报推送日期').inputValue() !== '3' || await page.getByLabel('群周报推送时间').inputValue() !== '10:32') throw Error('周报时间未保存');
  await page.getByRole("button",{name:"分群配置",exact:true}).click();
  await text('启用入群验证').click();
  await manage('返回群列表');
  await text('取消',page.getByRole('alertdialog')).click();
  for (const name of ['平台审批', '平台黑名单', '按钮数量', '申请通知和列表显示审批按钮'])
    if (await text(name).count()) throw Error('OneBot 展示了不支持的功能 ' + name);
  await text('欢迎或验证成功时提及新成员').click();
  await text('收到申请时在群内通知').click();
  await page.getByLabel(/申请通知模板/).fill('新申请：{name}');
  await text('启用自动群管').click();
  assert.equal(await page.getByLabel('开启聊天管理指令').isChecked(), true);
  await page.getByLabel('本群管理员 ID（每行一个）').fill('1001');
  await page.getByLabel('本地黑名单 ID（每行一个）').fill('1002');
  await page.getByLabel('违禁词（每行一个）').fill('example');
  await text('保存分群配置').click();
  await text('确认保存', page.getByRole('alertdialog')).click();
  await text('本群配置已保存').waitFor();
  await text('入群申请').click();
  await page.getByLabel('筛选记录状态').selectOption('pending');
  await text('同意入群').click();
  await checkpoint(page, 14, '入群审批');
  await page.getByRole('alertdialog').getByRole('button', { name: '同意入群' }).click();
  await text('已同意').first().waitFor();
  await page.getByLabel('筛选记录状态').selectOption('approved');
  await text('群概览').click();
  await text('累计处置').waitFor();
  await text('平台能力').waitFor();
  if (!(await text('设为平台管理员').isDisabled()) || (await text('修改群名').isEnabled())) throw Error('权限或输入校验不正确');
  await page.getByPlaceholder('新群名、名片或头衔').fill('示例群');
  if (!(await text('修改群名').isEnabled())) throw Error('缺少修改群名操作');
  await text('修改群名').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await manage('群管理设置');
  await text('旧版迁移').click();
  await text('预览当前群').click();
  await page.getByText(/保留本群全部现有规则/).waitFor();
  await text('导入此群').click();
  await text('确认导入', page.getByRole('alertdialog')).click();
  await page.getByText(/已导入，源文件保持不变/).waitFor();
  await page.getByText(/导入操作者 · console:/).waitFor();
  await page.setViewportSize({ width: 320, height: 800 });
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) throw Error('migration overflow');
  await page.setViewportSize({ width: 1366, height: 840 });
  await text('分群配置').click();
  await page.getByLabel('违禁词（每行一个）').waitFor();
  if ((await page.getByLabel('违禁词（每行一个）').inputValue()) !== 'example') throw Error('rule lost');
  if (
    (await page.getByLabel('本群管理员 ID（每行一个）').inputValue()) !== '1001' ||
    (await page.getByLabel('本地黑名单 ID（每行一个）').inputValue()) !== '1002'
  )
    throw Error('group access lost');
  await manage('活跃统计');
  await text('发言榜').click();
  await text('查昵称').first().click();
  await page
    .getByText(/测试旧昵称/)
    .first()
    .waitFor();
  await manage('群概览');
  await text('手动发送群消息').click();
  await text('预览卡片').click();
  await page.waitForFunction(() => document.querySelector('img[alt="管理卡片预览"]')?.naturalWidth === 820);
  const cardUrl = await page.locator('img[alt="管理卡片预览"]').getAttribute('src');
  const mime = await page.evaluate(async url => (await (await fetch(url)).blob()).type, cardUrl);
  if (mime !== 'image/png') throw Error('管理卡片预览未保留 PNG 格式');
  await page.keyboard.press('Escape');
  await manage('成员管理');
  await manage('昵称历史');
  await text('查询昵称历史').waitFor();
  await manage('成员清理');
  await page.waitForFunction(url => fetch(url).then(() => false, () => true), cardUrl, { timeout: 5000, polling: 100 });
  await text('生成清理预览').click();
  await text('取消清理').click();
  await text('已取消清理').waitFor();
  await text('生成清理预览').click();
  await text('确认清理').click();
  await checkpoint(page, 40, '群清理确认');
  await text('确认移出', page.getByRole('alertdialog')).click();
  await text('16 平台已确认').waitFor();
  await manage('群管理设置');
  await page.getByLabel('本群管理员 ID（每行一个）').waitFor();
  await page.setViewportSize({ width: 320, height: 800 });
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) throw Error('group center overflow');
  await page.setViewportSize({ width: 1366, height: 840 });
  for (const platform of ['discord', 'kook', 'douyin']) {
    await selectRobot(page, JSON.stringify([platform,'42']));
    await text("切换群聊").click();
    const manual = page.getByRole("dialog",{name:"切换群聊"});
    await manual.getByLabel('群 ID', { exact: true }).fill('901');
    await text('载入群聊').click();
    await text(platform).first().waitFor();
    if (platform !== 'douyin') {
      await page.getByLabel('通知频道').waitFor();
      if ((await text('入群申请').count()) || (await text('旧版迁移').count())) throw Error('guild tabs');
    } else await text('入群申请').waitFor();
    await text('群概览').click();
    await page.getByPlaceholder('输入成员关键词').fill('示例');
    await text('搜索成员').click();
    await text('成员示例 · 81').click();
    if (platform === 'douyin') {
      if (await text('封禁成员').count()) throw Error('douyin ban');
      continue;
    }
    await text('读取身份组').click();
    await page.getByLabel('身份组', { exact: true }).selectOption('22');
    await text('授予身份组').click();
    await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
    await text('读取文字频道').click();
    await page.getByLabel('文字频道', { exact: true }).selectOption('501');
    await text(platform === 'kook' ? '关闭麦克风' : '限时禁言').waitFor();
    if (await text(platform === 'kook' ? '限时禁言' : '关闭麦克风').count()) throw Error('mixed mute');
    if (platform === 'discord' && screenshot) {
      await page.setViewportSize({ width: 1366, height: 1120 });
      await text('频道消息').scrollIntoViewIfNeeded();
      await page.screenshot({ path: screenshot });
    }
    await page.setViewportSize({ width: 320, height: 800 });
    if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) throw Error('guild overflow');
    await page.setViewportSize({ width: 1366, height: 840 });
  }
  await nav('好友管理');
  await text('柠檬').first().waitFor();
  await selectRobot(page,JSON.stringify(['telegram','stored']));
  await text('离线示例').first().waitFor();
  await page.locator('summary[aria-label="切换机器人"]').click();
  await page.locator('.robot-menu button').filter({hasText:'账号状态与同步详情'}).click();
  await page.getByRole('dialog',{name:'账号状态与同步详情'}).waitFor();
  await text('无远程列表').first().waitFor(); await page.keyboard.press('Escape');
  await page.locator('.contact-menu-trigger').click();
  if(await text('刷新列表').count())throw Error('无远程好友列表时不应展示刷新');
  await selectRobot(page,JSON.stringify(['onebot','42']));
  await text('柠檬').first().waitFor();
  await contactAction('同步策略');
  const policyDialog=page.getByRole('dialog',{name:'自动同步策略',exact:true});
  const section = name => policyDialog.getByLabel('同步策略分区').selectOption(name);
  await section('间隔与重试');
  await policyDialog.getByLabel('同步间隔（秒）',{exact:true}).fill('450');
  await section('冲突处理');
  await policyDialog.getByLabel('名称冲突',{exact:true}).selectOption('keep');
  await text('保存同步策略',policyDialog).click();
  await text('确认保存',page.getByRole('alertdialog')).click();
  await text('策略已保存',policyDialog).waitFor();
  await section('提醒对象');
  await text('添加提醒对象',policyDialog).click();
  await policyDialog.getByLabel('发送平台 1').selectOption('qq-bot');
  await policyDialog.getByLabel('提醒类型 1').selectOption('direct');
  await policyDialog.getByPlaceholder('频道私信会话 ID').fill('session-test');
  await policyDialog.getByLabel('发送平台 1').selectOption('icqq');
  if (await policyDialog.getByLabel('提醒类型 1').locator('option[value=direct]').count()) throw Error('ICQQ 不能使用 QQ 频道私信');
  if (await policyDialog.getByLabel('提醒对象 ID 1').inputValue()) throw Error('切换平台时需清除旧会话');
  await policyDialog.getByLabel('发送账号 1').fill('456');
  await policyDialog.getByLabel('提醒类型 1').selectOption('group');
  await text('添加备用账号',policyDialog).click();
  await policyDialog.getByLabel('发送平台 备用 1-1').selectOption('telegram');
  await policyDialog.getByLabel('发送账号 备用 1-1').fill('789');
  await policyDialog.getByLabel('提醒类型 备用 1-1').selectOption('group');
  await policyDialog.getByLabel('提醒对象 ID 备用 1-1').fill('-123456');
  await policyDialog.getByLabel('提醒对象 ID 1').fill('9876');
  await section('主动消息提醒');
  await policyDialog.getByLabel('同一轮异常只提醒一次').uncheck();
  await policyDialog.getByLabel('提醒间隔（秒）').fill('300');
  await text('保存通知设置',policyDialog).click();
  await text('确认保存通知',page.getByRole('alertdialog')).click();
  await text('通知设置已保存',policyDialog).waitFor();
  await section('通知记录');
  await text('测试发送',policyDialog).click();
  await text('确认测试',page.getByRole('alertdialog')).click();
  await text('测试 · 发送失败',policyDialog).waitFor();
  await policyDialog.getByText(/切换至 备用 1 · telegram/).first().waitFor();
  await text('重试通知',policyDialog).click();
  await text('确认重试',page.getByRole('alertdialog')).click();
  await policyDialog.getByText(/手动重试自/).waitFor();
  await policyDialog.getByLabel('通知结果').selectOption('failed');
  await policyDialog.getByText(/已重试 /).first().waitFor();
  await policyDialog.getByLabel('通知类型').selectOption('test');
  await policyDialog.getByLabel('发送平台筛选').fill('telegram');
  await policyDialog.getByLabel('发送机器人筛选').fill('789');
  await policyDialog.getByText(/发送尝试 2 · 主备切换 2/).waitFor();
  await policyDialog.getByLabel('统计周期').selectOption('week')
  await text('发送趋势 · 按周',policyDialog).waitFor()
  await policyDialog.getByRole('group',{name:'发送尝试趋势图'}).getByRole('button').first().click()
  await policyDialog.getByText(/失败原因分布 · 2 次/).waitFor()
  await text('按机器人',policyDialog).click()
  await text('telegram / 789',policyDialog).waitFor()
  await policyDialog.getByText(/切换路径（1）/).click()
  await policyDialog.getByText(/主账号 · icqq .* → 备用 1 · telegram/).waitFor()
  await page.setViewportSize({width:360,height:760})
  if(!await policyDialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1))throw Error('统计图表横向溢出')
  await page.setViewportSize({width:1366,height:840})
  await policyDialog.getByLabel('统计周期').selectOption('month')
  await text('发送趋势 · 按月',policyDialog).waitFor()
  for (const [label, ext] of [['导出 Excel 报表','xlsx'],['导出 CSV 报表','csv']]) {
    const button = text(label, policyDialog);
    // The first Excel export also loads the spreadsheet module. Track the
    // request separately so a missing click cannot look like a slow download.
    const isReport = req => req.url().endsWith('/api/push') &&
      req.postDataJSON()?.method === 'exportContactSyncNotificationReport';
    const [file, , report] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }).catch(async error => {
        const message = await policyDialog.getByRole('alert').allTextContents();
        throw new Error(label + ' 未收到下载事件 ' + message.join(' '), { cause: error });
      }),
      page.waitForRequest(isReport),
      page.waitForResponse(res => isReport(res.request()), { timeout: 10000 }),
      button.click()
    ]);
    assert.ok(report?.ok(), label + ' 接口失败');
    assert.ok(file.suggestedFilename().includes('-month-'));
    assert.ok(file.suggestedFilename().endsWith('.' + ext));
    assert.equal(await file.failure(), null);
  }
  const [noticeFile]=await Promise.all([page.waitForEvent('download'),text('导出 CSV',policyDialog).click()]);
  if(!noticeFile.suggestedFilename().endsWith('.csv'))throw Error('通知导出文件名无效')
  await policyDialog.getByLabel(/选择失败通知/).first().check();
  await text('批量重试（1）',policyDialog).click();
  await text('确认批量重试',page.getByRole('alertdialog')).click();
  await policyDialog.getByText(/已入队 1 条/).waitFor();
  await policyDialog.getByText(/自动清理 ·/).click();
  await policyDialog.getByLabel('通知保留天数').fill('30');
  await text('保存保留期',policyDialog).click();
  await text('确认保留期',page.getByRole('alertdialog')).click();
  await text('通知保留期已保存',policyDialog).waitFor();
  await page.keyboard.press('Escape');
  await section('定时报表与发送记录');
  const reportSection = name => policyDialog.getByLabel('报表设置分区').selectOption(name);
  await reportSection('发送记录');
  await text('对象 1 · 发送失败',policyDialog).waitFor()
  const [scheduledFile]=await Promise.all([page.waitForEvent('download'),text('下载 XLSX',policyDialog).click()])
  if(!scheduledFile.suggestedFilename().endsWith('.xlsx'))throw Error('日报快照下载失败')
  await reportSection('归档与清理');
  const [archive]=await Promise.all([page.waitForEvent('download'),text('导出日报归档',policyDialog).click()])
  if(!archive.suggestedFilename().endsWith('.json'))throw Error('归档格式不正确')
  await policyDialog.getByLabel('报表保留天数').fill('90')
  await text('保存报表保留期',policyDialog).click()
  await text('确认保存报表保留期',page.getByRole('alertdialog')).click()
  await text('报表保留期已保存',policyDialog).waitFor()
  await text('清理到期报表',policyDialog).click()
  await text('确认清理报表',page.getByRole('alertdialog')).click()
  await text('已清理 0 份报表',policyDialog).waitFor()
  await reportSection('发送记录');
  await text('重试此对象',policyDialog).click()
  await text('确认重试',page.getByRole('alertdialog')).click()
  await text('报表已加入重试队列',policyDialog).waitFor()
  await reportSection('发送计划');
  await policyDialog.getByLabel('报表计划周期').selectOption('week')
  await policyDialog.getByLabel('启用周报').check()
  await policyDialog.getByLabel('报表发送时间').fill('10:25')
  await policyDialog.getByLabel('报表发送星期').selectOption('3')
  await reportSection('报表接收对象');
  await text('复制已保存的提醒对象',policyDialog).click()
  await text('保存周报计划',policyDialog).click()
  await text('确认保存计划',page.getByRole('alertdialog')).click()
  await text('周报计划已保存',policyDialog).waitFor()
  await reportSection('发送计划');
  await policyDialog.getByLabel('报表计划周期').selectOption('month')
  await text('保存月报计划',policyDialog).waitFor()
  await policyDialog.getByLabel('报表计划周期').selectOption('week')
  await text('保存周报计划',policyDialog).waitFor()
  if(await policyDialog.getByLabel('报表发送时间').inputValue()!=='10:25'||await policyDialog.getByLabel('报表发送星期').inputValue()!=='3'||await policyDialog.getByLabel('报表发送平台 备用 1-1').inputValue()!=='telegram')throw Error('周报计划未保存')
  await policyDialog.getByRole('button',{name:'关闭'}).click();
  await contactAction('同步策略');
  await policyDialog.getByText(/每 450 秒/).waitFor();
  await section('提醒对象');
  if(await policyDialog.getByLabel('发送账号 1').inputValue()!=='456'||await policyDialog.getByLabel('提醒对象 ID 备用 1-1').inputValue()!=='-123456'||await policyDialog.getByLabel('发送平台 备用 1-1').inputValue()!=='telegram')throw Error('跨平台备用账号未持久化');
  if(await policyDialog.getByLabel('提醒对象 ID 1').inputValue()!=='9876'||await policyDialog.getByLabel('提醒间隔（秒）').inputValue()!=='300')throw Error('通知设置未持久化');
  await policyDialog.getByRole('button',{name:'关闭'}).click();
  await text('本地资料').first().click();
  const profile = page.getByRole('dialog', {name:'本地资料',exact:true});
  await profile.getByLabel('本地备注',{exact:true}).fill('独立本地备注');
  await checkpoint(page, 9, '本地资料');
  await text('保存本地资料',profile).click();
  await page.getByText(/独立本地备注/).first().waitFor();
  await contactAction('同步差异');
  const differences=page.getByRole('dialog',{name:'同步差异',exact:true});
  await differences.getByLabel('全部备注',{exact:true}).selectOption('platform');
  await checkpoint(page, 34, '同步差异');
  await text('批量处理（1 项）',differences).click();
  await text('确认处理',page.getByRole('alertdialog')).click();
  await differences.getByText(/当前有 0 条/).waitFor();
  await text('同步记录',differences).click();
  await text('变更明细',differences).first().click();
  await text('撤销本次操作',differences).click();
  await text('确认撤销',page.getByRole('alertdialog')).click();
  await differences.getByText('已撤销本次操作',{exact:true}).waitFor();
  await text('待核对',differences).click();
  await text('核对资料',differences).first().click();
  await text('恢复平台备注',profile).click();
  await text('保存本地资料',profile).click();
  await differences.getByText(/当前有 0 条/).waitFor();
  await differences.getByRole('button',{name:'关闭'}).click();
  await page.getByText(/独立本地备注/).first().waitFor({state:'hidden'});
  await nav('群聊管理');
  await text('本地资料').first().click();
  await profile.getByLabel('本地备注',{exact:true}).fill('12345');
  await text('保存本地资料',profile).click();
  const facts=page.locator('.contact-detail .contact-facts');
  await text('19',facts).first().waitFor();
  await text('12345',facts).first().waitFor();
  await text('成员').first().click();
  const membersDialog = page.getByRole('dialog', { name: '测试群 · 群成员' });
  await text('已同步成员', membersDialog).waitFor();
  await checkpoint(page, 12, '群成员');
  await membersDialog.getByRole('button', { name: '关闭' }).click();
  await nav('好友管理');
  const closePicker = async () => {
    const picker=page.getByRole('dialog',{name:/^(好友|群聊)推送$/});
    if(await picker.isVisible())await picker.getByRole('button',{name:'关闭',exact:true}).first().click();
  };
  const openPicker = async name => {
    await text(name + '管理器').click();
    const manager = page.getByRole('dialog', {name: name + '管理器', exact: true});
    await manager.getByRole('checkbox', {name: /^选择对象 /}).first().check();
    await manager.getByRole('button', {name: /^推送已选/}).click();
  };
  await openPicker('好友');
  await text('推送频率').click();
  const rate = page.getByRole('dialog', { name: '推送频率' });
  await rate.getByLabel('最小发送间隔（秒）').fill('0.1');
  await rate.getByLabel('每分钟最多发送（次）').fill('50');
  await text('保存频率', rate).click();
  await rate.waitFor({ state: 'hidden' });
  await closePicker();
  for (const [i, title] of ['发送私信', '发送群消息'].entries()) {
    if (i) {
      await nav('群聊管理');
      await contactAction('刷新列表');
      await text('测试群',page.locator('main')).last().waitFor();
    }
    await text('单独推送').first().click();
    const modal = page.getByRole('dialog', { name: title, exact: true });
    await text('新增气泡', modal).click();
    const canvas = page.getByRole('dialog', { name: '气泡设计器' });
    await canvas.getByLabel('添加图片', { exact: true }).waitFor();
    if (await canvas.getByLabel('添加按钮组', { exact: true }).count()) throw Error('OneBot 不应展示交互按钮');
    if (Boolean(await canvas.getByLabel('添加@指定用户', { exact: true }).count()) !== Boolean(i)) throw Error('私信与群提及能力错误');
    await canvas.getByRole('textbox', { name: '回复文字' }).fill('你好');
    if (i === 0) {
      const original = page.viewportSize();
      await page.setViewportSize({width: 341, height: 203});
      const field = canvas.getByRole('textbox', {name: '回复文字'});
      if (!await field.isVisible()) await text('属性', canvas).click();
      await field.scrollIntoViewIfNeeded();
      await field.fill('你好');
      assert.ok(await field.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const y = Math.min(innerHeight - 1, rect.bottom - 1);
        return y > rect.top && document.elementFromPoint(rect.left + rect.width / 2, y) === el;
      }), '缩放后编辑器输入区被遮挡');
      await page.setViewportSize(original);
      await checkpoint(page, 31, '气泡编辑器');
    }
    await text('应用气泡', canvas).click();
    const body = bubbleEditor(page,modal);
    if (await body.read() !== '你好') throw Error('气泡未同步至正文');
    await body.write('你好！');
    await text('编辑气泡',modal).click();
    if (await canvas.getByLabel('回复文字').inputValue() !== '你好！') throw Error('正文未同步至编辑器');
    await text('取消',canvas).click();
    await body.write('你好');
    await text('确认' + title, modal).click();
    await page.getByText(/平台已确认发送/).waitFor();
    await openPicker(i ? '群聊' : '好友');
    await page.getByRole('button', { name: i ? /推送给全部群聊/ : /推送给全部好友/ }).click();
    await text('新增气泡', modal).click();
    await canvas.getByRole('textbox', { name: '回复文字' }).fill('全量测试');
    await text('应用气泡', canvas).click();
    await modal.locator('input[type=datetime-local]').fill('2099-12-31T12:00');
    if (!i) {
      await text('调整范围与排除', modal).click();
      const scope = page.getByRole('dialog', { name: '分组、标签与排除' });
      await text('新建分组', scope).click();
      const group = page.getByRole('dialog', { name: '新建分组' });
      await group.getByLabel('名称', { exact: true }).fill('通知组');
      await text('全选当前结果', group).click();
      await text('保存名单', group).click();
      await text('新建标签', scope).click();
      const tag = page.getByRole('dialog', { name: '新建标签' });
      await tag.getByLabel('名称', { exact: true }).fill('内部');
      await text('全选当前结果', tag).click();
      await text('保存名单', tag).click();
      await scope.getByText(/内部（1）/).waitFor();
      await text('全选当前结果', scope).click();
      if (!(await text('核对名单（0）', scope).isDisabled())) throw Error('空名单仍可提交');
      await text('清空', scope).click();
      await text('核对名单（1）', scope).click();
      await text('核对定向推送', modal).click();
    } else await text('核对全量推送', modal).click();
    await text('确认推送', page.getByRole('alertdialog')).click();
    await page.getByText(/已创建定时推送.*1 批/).first().waitFor();
    await closePicker();
  }
  await page.setViewportSize({ width: 320, height: 800 });
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) throw Error('mobile overflow');
  await page.setViewportSize({ width: 1366, height: 840 });
  for (const platform of ['discord', 'telegram']) {
    await selectRobot(page,JSON.stringify([platform, '42']));
    if (platform === 'discord') {
      await contactAction('刷新列表');
      await text('测试群',page.locator('main')).last().waitFor();
      await text('发送群消息').first().click();
      await page.getByLabel('文字频道', { exact: true }).selectOption('501');
    } else {
      assert.equal(await page.locator('.contact-menu').getByText('账号状态与同步详情').count(),0);
      assert.equal(await page.getByText('指定 ID 发送',{exact:true}).count(),0);
      await page.keyboard.press('Escape');
      await nav('聊天室');
      await selectRobot(page,JSON.stringify([platform,'42']));
      await page.getByLabel('会话快捷操作',{exact:true}).click();
      await text('按 ID 打开会话').click();
      const temporary=page.getByRole('dialog',{name:'按 ID 打开会话'});
      await text('群聊',temporary).click();
      await temporary.getByRole('textbox').first().fill('-822');
      await text('打开会话',temporary).click();
      await page.locator('.chat-title').filter({hasText:'-822'}).waitFor();
      await page.getByRole('button',{name:'气泡设计器',exact:true}).first().click();
    }
    const modal = page.getByRole('dialog', { name: '发送群消息', exact: true });
    if(platform==='discord') await text('新增气泡', modal).click();
    const canvas = page.getByRole('dialog', { name: '气泡设计器' });
    if(platform==='telegram') await canvas.getByRole('group',{name:'气泡面板'}).getByText('积木',{exact:true}).click();
    await canvas.getByLabel('添加按钮组', { exact: true }).waitFor();
    if (Boolean(await canvas.getByLabel('添加下拉选择', { exact: true }).count()) !== (platform === 'discord'))
      throw Error('频道选择器能力错误');
    if(platform==='telegram') await canvas.getByRole('group',{name:'气泡面板'}).getByText('属性',{exact:true}).click();
    await canvas.getByRole('textbox', { name: '回复文字' }).fill('验证主动推送');
    if(platform==='discord') await text('应用气泡', canvas).click();
    if(platform==='telegram') await text('发送',canvas).click(); else await text('确认发送群消息', modal).click();
    await page.getByText(/平台已确认发送/).waitFor();
  }
  await nav('消息推送');
  await page.getByRole('button',{name:'新建推送',exact:true}).click();
  await selectRobot(page,JSON.stringify(['telegram','42']));
  await page.getByLabel('任务名称',{exact:true}).fill('定时发送示例');
  await text('收件人').click();
  const recipients=page.getByRole('dialog',{name:'选择收件人'});
  await recipients.getByLabel('指定群聊').click();
  await recipients.getByLabel('群聊或会话 ID').fill('-991,-992,-991');
  await text('加入',recipients).click();
  await text('确认收件人（2）',recipients).click();
  await bubbleEditor(page).write('定时发送示例');
  await text('发送设置').click();
  await page.locator('input[type=datetime-local]').fill('2099-12-31T12:00');
  await text('确定',page.getByRole('dialog')).click();
  await text('确认定时推送').click();
  await page.locator('.task-entry').filter({hasText:'定时发送示例'}).first().waitFor();
  await nav('聊天室');
  const retries = [];
  await page.route('**/api/push', async route => {
    const body = route.request().postDataJSON();
    if (body.method === 'retryPush') {
      retries.push(body.input);
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:{}})});
    }
    if (body.method !== 'listPushes') return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    const record = json.data.items.find(r => r.items.length === 2 && r.message?.[0]?.text === '定时发送示例');
    if (!record) return route.fulfill({response, json});
    json.data.items = [record];
    record.batches = [
      { ...record.batches[0], items: [record.items[0]] },
      { ...record.batches[0], requestId: 'batch-second', revision: 19, items: [record.items[1]] }
    ];
    record.state = 'failed';
    record.items[0].state = 'failed';
    record.items[1].state = 'unconfirmed';
    await route.fulfill({response, json});
  });
  await closePicker();
  await nav('消息推送');
  await page.locator('.task-entry').filter({hasText:'定时发送示例'}).first().click();
  const retry = text('重试失败目标（1）').first();
  const mail = page.locator('.task-receipt').filter({hasText:'定时发送示例'}).first();
  await mail.waitFor();
  await text('定时发送示例', mail).first().waitFor();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable:true,value:undefined}));
  await text('复制消息',mail).click();
  const copied = JSON.parse(await mail.getByLabel('消息配置文本').inputValue());
  assert.deepEqual(Object.keys(copied).sort(),['blocks','type','version']);
  assert.equal(copied.type,'alemonjs.message');
  assert.equal(copied.blocks[0].text,'定时发送示例');
  assert.equal(await mail.getByText(/^粘贴(消息|配置)$/).count(),0);
  await page.keyboard.press('Escape');
  await mail.getByRole('button',{name:'复制气泡 1'}).click();
  const manualCopy=page.getByRole('dialog',{name:'复制气泡配置'});
  assert.equal(JSON.parse(await manualCopy.getByLabel('气泡配置文本').inputValue()).blocks[0].text,'定时发送示例');
  await manualCopy.getByRole('button',{name:'关闭',exact:true}).click();
  await mail.getByRole('button',{name:'收藏气泡 1'}).click();
  await page.getByLabel('模板名称').fill('定时记录收藏');
  await page.getByRole('button',{name:'保存模板'}).click();
  await mail.getByText('已收藏「定时记录收藏」').waitFor();
  await mail.getByRole('button',{name:'查看回执'}).click();
  await mail.getByLabel('搜索发送对象').fill('-992');
  assert.equal(await mail.locator('.mail-details').getByText(/群聊 · -991/).count(), 0);
  assert.equal(await mail.locator('.mail-envelope').getByText(/群聊 · -991/).count(), 1);
  await mail.getByLabel('搜索发送对象').fill('');
  await retry.click();
  const prompt = page.getByRole('alertdialog');
  await prompt.getByText(/跳过 1 个回执不明/).waitFor();
  await text('确认重试', prompt).click();
  await text('已提交重试请求').waitFor();
  assert.equal(retries[0].acceptDuplicateRisk, false);
  assert.equal(retries[0].index, undefined);
  const uncertainRetry = text('核实后重试').first();
  await uncertainRetry.click();
  await prompt.getByRole('button', {name:'取消',exact:true}).waitFor();
  await checkpoint(page, 18, '回执不明重试确认');
  assert.ok(await prompt.getByRole('button', {name:'取消',exact:true}).evaluate(el => document.activeElement === el));
  for (const [key, label] of [['Tab','确认重试'], ['Tab','取消'], ['Shift+Tab','确认重试'], ['Shift+Tab','取消']]) {
    await page.keyboard.press(key);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), label, key);
  }
  await page.keyboard.press('Escape');
  await prompt.waitFor({state:'hidden'});
  assert.equal(retries.length, 1);
  assert.ok(await uncertainRetry.evaluate(el => document.activeElement === el));
  await uncertainRetry.click();
  await prompt.getByText(/继续可能产生重复消息/).waitFor();
  await text('确认重试', prompt).click();
  await page.waitForResponse(r => r.url().endsWith('/api/push') && r.request().postDataJSON().method === 'listPushes');
  assert.equal(retries[1].acceptDuplicateRisk, true);
  assert.equal(retries[1].index, 0);
  assert.equal(retries[1].requestId, 'batch-second');
  assert.equal(retries[1].revision, 19);
  await mail.getByLabel('发送结果').selectOption('failed');
  await text('单独重试', mail).click();
  await prompt.getByText(/群聊 · -991/).waitFor();
  await text('确认重试', prompt).click();
  await page.waitForResponse(r => r.url().endsWith('/api/push') && r.request().postDataJSON().method === 'listPushes');
  assert.equal(retries.length, 3);
  assert.equal(retries[2].index, 0);
  assert.equal(retries[2].acceptDuplicateRisk, false);
  await page.unroute('**/api/push');
  await page.getByRole('button',{name:'刷新记录', exact:true}).click();
  await text('已定时').filter({visible:true}).first().waitFor();
  if(await text('查看回执').isVisible()) await text('查看回执').click();
  await page.locator('.task-receipt').getByText('发送对象',{exact:true}).waitFor();
  await text('已定时').filter({visible:true}).first().waitFor();
  await page.route('**/api/push', route => route.fulfill({status:503,json:{message:'模拟读取异常'}}), {times:1});
  await page.getByRole('button',{name:'刷新记录', exact:true}).click();
  await page.getByText(/模拟读取异常/).waitFor();
  await page.getByRole('button',{name:'刷新记录', exact:true}).click();
  await text('记录已刷新').waitFor();
  assert.equal(await page.getByText(/模拟读取异常/).count(), 0);
  await page.locator('.task-receipt').getByRole('button', { name: '重置对象筛选' }).click();
  await text('取消此目标', page.locator('.task-receipt')).first().click();
  const confirmation = page.getByRole('alertdialog');
  await confirmation.getByText(/群聊 · -991/).waitFor();
  await text('取消', confirmation).click();
  await confirmation.waitFor({state:'hidden'});
  await text('取消剩余推送', page.locator('.task-receipt')).click();
  await confirmation.getByText(/可取消目标 2 个/).waitFor();
  await text('确认取消', page.getByRole('alertdialog')).click();
  await text('已取消').first().waitFor();
  await page.getByRole('main').getByRole('button',{name:/^返回/}).first().click();
  await nav('好友管理');
  await selectRobot(page,JSON.stringify(['telegram','42']));
  await text('好友管理器').click();
  await text('批量识别 ID').click();
  await page.getByLabel('批量 ID', { exact: true }).fill('99888，-99889 99888');
  await text('识别 ID').click();
  await text('导入所选（2）').click();
  await text('确认导入', page.getByRole('alertdialog')).click();
  await text('99888').first().waitFor();
  const friendManager=page.getByRole('dialog',{name:'好友管理器',exact:true});
  if(await friendManager.isVisible())await friendManager.getByRole('button',{name:'关闭管理器',exact:true}).first().click();
  await nav('群聊管理');
  await selectRobot(page,JSON.stringify(['telegram','42']));
  await text('-99889').first().waitFor();
  if(!await text('名单导入导出').isVisible())await text('群聊管理器').click();
  await text('名单导入导出').click();
  const transfer = page.getByRole('dialog', { name: '群聊名单导入导出' });
  for (const format of ['xlsx', 'csv']) {
    await transfer.getByLabel('导出格式').selectOption(format);
    const exported = page.waitForEvent('download');
    await text('导出群聊名单', transfer).click();
    const result = await exported;
    const path = (await result.path()) + '.' + format;
    await result.saveAs(path);
    await transfer.getByLabel('选择名单文件').setInputFiles(path);
    if (format === 'csv') {
      await transfer.getByLabel('模板名称').fill('测试模板');
      await text('保存模板', transfer).click();
      await text('更新模板', transfer).waitFor();
    }
    await text('预览映射结果', transfer).click();
    await text('导入群聊名单', transfer).waitFor();
    await transfer.getByLabel('ID 列', { exact: true }).selectOption('');
    await text('导入群聊名单', transfer).waitFor({ state: 'hidden' });
  }
  await transfer.getByLabel('导出格式').selectOption('json');
  const downloaded = page.waitForEvent('download');
  await text('导出群聊名单', transfer).click();
  const file = await downloaded;
  await transfer.getByLabel('选择名单文件').setInputFiles(await file.path());
  await text('导入群聊名单', transfer).click();
  await text('确认导入', page.getByRole('alertdialog')).click();
  await page.getByText(/已导入群聊名单/).waitFor();
  if(!await text('名单导入导出').isVisible())await text('群聊管理器').click();
  await text('名单导入导出').click();
  await transfer.getByLabel('映射模板').selectOption({ label: '测试模板' });
  await transfer.getByLabel('映射模板').selectOption('');
  await transfer.locator('input[type=file]:enabled').waitFor()
  await transfer.getByLabel('选择名单文件').evaluate((input) => {
    const dt = new DataTransfer();
    dt.items.add(new File(['ID,名称\n-654,示例\n123,不是群号\nabc,无效'], '错误名单.csv', { type: 'text/csv' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await text('预览映射结果', transfer).click();
  await transfer.getByText(/共 2 条错误/).waitFor();
  await text('导入记录', transfer).click();
  await text('查看失败明细', transfer).first().click();
  await transfer
    .getByText(/第 3 行 · 123/)
    .first()
    .waitFor();
  const failureDownload = page.waitForEvent('download');
  await text('导出失败明细 XLSX', transfer).click();
  await failureDownload;
  const auditDownload = page.waitForEvent('download');
  await text('导出完整审计 XLSX', transfer).click();
  if (!(await auditDownload).suggestedFilename().includes('修正审计')) throw Error('审计文件名错误');
  await text('返回导入导出', transfer).click();
  await transfer.getByLabel(/跳过错误行/).check();
  await text('预览映射结果', transfer).click();
  await text('可导入 1 条 · 跳过 2 条', transfer).waitFor();
  await transfer.getByLabel(/后台执行/).check();
  await text('提交后台导入', transfer).click();
  await text('确认导入', page.getByRole('alertdialog')).click();
  await text('成功导入 1 条 · 跳过 2 条', transfer).waitFor({ timeout: 14000 });
  await text('修正失败行', transfer).first().click();
  await transfer.getByLabel('修正第 3 行').check();
  await transfer.getByLabel('第 3 行ID', { exact: true }).fill('-655');
  await transfer.getByLabel('第 3 行备注', { exact: true }).fill('修正测试');
  await text('校验并重新导入（1）', transfer).click();
  await text('确认重新导入', page.getByRole('alertdialog')).click();
  await text('已重新导入 1 条修正记录').waitFor();
  if(!await text('名单导入导出').isVisible())await text('群聊管理器').click();
  await text('名单导入导出').click();
  await text('导入记录', transfer).click();
  await transfer
    .getByText(/已修正 1 条/)
    .first()
    .waitFor();

  await text('撤销导入', transfer).first().click();
  await text('确认撤销', page.getByRole('alertdialog')).click();
  await text('已撤销导入').waitFor();
  if(!await text('名单导入导出').isVisible())await text('群聊管理器').click();
  await text('名单导入导出').click();
  await transfer.locator('input[type=file]:enabled').waitFor()
  await transfer.getByLabel('选择名单文件').evaluate((input) => {
    const dt = new DataTransfer();
    dt.items.add(
      new File(['ID,名称\n' + Array.from({ length: 1001 }, (_, i) => '-' + (30000 + i) + ',测试群').join('\n')], '千行.csv', {
        type: 'text/csv'
      })
    );
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await text('预览映射结果', transfer).click();
  await text('提交后台导入', transfer).click();
  await text('确认导入', page.getByRole('alertdialog')).click();
  await text('暂停导入', transfer).first().click();
  await transfer.getByText(/已暂停 · 千行/).waitFor();
  await text('继续导入', transfer).first().click();
  await text('取消导入', transfer).first().click();
  await text('确认取消', page.getByRole('alertdialog')).click();
  await transfer.getByText(/已取消 · 千行/).waitFor();
  await transfer.getByRole('button', { name: '关闭', exact: true }).click();
  const groupManager=page.getByRole('dialog',{name:'群聊管理器',exact:true});
  if(await groupManager.isVisible())await groupManager.getByRole('button',{name:'关闭管理器',exact:true}).first().click();

  await nav('聊天室');
  await page.waitForURL('**/#/chat');
  await page.getByRole('main',{name:'聊天室',exact:true}).waitFor();
  await page.locator('nav .links').waitFor();
  assert.equal(await page.getByRole('button',{name:'选择会话',exact:true}).count(),0);
  await selectRobot(page,JSON.stringify(['onebot','42']));
  await page.getByRole('complementary',{name:'当前页会话'}).getByText('会话群聊',{exact:true}).click();
  await text('网页关闭期间收到的群消息').waitFor();
  assert.equal(await text('网页关闭期间收到的群消息').count(),1);
  assert.equal(await text('私聊隔离测试').count(),0);
  const composer = page.getByLabel('消息内容',{exact:true});
  const inputStyle = () => composer.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.borderWidth,style.outlineStyle,style.boxShadow,getComputedStyle(el.closest('.chat-editor')).borderTopColor];
  });
  await composer.evaluate(el=>el.blur());
  const restingStyle = await inputStyle();
  await composer.focus();
  assert.deepEqual(await inputStyle(),restingStyle);
  assert.deepEqual(restingStyle.slice(0,3),['0px','none','none']);

  const side = page.getByRole('complementary',{name:'当前页会话'});
  const filterChats = side.getByRole('searchbox');
  await composer.evaluate(el=>{
    const data=new DataTransfer();
    const canvas=document.createElement('canvas');
    data.setData('text/plain',canvas.toDataURL('image/png'));
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  await page.getByRole('button',{name:'上传并附加'}).click();
  await page.locator('.chat-attached img').evaluate(img=>img.decode());
  await checkpoint(page, 4, '粘贴图片预览');
  await page.locator('.chat-attached [aria-label="移除图片"]').click();
  assert.equal(await composer.inputValue(),'');
  await text('网页关闭期间收到的群消息').click({button:'right'});
  await page.getByRole('button',{name:'复用文字气泡'}).click();
  const single=page.getByRole('dialog',{name:'气泡设计器',exact:true});
  const config = page.getByLabel('消息配置文本');
  await config.waitFor();
  assert.deepEqual(JSON.parse(await config.inputValue()).blocks,[{type:'text',text:'网页关闭期间收到的群消息'}]);
  await config.evaluate(el=>el.closest('dialog').querySelector('[aria-label=关闭]').click());
  await config.waitFor({state:'hidden'});
  await single.getByRole('button',{name:'取消',exact:true}).click();
  await composer.fill('保留草稿 🙂');
  const layout=await composer.boundingBox();
  await page.locator('.chat-tools [aria-label="添加图片"]').click();
  const picturePanel=page.getByRole('dialog',{name:'添加图片'});
  await picturePanel.waitFor();
  assert.ok((await picturePanel.boundingBox()).y < layout.y);
  assert.deepEqual(await composer.boundingBox(),layout);
  await page.keyboard.press('Escape');
  await page.locator('.chat-tools [aria-label="粘贴配置"]').click();
  await page.getByRole('button',{name:'粘贴消息配置',exact:true}).click();
  await config.waitFor();
  assert.equal(await page.getByRole('button',{name:'追加气泡'}).count(),0);
  await config.evaluate(el=>el.closest('dialog').querySelector('[aria-label=关闭]').click());
  await config.waitFor({state:'hidden'});
  assert.equal(await single.getByText('气泡列表',{exact:true}).count(),0);
  await single.getByRole('button',{name:'发送',exact:true}).waitFor();
  await checkpoint(page,36,'单气泡编辑');
  await single.getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await composer.inputValue(),'保留草稿 🙂');
  await page.setViewportSize({width:390,height:790});
  // Simulate a keyboard that pans the visual viewport without resizing the page.
  const checkComposer = async () => {
    await page.waitForFunction(() => {
      const viewport = window.visualViewport;
      const bounds = ['.chat-editor textarea', '.chat-editor [aria-label="发送消息"]'].map(selector =>
        document.querySelector(selector)?.getBoundingClientRect()
      );
      return bounds.every(rect => rect && rect.height > 0 && rect.top >= viewport.offsetTop &&
        rect.bottom <= viewport.offsetTop + viewport.height && rect.left >= 0 && rect.right <= innerWidth);
    });
    assert.equal(await composer.inputValue(), '保留草稿 🙂');
  };
  try {
    await page.evaluate(() => {
      Object.defineProperties(visualViewport, {
        height: { configurable: true, value: 360 },
        offsetTop: { configurable: true, value: 64 }
      });
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await checkComposer();
    await page.waitForFunction(() => {
      const tools = document.querySelector('.chat-editor .chat-tools');
      return tools && tools.scrollWidth <= tools.clientWidth + 1;
    });
  } finally {
    await page.evaluate(() => {
      delete visualViewport.height;
      delete visualViewport.offsetTop;
      visualViewport.dispatchEvent(new Event('resize'));
    });
  }
  for (const [width, height] of [[844, 212], [568, 180], [320, 480], [390, 790]]) {
    await page.setViewportSize({width, height});
    await checkComposer();
    await page.waitForFunction(() => {
      const tools = document.querySelector('.chat-editor .chat-tools');
      return tools && tools.scrollWidth <= tools.clientWidth + 1;
    });
    if (width === 320) {
      await page.getByRole('button', {name:'更多消息工具'}).click();
      await page.getByRole('menu').getByText('粘贴配置',{exact:true}).waitFor();
      await page.keyboard.press('Escape');
    }
  }
  await page.getByRole('button',{name:'返回会话列表',exact:true}).click();
  await side.waitFor();
  await checkpoint(page, 2, '移动会话列表');
  assert.equal(await page.getByRole('log').count(),0);
  await side.locator('.chat-room[aria-pressed="true"]').click();
  await composer.waitFor();
  await checkpoint(page, 3, '移动会话草稿');
  const moreTools = page.getByRole('button',{name:'更多消息工具'});
  await moreTools.click();
  const toolsMenu = page.getByRole('menu',{name:'更多消息工具'});
  await toolsMenu.getByText('气泡设计器',{exact:true}).waitFor();
  assert.ok(await toolsMenu.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await page.keyboard.press('Escape');
  assert.ok(await moreTools.evaluate(el=>document.activeElement === el));
  assert.equal(await composer.inputValue(),'保留草稿 🙂');
  await composer.fill('');
  await page.setViewportSize({width:1366,height:840});
  await filterChats.fill('会话群聊');
  await side.locator('.chat-room').first().waitFor();
  assert.equal(await side.locator('.chat-room').count(),1);
  await filterChats.fill('');
  const chatButton = name => page.getByRole('button',{name,exact:true});
  await chatButton('展开会话分类').click();
  await chatButton('私聊').click();
  await side.getByText('会话好友',{exact:true}).waitFor();
  assert.equal(await side.getByText('会话群聊',{exact:true}).count(),0);
  await chatButton('全部').click();
  await side.getByText('会话群聊',{exact:true}).first().waitFor();
  await chatButton('展开会话分类').click();
  await page.locator('.chat-title').click();
  const cardDialog = page.getByRole('dialog', {name:'群名片'});
  await cardDialog.getByRole('button',{name:'发消息'}).click();
  const preview = page.locator('.chat-bubble').filter({hasText:'通知'}).filter({hasText:'继续'});
  await preview.first().waitFor();
  assert.deepEqual(await preview.locator('.format-buttons').allTextContents(),['查看','帮助','继续返回']);
  assert.equal(await preview.getByRole('button').count(),0);
  assert.ok(!(await preview.innerText()).includes('[按钮]'));
  assert.equal(await chatButton('会话工具').count(),0);
  await chatButton('刷新消息').click();
  await chatButton('会话资料').click();
  await chatButton('会话文件').click();
  await page.locator('button[aria-pressed="true"]').getByText('文件',{exact:true}).or(page.getByRole('button',{name:'文件',exact:true,pressed:true})).first().waitFor();
  await page.keyboard.press('Escape');
  await chatButton('会话资料').click();
  await chatButton('会话图片').click();
  await page.getByRole('dialog',{name:'会话图片'}).getByRole('button',{name:'关闭',exact:true}).click();
  await chatButton('会话资料').click();
  await chatButton('平台能力').click();
  const groupConsole = page.getByRole('dialog',{name:'平台能力',exact:true});
  await groupConsole.waitFor();
  assert.equal(await groupConsole.getByText('入群与离群').count(),0);
  assert.equal(await groupConsole.getByText('切换群聊',{exact:true}).count(),0);
  await groupConsole.getByRole('button',{name:'返回聊天'}).click();
  await groupConsole.waitFor({state:'hidden'});
  await page.getByLabel('会话备注',{exact:true}).fill('内部讨论群');
  await page.locator('.chat-title').getByText('内部讨论群',{exact:false}).waitFor();
  await page.getByLabel('会话备注',{exact:true}).fill('');
  await page.getByRole('checkbox',{name:'消息免打扰',exact:true}).check();
  await side.getByLabel('消息免打扰').waitFor();
  await page.getByRole('checkbox',{name:'消息免打扰',exact:true}).uncheck();
  await page.getByRole('dialog').getByRole('button',{name:'关闭',exact:true}).click();
  await chatButton('会话资料').click();
  await chatButton('群资料设置').click();
  await page.getByPlaceholder('会话群聊',{exact:true}).fill('模拟群名称');
  for (const action of ['修改群名','退出群聊']) {
    await chatButton(action).click();
    await page.getByRole('alertdialog').getByText(/42.*777/).waitFor();
    await page.getByRole('alertdialog').getByRole('button',{name:'取消'}).click();
  }
  await chatButton('返回群详情').click();
  await page.getByText('群聊成员',{exact:true}).first().click();
  await page.getByLabel('搜索群成员',{exact:true}).fill('测试成员');
  await page.getByRole('dialog').getByRole('button',{name:/测试成员/}).first().click();
  await page.getByRole('dialog',{name:'成员操作'}).waitFor();
  await page.getByText('管理成员',{exact:true}).click();
  await chatButton('禁言').click();
  const promptMute = page.getByRole('alertdialog');
  await promptMute.getByText(/777.*333/).waitFor();
  await promptMute.getByRole('button',{name:'取消'}).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByLabel('搜索群成员',{exact:true}).fill('');
  await chatButton('返回群详情').click();
  await page.getByRole('dialog').getByRole('button',{name:'关闭',exact:true}).click();
  await chatButton('表情').click();
  await page.getByRole('dialog',{name:'表情面板'}).getByRole('button',{name:'收藏图片'}).click();
  assert.ok(await page.locator('.qq-emote-tabs').evaluate(row =>
    [row, ...row.querySelectorAll('button')].every(el => el.scrollWidth <= el.clientWidth + 1)
  ), '表情面板的标签应完整显示');
  await checkpoint(page, 5, '收藏表情');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog',{name:'表情面板'}).waitFor({state:'hidden'});
  await chatButton('会话资料').click();
  await chatButton('置顶会话').click();
  await chatButton('取消置顶').waitFor();
  await checkpoint(page, 8, '会话资料和置顶');
  await page.getByRole('dialog').getByRole('button',{name:'关闭',exact:true}).click();
  await side.getByLabel('已置顶').waitFor();
  await chatButton('收藏消息').first().click();
  await chatButton('会话资料').click();
  await page.getByRole('button',{name:/本会话收藏 · 1/}).click();
  await chatButton('取消收藏').first().click();
  await chatButton('回到最新消息').click();
  await chatButton('测试成员 的成员操作').first().click();
  await checkpoint(page, 37, '成员操作');
  await page.getByRole('dialog').getByRole('button',{name:'提及成员'}).click();
  await chatButton('取消提及').click();
  await composer.press('@');
  await page.getByRole('dialog',{name:'提及成员'}).waitFor();
  await page.keyboard.press('Escape');
  await chatButton('提及成员').click();
  await page.getByRole('dialog').getByRole('button',{name:/测试成员/}).click();
  await chatButton('取消提及').click();
  await page.keyboard.press('Control+f');
  await page.getByLabel('搜索聊天记录',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByLabel('搜索聊天记录',{exact:true}).waitFor({state:'hidden'});

  await page.getByRole('button',{name:'聊天记录', exact:true}).click();
  const records = page.getByLabel('搜索聊天记录',{exact:true});
  await chatButton('筛选').click();
  await checkpoint(page, 7, '历史筛选');
  await page.getByLabel('消息方向').selectOption('mine');
  await chatButton('应用筛选').click();
  const mineHistory = page.locator('.history-results');
  await mineHistory.getByText('继续',{exact:true}).waitFor();
  await mineHistory.getByText('网页关闭期间收到的群消息',{exact:true}).waitFor({state:'hidden'});
  await mineHistory.getByText('返回',{exact:true}).waitFor();
  await chatButton('筛选').click();
  await page.getByLabel('消息方向').selectOption('others');
  await chatButton('应用筛选').click();
  await records.fill('网页关闭期间');
  await page.getByRole('dialog').getByText('网页关闭期间收到的群消息',{exact:true}).waitFor();
  await checkpoint(page, 6, '历史查询');
  await page.getByRole('button',{name:'定位到原消息',exact:true}).first().click();
  await page.getByRole('log').locator('article.chat-hit').waitFor();
  await checkpoint(page, 39, '定位原消息');
  await chatButton('聊天记录').click();
  await records.fill('私聊隔离测试');
  await page.getByText('未找到匹配的消息',{exact:true}).waitFor();
  await page.getByRole('button',{name:'关闭搜索',exact:true}).click();
  await page.locator('article').filter({hasText:'网页关闭期间收到的群消息'}).getByRole('button',{name:'引用为文字',exact:true}).first().click();
  assert.match(await composer.inputValue(),/测试成员/);
  const roomListNode = await page.locator('.chat-rooms').elementHandle();
  await side.getByText('会话好友',{exact:true}).click();
  assert.equal(await composer.inputValue(),'');
  assert.ok(await roomListNode.evaluate(node => node.isConnected), '切换会话应保留列表节点');
  await side.getByText('会话群聊',{exact:true}).click();
  assert.match(await composer.inputValue(),/测试成员/);
  await composer.fill('');
  await page.getByRole('button',{name:'表情',exact:true}).click();
  await page.getByRole('button',{name:'😀',exact:true}).click();
  assert.equal(await composer.inputValue(),'😀');
  await chatButton('提及成员').click();
  await page.getByRole('dialog').getByRole('button',{name:/测试成员/}).click();
  await composer.fill('聊天发送回归');
  await page.keyboard.press('Shift+Enter');
  assert.equal(await composer.inputValue(),'聊天发送回归\n');
  await composer.fill('聊天发送回归');
  const attempts = [];
  let releaseChat;
  const delayed = new Promise(resolve => { releaseChat = resolve; });
  await page.route('**/api/social',async route => {
    const body = route.request().postDataJSON();
    if (body.op !== 'sendGroup') return route.continue();
    attempts.push(body);
    await delayed;
    await route.fulfill({status:503,json:{message:'模拟聊天请求失败'}});
  });
  await page.keyboard.down('Enter');
  try {
    await page.getByText('发送中…',{exact:true}).waitFor();
    await page.keyboard.down('Enter');
    assert.ok(await composer.evaluate(el => el.readOnly && el === document.activeElement));
  } finally {
    await page.keyboard.up('Enter');
    releaseChat();
  }
  await page.getByText(/模拟聊天请求失败/).waitFor();
  assert.equal(attempts.length,1);
  assert.deepEqual(attempts[0].blocks[0],{type:'mention',userId:'333'});
  assert.equal(attempts[0].group,'777');
  assert.equal(await composer.inputValue(),'聊天发送回归');
  assert.ok(await composer.evaluate(el => !el.readOnly && el === document.activeElement));
  await chatButton('取消提及').click();
  await page.unroute('**/api/social');
  await page.getByRole('button',{name:'发送消息',exact:true}).click();
  await text('聊天发送回归').waitFor();
  await chatButton('会话快捷操作').click();
  for (const name of ['全部会话','发起私聊','查找群聊']) assert.equal(await chatButton(name).count(),0);
  await page.keyboard.press('Escape');
  await side.getByText('会话群聊',{exact:true}).click({button:'right'});
  await page.getByRole('button',{name:'会话详情 · 会话群聊'}).click();
  const infoDialog = page.getByRole('dialog',{name:'会话详情'});
  await infoDialog.getByText(/777/).first().waitFor();
  await infoDialog.getByRole('button',{name:'关闭',exact:true}).click();
  assert.equal(app.fixture.sends.pop().group, '777');
  for(const [name,title,platform] of [['会话好友','发送私信'],['会话群聊','发送群消息'],['频道会话','发送群消息','discord'],['话题会话','发送群消息','zulip'],['QQ好友会话','发送私信','qq-bot'],['QQ普通群','发送群消息','qq-bot'],['QQ文字频道','发送群消息','qq-bot'],['QQ频道私信','发送私信','qq-bot']]){
    if(platform)await selectRobot(page,JSON.stringify([platform,'42']));
    if(platform==='zulip'){
      await side.getByText('旧版会话',{exact:true}).waitFor();
      await side.getByRole('button',{name:'更多操作 · 旧版会话'}).click();
      if(await page.getByRole('button',{name:'发送消息 · 旧版会话'}).count())throw Error('旧版会话不能猜测目标');
      await page.keyboard.press('Escape');
    }
    await side.getByRole('button',{name:'更多操作 · '+name,exact:true}).click();
    await page.getByRole('button',{name:'发送消息 · '+name,exact:true}).click();
    const modal=page.getByRole('dialog',{name:title,exact:true});
    await text('新增气泡',modal).click();
    const canvas=page.getByRole('dialog',{name:'气泡设计器'});
    await canvas.getByRole('textbox',{name:'回复文字'}).fill(name+'测试');
    await text('应用气泡',canvas).click();
    await text('确认'+title,modal).click();
    await modal.waitFor({state:'hidden'});
    await page.locator('.qq-directory-status').filter({hasText:/平台已确认发送/}).waitFor();
    await page.getByRole('button',{name:'关闭发送提示',exact:true}).click();
  }
  await nav('自动化工作流');
  await text('历史归档').click();
  await text('全部工作流（含已删除任务）').waitFor();
  await page.getByLabel('归档状态').selectOption('success');
  await text('返回实时记录').click();
  await text('运行记录').click();
  await text('查看历史归档').click();
  await page.getByLabel('归档状态').selectOption('failed');
  await text('返回实时记录').click();
  await text('查看历史归档').waitFor();
  await page.route('**/api/statistics', route => route.fulfill({status:503,json:{message:'模拟账号列表加载失败'}}),{times:1});
  await nav('数据分析');
  await page.getByText(/模拟账号列表加载失败/).waitFor();
  await text('重试读取账号').click();
  await selectRobot(page,JSON.stringify(['onebot','42']));
  await text('每日消息量 · UTC').waitFor();
  await text('指令统计').click();
  await text('/sample').waitFor();
  await text('完成 1').waitFor();
  await text('匹配 22 / 22 项').waitFor();
  assert.equal(await page.locator('article').filter({hasText:'完成'}).count(),22);
  const searchCommand = page.getByLabel('搜索指令或应用');
  await searchCommand.fill('SAMPLE');
  await text('/sample').waitFor();
  await searchCommand.fill('test-catalog');
  await text('匹配 21 / 22 项').waitFor();
  await searchCommand.fill('missing-command');
  await text('没有匹配的指令或应用').waitFor();
  await text('清空搜索').click();
  await text('匹配 22 / 22 项').waitFor();
  await text('用户统计').click();
  await text('每日活跃用户 · UTC').waitFor();
  await page.route('**/api/statistics', route => route.fulfill({status:503,json:{message:'模拟统计查询失败'}}),{times:1});
  await page.getByLabel('会话范围',{exact:true}).selectOption('private');
  await page.getByText(/模拟统计查询失败/).waitFor();
  await text('重试当前查询').click();
  assert.equal(await page.getByLabel('会话范围',{exact:true}).inputValue(),'private');
  await text('每日活跃用户 · UTC').waitFor();
  assert.equal(await page.getByText(/模拟统计查询失败/).count(),0);
  await text('活跃用户').locator('..').getByText('0',{exact:true}).waitFor();
  await page.setViewportSize({width:360,height:790});
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('统计页横向溢出');
  if (errors.length) throw Error(errors.join(', '));
  return 'passed';
}

async function verifyRankingScroll(page) {
  const rankingRoute = '**/api/groups/getGroupInteraction';
  await page.route(rankingRoute, async route => {
    const response = await route.fetch();
    const json = await response.json();
    const size=10, n=route.request().postDataJSON().page; json.data.page=n;
    json.data.total = 400;
    json.data.items = Array.from({length:size}, (_, i) => {
      const rank = (n-1)*size+i+1;
      return {rank, name:'榜单成员'+rank, messages:401-rank};
    });
    await route.fulfill({response,json});
  });
  await page.getByLabel('互动统计周期').selectOption('yesterday');
  const member = page.getByText('榜单成员1',{exact:true});
  await member.waitFor();
  const pane = await member.evaluateHandle(el=>{
    for(let p=el.parentElement;p;p=p.parentElement)
      if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.clientHeight<p.scrollHeight)return p;
    return document.scrollingElement;
  });
  const pos=()=>pane.evaluate(el=>el.scrollTop);
  await page.mouse.move(820,500);
  const lastMember = page.getByText('榜单成员400',{exact:true});
  for(let i=0;i<110 && !await lastMember.isVisible();i++){
    const start=await pos();
    await page.mouse.wheel(0,240);
    await page.waitForTimeout(90);
    const end=await pos();
    assert.ok(end-start<=245,'发言榜跳动 '+start+' → '+end);
  }
  await lastMember.waitFor();
  await page.waitForTimeout(180);
  const bottom = await pos();
  await page.mouse.wheel(0,-240);
  await page.waitForTimeout(250);
  assert.ok(Math.abs(bottom - await pos() - 240) <= 4);
  await pane.evaluate(el=>el.scrollTop=0);
  await member.waitFor();

  await page.unroute(rankingRoute);
}
