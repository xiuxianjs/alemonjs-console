import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  app.fixture.batch = { rows: Array.from({length: 31}, (_, i) => ({ id: String(100 + i), name: i === 30 ? '联系人30' + 'W'.repeat(96) : '联系人' + i, note: '' })), partial: false };
  await withChrome(async page => {
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      let text = '';
      Object.defineProperty(navigator, 'clipboard', { configurable:true, value: {
        writeText: async source => { text = source; }, readText: async () => text
      }});
    });
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, {data:{method:'password',value:app.password}})).ok());
    await page.goto(app.url);
    const button = name => page.getByRole('button', {name, exact:true});
    const nav = name => page.locator('nav .links').getByText(name, {exact:true}).click();
    const paste = async data => {
      if (!(await page.getByLabel('消息配置文本').count())) await button('粘贴消息').click();
      await page.getByLabel('消息配置文本').fill(data);
      await button('校验并填入消息').click();
    };
    await nav('好友管理');
    assert.equal(await button('消息推送').count(), 0);
    await button('刷新列表').click();
    await button('选择本页').click();
    await button('批量推送（30）').waitFor();
    assert.ok(await button('选择本页').isDisabled());
    const search = page.getByPlaceholder('搜索名称或 ID');
    await search.fill('no-match-999999');
    await page.getByText('已选 30 个，当前页外 30 个').waitFor();
    assert.ok(await button('选择本页').isDisabled());
    await search.fill('');
    await button('下一页').click();
    await button('选择本页').click();
    await button('批量推送（31）').click();
    const modal = page.getByRole('dialog',{name:'发送私信',exact:true});
    await page.setViewportSize({width: 375, height: 740});
    const summary = modal.getByText('核对推送对象（31）');
    await summary.focus();
    await page.keyboard.press('Enter');
    const lookup = modal.getByPlaceholder('输入名称或 ID 核对');
    await lookup.fill('130');
    await modal.getByText('匹配 1 个，发送范围仍为 31 个').waitFor();
    await modal.getByText(/^联系人30W+ · 130$/).waitFor();
    assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await lookup.fill('99999');
    await modal.getByText('匹配 0 个，发送范围仍为 31 个').waitFor();
    await summary.click();
    const schedule = modal.locator('input[type=datetime-local]');
    await schedule.fill('2099-12-31T12:00');
    await paste(JSON.stringify({rules:[{blocks:[{type:'mention',userId:'123'}]}]}));
    await modal.getByText(/私信不支持提及/).waitFor();
    const blocks = [{type:'text',text:'首条'}, {type:'text',text:'下一条',newBubble:true}];
    await paste(JSON.stringify({ rules:[{trigger:'/test',blocks}] }));
    await modal.getByText(/已填入 2 个气泡/).waitFor();
    assert.equal(await schedule.inputValue(),'2099-12-31T12:00');
    const submissions = [];
    await page.route('**/api/social', async route => {
      const body = route.request().postDataJSON();
      if (body.op !== 'sendUser') return route.continue();
      submissions.push(body);
      await route.fulfill({ status: 503, json: { message: '模拟队列繁忙' + submissions.length } });
    });
    for (const attempt of [1, 2]) {
      await button('确认定时推送').click();
      await modal.getByText('模拟队列繁忙' + attempt, {exact:false}).waitFor();
      await modal.getByRole('alert').filter({hasText:'已保留草稿'}).waitFor();
      assert.equal(await schedule.inputValue(), '2099-12-31T12:00');
      assert.equal(submissions.at(-1).targets.length, 31);
      assert.deepEqual(submissions.at(-1).blocks, blocks);
    }
    assert.ok(submissions[0].requestId);
    assert.deepEqual(submissions[1], submissions[0]);
    await page.unroute('**/api/social');
    await button('复制消息').click();
    await modal.getByText('已复制消息',{exact:true}).waitFor();
    const source = await page.evaluate(() => navigator.clipboard.readText());
    assert.deepEqual(JSON.parse(source), {type:'alemonjs.message',version:1,blocks});
    await modal.getByRole('button',{name:'关闭',exact:true}).click();
    await button('放弃修改').click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await button('导航').click();
    const menu = page.getByRole('dialog', {name:'导航'});
    await menu.getByRole('button', {name:'群聊管理', exact:true}).click();
    await menu.waitFor({state:'hidden'});
    await page.setViewportSize({width: 1280, height: 800});

    await button('刷新列表').click();
    await button('批量推送（0）').waitFor();
    await nav('自定义指令');
    await page.getByText('＋ 新增指令',{exact:true}).click();
    await page.getByPlaceholder('/早安').fill('/保留');
    await paste(source);
    await page.getByText(/已填入 2 个气泡/).waitFor();
    assert.equal(await page.getByPlaceholder('/早安').inputValue(),'/保留');
    await paste(JSON.stringify({responses:[{blocks:[{type:'text',text:'替换后'}]}]}));
    await button('替换消息').click();
    await page.getByText(/已填入 1 个气泡/).waitFor();
    assert.equal(app.fixture.sends.length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS selection, permissions, message reuse, draft isolation');
  });
} finally {
  await app.close();
}
