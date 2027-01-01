import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';
import { selectRobot } from './select-robot.mjs';
const app=await instance(true);
try {
  const other=JSON.stringify(['onebot','43']);
  app.fixture.bots.push({...app.fixture.bots[0],BotId:'43',key:other});
  await withChrome(async page=>{
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    assert.ok((await page.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'password',value:app.password}})).ok());
    await page.route('**/api/state',async route=>{
      const response=await route.fetch(), json=await response.json();
      json.data.commands=Array.from({length:10000},(_,i)=>({id:'cmd'+i,trigger:'/cmd'+i,app:'demo',kind:'精确',description:i%4?'测试':'长文本'.repeat(45)}));
      await route.fulfill({response,json});
    });
    await page.goto(app.url+'#/app-commands');
    const first=page.getByText('/cmd0',{exact:true}), end=page.getByText('/cmd9999',{exact:true});
    await first.waitFor();
    const scrollRegion=()=>page.locator('.app-command').first().evaluateHandle(el=>{
      for(let p=el.parentElement;p;p=p.parentElement)
        if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.clientHeight<p.scrollHeight)return p;
      return document.scrollingElement;
    });
    let region=await scrollRegion();
    if (process.env.CONSOLE_PROFILE_SCROLL === '1') {
      const client = await page.context().newCDPSession(page);
      await client.send('Performance.enable');
      const metrics = async () => Object.fromEntries(
        (await client.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])
      );
      for (let pass = 0; pass < 3; pass++) {
        const start = await metrics();
        await region.evaluate(async el => {
          for (let i = 0; i < 65; i++) {
            el.scrollTop = el.scrollHeight * (i / 65);
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
          }
        });
        const end = await metrics();
        const ms = name => Math.round((end[name] - start[name]) * 1000);
        console.log('scroll', pass + 1, 'task-ms', ms('TaskDuration'), 'script-ms', ms('ScriptDuration'), 'layout-ms', ms('LayoutDuration'));
      }
      await client.detach();
    }
    await region.evaluate(el=>el.scrollTop=el.scrollHeight*0.5);
    await page.waitForFunction(()=>Number(document.querySelector('.app-command b')?.textContent.slice(4))>1000);
    const count=await page.locator('.app-command').count();
    assert.ok(count<100);
    await region.evaluate(el=>el.scrollTop=el.scrollHeight);
    await end.waitFor();
    await end.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    assert.ok(await end.isVisible());
    await region.evaluate(el=>el.scrollTop=0);
    await first.waitFor();
    await page.setViewportSize({width:375,height:740});
    await page.waitForTimeout(300);
    region=await scrollRegion();
    await region.evaluate(el=>el.scrollTop=el.scrollHeight);
    await end.waitFor();
    await page.getByPlaceholder('搜索指令、描述或应用').fill('cmd9999');
    await page.waitForFunction(()=>document.querySelectorAll('.app-command').length===1);
    await selectRobot(page,other);
    await first.waitFor();
    await selectRobot(page,app.fixture.bots[0].key);
    await end.waitFor();
    assert.equal(await page.locator('.app-command').count(),1);
    assert.deepEqual(errors,[]);
    console.log('PASS 10000 variable height rows, mounted',count,'mobile, last row, isolated search');
  });
}finally{await app.close();}
