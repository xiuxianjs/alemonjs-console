import { instance } from './instance.mjs';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const cli = join(dirname(createRequire(import.meta.url).resolve('@playwright/cli/package.json')), 'playwright-cli.js');
const app = await instance(true);
const run = async (...args) => {
  const { stdout } = await promisify(execFile)(process.execPath, [cli, '-s=ac' + process.pid, ...args], { cwd: app.dir, timeout: 60000 });
  if (stdout.includes('### Error'))
    throw Error(stdout.split('### Error')[1].split('###')[0].slice(0, 550).replaceAll(app.password, '[private]'));
  return stdout;
};
try {
  app.fixture.bots[0].features.push('members');
  for (const [Platform, features] of [
    ['discord', ['groups', 'sendGroup', 'channels']],
    ['telegram', ['sendUser', 'sendGroup']]
  ]) {
    app.fixture.bots.push({ Platform, BotId: '42', key: JSON.stringify([Platform, '42']), features, state: 'ready', seen: Date.now() });
  }
  const { sync } = await import('../lib/features/contacts/index.js');
  const a = { platform: 'onebot', botId: '42' };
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
  await run('open', app.url, '--browser=chrome');
  const file = join(app.dir, 'browser.js');
  writeFileSync(
    file,
    'async page=>(' +
      verify.toString() +
      ')(page,' +
      JSON.stringify(app.password) +
      ',' +
      JSON.stringify(process.env.CONSOLE_SCREENSHOT || '') +
      ',' +
      JSON.stringify(app.url) +
      ')',
    { mode: 0o600 }
  );
  assert.match(await run('run-code', '--filename=' + file), /^### Result\n"passed"/);
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].userId, '77');
  assert.equal(decisions[0].approve, true);
  assert.deepEqual(
    app.fixture.sends.map((x) => [x.op, x.bot, x.user ?? x.group, x.confirm]),
    [
      ['sendUser', app.fixture.bots[0].key, '19', true],
      ['sendGroup', app.fixture.bots[0].key, '19', true],
      ['sendGroup', app.fixture.bots[1].key, '501', true],
      ['sendGroup', app.fixture.bots[2].key, '-822', true]
    ]
  );
  assert.equal(app.fixture.sends[2].channel, true);
  assert.equal(app.fixture.sends[2].guildId, '19');
  assert.deepEqual(kicks, [['19', '16', 'kick']]);
  console.log(
    'passed: migration, summary, filters, cleanup preview, cancel, confirm, access, group rules, approval, login, list sync, private and group targets, recent, mobile'
  );
} finally {
  await run('close').catch(() => {});
  await app.close();
}
async function verify(page, password, screenshot, entryUrl) {
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const text = (name, root = page) => root.getByText(name, { exact: true });
  const nav = (name) => text(name, page.locator('nav .links')).click();
  await page.setViewportSize({ width: 1366, height: 840 });
  const login = await page.request.post(new URL('/api/console/auth-login', page.url()).href, {
    data: { method: 'password', value: password }
  });
  if (!login.ok()) throw Error('框架登录失败');
  // Anonymous navigation may already have redirected to the framework login page.
  await page.goto(entryUrl);
  await page.locator('nav .links').waitFor();
  if (await page.locator('#credential').count()) throw Error('插件不应重复登录');
  await nav('群管中心');
  await text('启用入群验证').click();
  for (const name of ['平台审批', '平台黑名单', '按钮数量', '申请通知和列表显示审批按钮'])
    if (await text(name).count()) throw Error('OneBot 展示了不支持的功能 ' + name);
  await text('启用自动群管').click();
  await text('开启聊天管理指令').click();
  await page.getByLabel('本群管理员 ID（每行一个）').fill('1001');
  await page.getByLabel('本地黑名单 ID（每行一个）').fill('1002');
  await page.getByLabel('违禁词（每行一个）').fill('example');
  await text('保存分群配置').click();
  await text('确认保存', page.getByRole('alertdialog')).click();
  await text('本群配置已保存').waitFor();
  await text('入群申请').click();
  await page.getByLabel('筛选记录状态').selectOption('pending');
  await text('同意入群').click();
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
  await text('旧版迁移').click();
  await text('预览当前群').click();
  await page.getByText(/保留本群全部现有规则/).waitFor();
  await text('导入此群').click();
  await text('确认导入', page.getByRole('alertdialog')).click();
  await page.getByText(/已导入，源文件保持不变/).waitFor();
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
  await text('发言与昵称').click();
  await text('发言榜').click();
  await text('查昵称').first().click();
  await page
    .getByText(/测试旧昵称/)
    .first()
    .waitFor();
  await text('管理卡片').click();
  await text('预览卡片').click();
  await page.waitForFunction(() => document.querySelector('img[alt="管理卡片预览"]')?.naturalWidth === 820);
  await text('成员清理').click();
  await text('生成清理预览').click();
  await text('取消清理').click();
  await text('已取消清理').waitFor();
  await text('生成清理预览').click();
  await text('确认清理').click();
  await text('确认移出', page.getByRole('alertdialog')).click();
  await text('16 平台已确认').waitFor();
  await text('分群配置').click();
  await page.getByLabel('本群管理员 ID（每行一个）').waitFor();
  await page.setViewportSize({ width: 320, height: 800 });
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) throw Error('group center overflow');
  await page.setViewportSize({ width: 1366, height: 840 });
  for (const platform of ['discord', 'kook', 'douyin']) {
    const manual = page.locator('details').filter({ hasText: '手动指定群聊' });
    if (!(await manual.getByLabel('平台标识').isVisible())) await text('手动指定群聊').click();
    await manual.getByLabel('平台标识').fill(platform);
    await manual.getByLabel('机器人 ID').fill('42');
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
  await nav('群聊管理');
  await text('成员').first().click();
  await text('已同步成员').waitFor();
  await page.getByRole('dialog', { name: '测试群 · 群成员' }).getByRole('button', { name: '关闭' }).click();
  await nav('消息推送');
  await text('推送频率').click();
  const rate = page.getByRole('dialog', { name: '推送频率' });
  await rate.getByLabel('最小发送间隔（秒）').fill('0.1');
  await rate.getByLabel('每分钟最多发送（次）').fill('50');
  await text('保存频率', rate).click();
  await rate.waitFor({ state: 'hidden' });
  for (const [i, title] of ['发送私信', '发送群消息'].entries()) {
    if (i) {
      await text('群聊').click();
      await text('同步列表').click();
      await text('测试群').waitFor();
    }
    await text('发送消息').first().click();
    const modal = page.getByRole('dialog', { name: title, exact: true });
    await text('新增气泡', modal).click();
    const canvas = page.getByRole('dialog', { name: '气泡设计器' });
    await canvas.getByLabel('添加图片', { exact: true }).waitFor();
    if (await canvas.getByLabel('添加按钮组', { exact: true }).count()) throw Error('OneBot 不应展示交互按钮');
    if (Boolean(await canvas.getByLabel('添加@指定用户', { exact: true }).count()) !== Boolean(i)) throw Error('私信与群提及能力错误');
    await canvas.getByRole('textbox', { name: '回复文字' }).fill('你好');
    await text('应用气泡', canvas).click();
    await text('确认' + title, modal).click();
    await page.getByText(/平台已确认发送/).waitFor();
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
    await page.getByText(/已创建定时推送.*1 批/).waitFor();
  }
  await page.setViewportSize({ width: 320, height: 800 });
  if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) throw Error('mobile overflow');
  await page.setViewportSize({ width: 1366, height: 840 });
  for (const platform of ['discord', 'telegram']) {
    await page.getByLabel('选择机器人', { exact: true }).selectOption(JSON.stringify([platform, '42']));
    if (platform === 'discord') {
      await text('同步列表').click();
      await text('测试群').waitFor();
      await text('发送消息').first().click();
      await page.getByLabel('文字频道', { exact: true }).selectOption('501');
    } else {
      await page.getByLabel('群聊或会话 ID').fill('-822');
      await text('按 ID 发送').click();
    }
    const modal = page.getByRole('dialog', { name: '发送群消息', exact: true });
    await text('新增气泡', modal).click();
    const canvas = page.getByRole('dialog', { name: '气泡设计器' });
    await canvas.getByLabel('添加按钮组', { exact: true }).waitFor();
    if (Boolean(await canvas.getByLabel('添加下拉选择', { exact: true }).count()) !== (platform === 'discord'))
      throw Error('频道选择器能力错误');
    await canvas.getByRole('textbox', { name: '回复文字' }).fill('验证主动推送');
    await text('应用气泡', canvas).click();
    await text('确认发送群消息', modal).click();
    await page.getByText(/平台已确认发送/).waitFor();
  }
  await page.getByLabel('群聊或会话 ID').fill('-991,-992,-991');
  await text('按 ID 批量发送（2）').click();
  const compose = page.getByRole('dialog', { name: '发送群消息', exact: true });
  await text('新增气泡', compose).click();
  const builder = page.getByRole('dialog', { name: '气泡设计器' });
  await builder.getByRole('textbox', { name: '回复文字' }).fill('定时发送示例');
  await text('应用气泡', builder).click();
  await compose.locator('input[type=datetime-local]').fill('2099-12-31T12:00');
  await text('确认定时推送', compose).click();
  await page.getByText(/已创建定时推送/).waitFor();
  await text('推送记录').click();
  await text('已定时').first().click();
  await text('取消剩余推送', page.locator('details[open]')).click();
  await text('确认取消', page.getByRole('alertdialog')).click();
  await text('已取消').first().waitFor();
  await text('返回推送').click();
  await text('批量识别 ID').click();
  await page.getByLabel('批量 ID', { exact: true }).fill('99888，-99889 99888');
  await text('识别 ID').click();
  await text('导入所选（2）').click();
  await text('确认导入', page.getByRole('alertdialog')).click();
  await text('99888').first().waitFor();
  await text('群聊').first().click();
  await text('-99889').first().waitFor();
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
  await text('名单导入导出').click();
  await text('导入记录', transfer).click();
  await transfer
    .getByText(/已修正 1 条/)
    .first()
    .waitFor();

  await text('撤销导入', transfer).first().click();
  await text('确认撤销', page.getByRole('alertdialog')).click();
  await text('已撤销导入').waitFor();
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

  await nav('最近会话');
  await text('暂无最近会话').waitFor();
  if (errors.length) throw Error(errors.join(', '));
  return 'passed';
}
