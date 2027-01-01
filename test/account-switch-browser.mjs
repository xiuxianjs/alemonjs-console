import { bubbleEditor } from './bubble-editor.mjs';
import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  const first = app.fixture.bots[0];
  app.fixture.bots.push({ ...first, BotId:'43', key:JSON.stringify(['onebot','43']) });
  const {saveFlows,flows} = await import('../lib/engine/workflow-store.js');
  const {claimTimer} = await import('../lib/engine/timer-ledger.js');
  const seeded = ['42','43'].map(botId => ({
    id:'flow-'+botId, name:'定时任务'+botId, enabled:false,
    trigger:{ kind:'timer',days:[1],at:'09:15',target:{scope:'group',targetId:'201',platform:'onebot',botId} },
    steps:[{kind:'send',text:'test'}]
  }));
  saveFlows(seeded);
  for (const job of flows(true)) claimTimer(job, 29000000).finish('failed');
  await withChrome(async page => {
    page.setDefaultTimeout(8000);
    page.setDefaultNavigationTimeout(10000);
    const errors = [], requests = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => {
      if (r.url().endsWith('/api/push')) requests.push(r.postDataJSON());
    });
    const button = name => page.getByRole('button',{name,exact:true});
    const header = page.locator('.client-head summary');
    async function change(id) {
      assert.equal(await header.count(),1);
      await header.click();
      await page.locator('.client-head .account-option').filter({hasText:id}).click();
      await page.locator('.client-head .account-option[aria-pressed=true]').filter({hasText:id}).waitFor({state:'attached'});
    }
    assert.ok((await page.request.post(new URL('/api/console/auth-login',app.url).href,
      {data:{method:'password',value:app.password}})).ok());
    await page.goto(app.url+'#/friends');
    const search=page.locator('.contact-finder input');
    await search.fill('好友甲');
    await change('43');
    await search.waitFor();
    assert.equal(await search.inputValue(),'');
    await search.fill('好友乙');
    await change('42');
    await page.waitForFunction(()=>document.querySelector('.contact-finder input')?.value==='好友甲');
    await page.goto(app.url+'#/push-history');
    await button('新建推送').click();
    await page.getByLabel('任务名称',{exact:true}).fill('甲的任务');
    await bubbleEditor(page).write('甲的草稿');
    await button('保存草稿').click();
    await button('草稿已保存').waitFor();
    await change('43');
    await button('草稿').click();
    await page.locator('.task-scroll').waitFor();
    assert.equal(await page.getByText('甲的任务',{exact:true}).count(),0);
    await button('全部').click();
    await button('新建推送').click();
    await bubbleEditor(page).list.waitFor();
    assert.equal(await bubbleEditor(page).read(),'');
    assert.ok(requests.some(r=>r.method==='listPushes' && r.input.botId==='43'));
    assert.ok(requests.filter(r=>r.method==='listPushes' && !r.input.accountsOnly).every(r=>r.input.botId));
    await change('42');
    await button('草稿').click();
    await page.locator('.task-entry').filter({hasText:'甲的任务'}).click();
    assert.equal(await bubbleEditor(page).read(),'甲的草稿');
    const session = (await (await page.request.get(app.url+'api/session')).json()).data.id;
    const call = (method,input) => page.request.post(app.url+'api/push',{
      headers:{'X-Panel-Session':session},data:{method,input}
    });
    const key43=JSON.stringify(['onebot','43']);
    const draft=(await (await call('listPushDrafts',{account:first.key})).json()).data[0];
    assert.deepEqual((await (await call('listPushDrafts',{account:key43})).json()).data,[]);
    assert.equal((await call('deletePushDraft',{account:key43,id:draft.id,revision:draft.revision})).status(),409);
    await page.goto(app.url+'#/workflows');
    const title=page.getByLabel('任务名称',{exact:true});
    await title.waitFor();
    assert.equal(await title.inputValue(),'定时任务42');
    assert.equal(await page.getByText('定时任务43',{exact:true}).count(),0);
    await title.fill('修改任务42');
    await button('保存任务').click();
    await page.waitForFunction(()=>!document.querySelector('.wfBar')?.innerText.includes('未保存'));
    assert.deepEqual(flows(true).map(x=>x.name),['修改任务42','定时任务43']);
    await change('43');
    await title.waitFor();
    assert.equal(await title.inputValue(),'定时任务43');
    await page.reload();
    await title.waitFor();
    assert.equal(await title.inputValue(),'定时任务43');
    const ledger = page.waitForResponse(r=>r.url().endsWith('/api/timer-ledger'));
    await button('定时执行台账').click();
    assert.deepEqual((await (await ledger).json()).data.rows.map(r=>r.job),['flow-43']);
    await page.keyboard.press('Escape');
    await change('42');
    await page.goto(app.url+'#/chat');
    await page.locator('.qq-live-sidebar').waitFor();
    await change('43');
    await page.setViewportSize({width:375,height:720});
    await change('42');
    for (const route of ['friends','statistics','settings','push-history']) {
      await page.goto(app.url+'#/'+route);
      await change('43');
      await change('42');
      assert.equal(await page.locator('select:is([aria-label="选择机器人"],[aria-label="发送账号"],[aria-label="统计机器人"],[aria-label="预判账号"])').count(),0);
    }
    await change('43');
    app.fixture.bots.splice(1);
    saveFlows(flows(true).filter(job=>job.id==='flow-42'));
    await page.reload();
    await page.getByText(/上次使用的机器人不可用/).waitFor();
    assert.equal(await page.locator('.account-option[aria-pressed=true]').count(),0);
    await change('42');
    await page.locator('.task-scroll').waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS account switching, scoped searches, draft ownership, workflows, timer ledger, reload, unavailable robot, mobile header');
  });
} finally {
  await app.close();
}
