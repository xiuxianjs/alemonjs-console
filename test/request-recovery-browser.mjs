import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  app.fixture.bots[0].features.push('requests','decide');
  await withChrome(async page=>{
    page.setDefaultTimeout(5000);
    assert.ok((await page.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'password',value:app.password}})).ok());
    let reads = 0;
    let decisions = 0;
    await page.route('**/api/social',async route=>{
      const {op,history}=route.request().postDataJSON();
      if (op==='decide') {
        decisions++;
        if (decisions === 1) return route.fulfill({ status: 503, json: { message: '模拟处理超时' } });
        return route.fulfill({ json: { data: { state: 'completed' } } });
      }
      if (op!=='requests') return route.continue();
      reads++;
      if (reads===1 || reads===3) return route.fulfill({status:503,json:{message:'模拟申请读取故障'}});
      return route.fulfill({json:{data:history ? [] : [{id:'req1',name:'示例申请人',note:'问候',state:'pending'}]}});
    });
    await page.goto(app.url);
    await page.locator('nav .links').getByText('联系人',{exact:true}).click();
    await page.getByRole('button',{name:'新朋友',exact:true}).click();
    await page.setViewportSize({width:320,height:720});
    const refresh=page.getByRole('button',{name:'刷新列表',exact:true});
    const problem=page.getByRole('alert').filter({hasText:'读取申请失败'});
    await problem.waitFor();
    assert.equal(await page.getByText('暂无待处理申请').count(),0);
    await refresh.click();
    const accept=page.getByRole('button',{name:/同意 · 示例申请人/});
    await accept.waitFor();
    await refresh.click();
    await problem.filter({hasText:'审批已暂停'}).waitFor();
    assert.equal(await accept.count(),0);
    await refresh.click();
    await accept.waitFor();
    await page.getByLabel('显示已处理申请').check();
    await page.getByText('暂无申请记录',{exact:true}).waitFor();
    assert.equal(await problem.count(),0);
    assert.equal(reads,5);
    await page.getByLabel('显示已处理申请').uncheck();
    await accept.waitFor();
    await accept.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    const confirm = dialog.getByRole('button', { name: '确认同意' });
    await confirm.focus();
    await page.keyboard.press('Tab');
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)));
    await page.keyboard.press('Shift+Tab');
    assert.ok(await confirm.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(decisions, 0);
    assert.ok(await accept.evaluate(el => el === document.activeElement));
    await accept.click();
    await confirm.click();
    await page.getByRole('status').filter({ hasText: '结果未确认' }).waitFor();
    assert.equal(await accept.count(), 0);
    await refresh.click();
    await accept.click();
    await confirm.click();
    await page.getByText('暂无待处理申请', { exact: true }).waitFor();
    assert.equal(decisions, 2);
    await page.waitForFunction(() => document.activeElement.textContent.trim() === '刷新列表');
    assert.ok(await refresh.evaluate(el => document.activeElement === el));
    console.log('PASS request recovery, confirmation and focus');
  });
} finally {
  await app.close();
}
