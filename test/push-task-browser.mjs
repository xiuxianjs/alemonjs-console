import { bubbleEditor } from './bubble-editor.mjs';
import { checkpoint } from './surface-review.mjs';
import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  app.fixture.batch = {
    rows: Array.from({ length: 31 }, (_, i) => ({
      id: String(100 + i),
      name: ['阿宁', '白露', '小飞', '江南', '周远', '木木', '小林', '晚风'][i] || '联系人' + i
    })),
    partial: false
  };
  await withChrome(async page => {
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      let text = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async source => {
            text = source;
          },
          readText: async () => text
        }
      });
    });
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, { data: { method: 'password', value: app.password } })).ok());
    await page.goto(app.url);
    const button = name => page.getByRole('button', { name, exact: true });
    const showActions = async () => {
      const trigger = page.locator('.contact-menu-trigger');
      await trigger.waitFor();
      if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
    };
    const nav = name => page.locator('nav .links').getByText(name, { exact: true }).click();
    const snap = async name => {
      if (process.env.PUSH_CAPTURE) await page.screenshot({ path: process.env.PUSH_CAPTURE + '/' + name + '.png' });
    };
    await nav('联系人');
    await showActions();
    await button('刷新列表').click();
    await page.locator('.contact-entry').first().waitFor();
    await nav('消息推送');
    await button('新建推送').click();
    await page.getByLabel('任务名称', {exact:true}).fill('每周活动提醒');
    await bubbleEditor(page).write('第一版正文');
    await snap('pending');
    assert.ok(await button('发送').isDisabled());
    await button('保存草稿').click();
    await button('草稿已保存').waitFor();
    await page.reload();
    await button('草稿').click();
    await page.locator('.task-entry').filter({hasText:'每周活动提醒'}).click();
    const editor = await bubbleEditor(page).list.elementHandle();
    await button('收件人').click();
    const dialog = page.getByRole('dialog',{name:'选择收件人'});
    await dialog.waitFor();
    await checkpoint(page, 15, '收件人选择');
    assert.ok(await editor.evaluate(el=>el.isConnected && el.getBoundingClientRect().height > 0));
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.ok(await button('收件人').evaluate(el=>document.activeElement===el));
    assert.equal(await bubbleEditor(page).read(),'第一版正文');
    await button('收件人').click();
    await snap('picker');
    await page.getByLabel('选择 阿宁', { exact: true }).check();
    await page.getByLabel('选择 白露', { exact: true }).check();
    await snap('chosen');
    await page.setViewportSize({width:375,height:740});
    await snap('chosen-mobile');
    await page.setViewportSize({width:1366,height:840});
    await button('确认收件人（2）').click();
    assert.ok(await editor.evaluate(el=>el.isConnected));
    assert.match(await button('收件人').innerText(),/阿宁、白露/);
    const name = page.getByLabel('任务名称', { exact: true });
    const body = bubbleEditor(page);
    assert.equal(await name.inputValue(), '每周活动提醒');
    assert.equal(await body.read(), '第一版正文');
    await button('收件人').click();
    await button('指定群聊').click();
    await button('取消选择').click();
    await page.getByRole('region',{name:'发送私信',exact:true}).waitFor();
    assert.equal(await body.read(), '第一版正文');
    await body.write('周六晚八点，记得来参加本周的活动！');
    await button('发送设置').click();
    await page.locator('input[type=datetime-local]').fill('2099-04-04T20:00');
    await page.getByLabel('重复周期').selectOption('7');
    await page.getByLabel('总发送次数').fill('6');
    await checkpoint(page, 17, '周期设置');
    await button('确定').click();
    await button('保存草稿').click();
    await button('草稿已保存').waitFor();
    await page.reload();
    await button('草稿').click();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).click();
    await button('草稿已保存').waitFor();
    assert.equal(await body.read(), '周六晚八点，记得来参加本周的活动！');
    await button('发送设置').click();
    assert.equal(await page.getByLabel('重复周期').inputValue(), '7');
    await page.keyboard.press('Escape');
    await snap('writing');
    await page.setViewportSize({ width: 375, height: 740 });
    await snap('writing-mobile');
    await button('确认周期推送（6 次）').click();
    await button('创建周期计划').click();
    await page.getByLabel('查看周期回执').waitFor();
    assert.equal(await page.locator('.mail-bubble').innerText(), '周六晚八点，记得来参加本周的活动！');
    await button('暂停计划').click();
    await button('继续计划').waitFor();
    await page.locator('.receipt-counts').getByText('已暂停').waitFor();
    assert.ok(await button('继续计划').evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    await button('继续计划').click();
    await button('暂停计划').waitFor();
    await snap('receipt-mobile');
    await button('查看回执').click();
    await page.getByLabel('搜索发送对象').waitFor();
    assert.equal(await page.locator('.mail-body').isVisible(),false);
    await snap('details-mobile');
    await button('返回正文').click();
    assert.ok(await page.locator('.mail-bubble').evaluate(el => el.getBoundingClientRect().top > 0));
    await button('返回任务列表').click();
    await button('计划中').click();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).waitFor();
    await snap('plans-mobile');
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).click();
    await page.getByLabel('查看周期回执').selectOption({ index: 1 });
    await page
      .locator('.client-push')
      .getByText(/04\/11|4\/11/)
      .first()
      .waitFor();
    await snap('receipt');
    await button('停止周期计划').click();
    await button('停止计划').click();
    await page.getByText('已取消 12 个待发目标').waitFor();
    await button('已结束').click();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).waitFor();
    await page.locator('.task-entry').filter({ hasText: '每周活动提醒' }).click();
    await button('复用正文新建任务').click();
    assert.equal(await body.read(),'周六晚八点，记得来参加本周的活动！');
    await button('收件人').click();
    await page.locator('.push-person').first().click();
    await button('确认收件人（1）').click();
    assert.equal(await body.read(), '周六晚八点，记得来参加本周的活动！');
    await button('发送设置').click();
    assert.equal(await page.locator('input[type=datetime-local]').inputValue(), '');
    assert.equal(await page.getByLabel('重复周期').inputValue(), '0');
    assert.equal(await page.getByText('核对推送对象（2）').count(), 0);
    await page.goto('about:blank');
    const portrait = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 800;
      const context = canvas.getContext('2d');
      context.fillStyle = '#336699';
      context.fillRect(0, 0, 400, 800);
      return Array.from(new Uint8Array(await (await new Promise(resolve => canvas.toBlob(resolve))).arrayBuffer()));
    });
    await page.route('**/api/preview', route => route.fulfill({contentType:'image/png',body:Buffer.from(portrait)}));
    let confirmed = false;
    // Exercise the overview shortcut using the real task response, with one ambiguous receipt.
    await page.route('**/api/push', async route => {
      if (route.request().postDataJSON().method !== 'listPushes' || route.request().postDataJSON().input?.accountsOnly) return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      const row = json.data.items[0];
      row.state = 'unconfirmed';
      row.items[0].state = 'unconfirmed';
      if (confirmed) {
        row.state = 'confirmed';
        row.items.forEach(item => { item.state = 'confirmed'; });
        row.message = [
          {type:'text', text:'本周六晚八点，我们在群里见！'},
          {type:'text', text:'活动安排', style:'bold', newBubble:true},
          {type:'text', text:'\n20:00　签到\n20:15　组队挑战\n21:00　抽奖'},
          {type:'canvas', newBubble:true, canvas:{width:400,height:800,background:'#ffffff',
            layers:[{type:'rect',x:0,y:0,width:400,height:800,color:'#336699',radius:0}]}},
          {type:'text', text:'想参加的朋友，周五前回复「报名」即可。'}
        ];
        delete row.runs;
        delete row.plan;
        delete row.scheduleAt;
        json.data.items = [row];
        json.data.total = 1;
      }
      await route.fulfill({response, json});
    });
    await page.goto(app.url + '#/overview');
    await page.locator('.client-entry').filter({hasText:'推送待处理'}).click();
    await page.locator('.task-receipt').getByText(/回执不明 1/).waitFor();
    assert.equal(await page.getByRole('button', {name:/重试失败目标/}).count(), 0);
    await button('查看回执').click();
    await page.getByRole('button', {name:'核实后重试'}).waitFor();
    await button('返回正文').click();
    confirmed = true;
    await button('刷新记录').click();
    await page.locator('.receipt-counts').getByText('平台已确认 2').waitFor();
    const bubbles = page.locator('.mail-body .mail-bubble');
    assert.equal(await bubbles.count(), 3);
    assert.match(await bubbles.nth(1).textContent(), /活动安排.*20:00.*21:00/s);
    const checkLetter = async () => {
      const body = page.locator('.mail-body');
      const header = page.locator('.mail-envelope');
      const image = bubbles.last().locator('.miniCanvas img');
      await image.waitFor();
      const bounds = await image.boundingBox();
      assert.ok(bounds.height <= 281 && Math.abs(bounds.height - bounds.width * 2) < 2);
      assert.ok(await image.evaluate(img => Math.abs(img.closest('.miniCanvas').clientHeight - img.clientHeight) < 2));
      const before = await header.boundingBox();
      await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
      assert.ok(await body.evaluate(el => el.scrollTop > 0));
      assert.deepEqual(await header.boundingBox(), before);
      assert.equal(await page.locator('.mail-letter').evaluate(el => el.scrollTop), 0);
    };
    await checkLetter();
    await snap('sent');
    await page.setViewportSize({width:375,height:740});
    await checkLetter();
    await snap('sent-mobile');
    await page.unroute('**/api/push');
    await page.reload();
    await page.setViewportSize({width:1366,height:840});
    await button('已结束').click();
    const endedTask = page.locator('.task-entry').filter({hasText:'每周活动提醒'}).first();
    await endedTask.waitFor();
    await button('选择记录').click();
    await endedTask.locator('..').getByRole('checkbox').check();
    await button('删除（1）').click();
    await page.getByRole('alertdialog').getByRole('button',{name:'删除记录'}).click();
    await endedTask.waitFor({state:'hidden'});
    assert.equal(app.fixture.sends.length, 0);
    assert.deepEqual(errors, []);
    console.log('PASS save, restore, schedule, mobile, plan receipts, cancel');
  });
} finally {
  await app.close();
}
