import { selectRobot } from './select-robot.mjs';
import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';
import { auditDialog } from './dialog-audit.mjs';

const app = await instance(true);
try {
  const {remember,flush} = await import('../lib/app/lifecycle.js');
  const account = {platform:'discord',botId:'42'};
  const key = JSON.stringify([account.platform,account.botId]);
  app.fixture.bots.push({Platform:'discord',BotId:'42',key,features:['sendGroup','channels'],state:'ready',seen:Date.now()});
  remember(account,'group','777','频道会话','','',{scope:'channel',id:'777',guildId:'19'});
  const qqKey = JSON.stringify(['qq-bot','42']);
  app.fixture.bots.push({Platform:'qq-bot',BotId:'42',key:qqKey,features:['sendUser','sendGroup','channels'],state:'ready',seen:Date.now()});
  const qqScopes = [['user','好友测试','用户私信','c2c'],['group','普通群测试','群聊','group'],['channel','频道测试','文字频道','channel'],['direct','频道私信测试','频道私信','direct']];
  for (const [scope,name] of qqScopes)
    remember({platform:'qq-bot',botId:'42'},['user','direct'].includes(scope)?'user':'group','qq-same-id',name,'','',{scope,id:'qq-same-id'});
  await flush();
  const {observe}=await import('../lib/features/contacts/worker.js');
  observe(account,'connection.ready');
  await withChrome(async page=>{
    page.setDefaultTimeout(5000);
    assert.ok((await page.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'password',value:app.password}})).ok());
    await page.goto(app.url);
    await page.locator('nav .links').getByText('聊天室',{exact:true}).click();
    await selectRobot(page,key);
    await page.getByRole('complementary',{name:'当前页会话'}).getByText('频道会话',{exact:true}).click();
    const address={...account,scope:'group',id:'777',destination:{scope:'channel',id:'777',guildId:'19'}};
    const {recordChat}=await import('../lib/features/contacts/chat.js');
    await recordChat(address,{UserId:'88',MessageId:'archived',MessageText:'连续性验收'});
    const editor=page.locator('.chat-editor textarea');
    const save=page.waitForResponse(res=>res.url().includes('chat-state') && res.request().postDataJSON().mode==='draft');
    await editor.fill('刷新恢复草稿');
    assert.equal((await save).status(),200);
    await page.reload();
    await page.locator('nav .links').getByText('聊天室',{exact:true}).click();
    await selectRobot(page,key);
    await page.waitForFunction(()=>document.querySelector('.chat-editor textarea')?.value==='刷新恢复草稿');
    await page.getByLabel('聊天归档',{exact:true}).click();
    await page.getByLabel('搜索全部会话').fill('连续性验收');
    await page.getByLabel('搜索全部会话').press('Enter');
    await page.getByRole('dialog').getByText('连续性验收',{exact:false}).click();
    await page.locator('.chat-line').filter({hasText:'连续性验收'}).waitFor();
    await page.getByText('返回搜索结果',{exact:true}).click();
    assert.equal(await page.getByLabel('搜索全部会话').inputValue(),'连续性验收');
    await page.keyboard.press('Escape');
    const list=page.getByRole('complementary',{name:'当前页会话'});
    async function open(name){
      await list.getByText(name,{exact:true}).click();
      await editor.waitFor();
    }
    await selectRobot(page,qqKey);
    for(const name of ['好友测试','普通群测试']){
      await open(name);
      const done=page.waitForResponse(res=>res.url().includes('chat-state') && res.request().postDataJSON().mode==='draft');
      await editor.fill('私有草稿'+name);
      assert.equal((await done).status(),200);
    }
    await page.reload();
    await page.locator('nav .links').getByText('聊天室',{exact:true}).click();
    await selectRobot(page,qqKey);
    for(const name of ['好友测试','普通群测试']){
      await open(name);
      assert.equal(await editor.inputValue(),'私有草稿'+name);
    }
    await selectRobot(page,key);
    await open('频道会话');
    assert.equal(await editor.inputValue(),'刷新恢复草稿');
    const sync=async params=>{
      const response=await fetch(app.url+'api/chat-state',{method:'POST',headers:{Authorization:'Bearer '+app.token,'Content-Type':'application/json'},body:JSON.stringify({...account,room:address,...params})});
      assert.equal(response.status,200);
      return (await response.json()).data;
    };
    const thread=Object.values((await sync({mode:'load'})).rows).find(x=>x.draft?.text==='刷新恢复草稿');
    assert.ok(thread?.revision);
    await sync({mode:'draft',patch:{base:thread.revision,draft:{text:'设备二编辑'}}});
    await editor.fill('设备一编辑');
    const conflict=page.getByRole('dialog',{name:'选择要保留的草稿'});
    await conflict.getByText(/设备二编辑/).waitFor();
    await conflict.getByText(/设备一编辑/).click();
    await conflict.waitFor({state:'hidden'});
    assert.equal(await editor.inputValue(),'设备一编辑');
    await page.route('**/api/contacts?kind=chat&**',route=>route.fulfill({status:403,contentType:'application/json',body:'{}'}));
    await page.locator('.chat-editor textarea').waitFor({state:'detached',timeout:8500});
    assert.equal(await page.getByText('连续性验收',{exact:true}).count(),0);
    console.log('PASS 双端草稿冲突选择、403 撤权清屏');
    console.log('PASS A2 刷新、切账号与同号群私聊隔离，C4 搜索定位与返回');
  });
} finally {await app.close();}
