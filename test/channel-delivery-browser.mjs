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
    await page.getByLabel('选择机器人',{exact:true}).selectOption(key);
    await page.getByRole('complementary',{name:'当前页会话'}).getByText('频道会话',{exact:true}).click();
    await page.getByRole('button',{name:'气泡设计器',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'发送群消息',exact:true});
    await dialog.getByText(/文字频道 · 777 · 所属服务器 19/).waitFor();
    await dialog.getByText('新增气泡',{exact:true}).click();
    const bubble = page.getByRole('dialog',{name:'气泡设计器'});
    await bubble.getByRole('textbox',{name:'回复文字'}).fill('频道测试');
    await bubble.getByText('应用气泡',{exact:true}).click();
    const confirm = dialog.getByRole('button',{name:'确认发送群消息'});
    await auditDialog(dialog,confirm);
    await confirm.click();
    await dialog.waitFor({state:'hidden'});
    assert.equal(app.fixture.sends.length,1);
    const sent = app.fixture.sends[0];
    assert.equal(sent.group,'777');
    assert.equal(sent.guildId,'19');
    assert.equal(sent.channel,true);
    await page.getByLabel('选择机器人',{exact:true}).selectOption(qqKey);
    for (const [scope,name,label,expected] of qqScopes) {
      const list = page.getByRole('complementary',{name:'当前页会话'});
      await list.getByText(name,{exact:true}).click();
      await page.getByRole('button',{name:'气泡设计器',exact:true}).click();
      const privateTarget = ['user','direct'].includes(scope);
      const title = privateTarget ? '发送私信' : '发送群消息';
      const editor = page.getByRole('dialog',{name:title,exact:true});
      await editor.getByText(new RegExp(label+' · qq-same-id')).waitFor();
      await editor.getByText('新增气泡',{exact:true}).click();
      await bubble.getByRole('textbox',{name:'回复文字'}).fill(name);
      await bubble.getByText('应用气泡',{exact:true}).click();
      await editor.getByRole('button',{name:'确认'+title,exact:true}).click();
      await editor.waitFor({state:'hidden'});
      const last = app.fixture.sends.at(-1);
      assert.equal(last.deliveryScope,expected);
      assert.equal(last.bot,qqKey);
      assert.equal(last.user??last.group,'qq-same-id');
    }
    assert.equal(app.fixture.sends.length,5);
    console.log('PASS Discord and QQ shared ID delivery');
  });
} finally {
  await app.close();
}
