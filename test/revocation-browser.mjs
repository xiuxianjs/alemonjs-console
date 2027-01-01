import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
try {
  const {authenticate} = await import(new URL('./application/runtime/console/auth.js',import.meta.resolve('alemonjs')));
  const roles = input => authenticate('auth-roles','Bearer '+app.token,input);
  const name = 'draft-sender';
  const initial = await roles({});
  const assigned = await roles({op:'role',name,revision:initial.revision,access:[{app:'alemonjs-console',actions:['view.push','push.createPush']}]});
  const role = assigned.roles.find(r=>r.name===name).id;
  const account = await roles({op:'account',revision:assigned.revision,name,password:app.password,enabled:true,role});
  await withChrome(async page=>{
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      let content='';
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{content=value;},readText:async()=>content}});
    });
    assert.ok((await page.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'member',name,value:app.password}})).ok());
    await page.goto(app.url);
    await page.locator('nav .links').getByText('消息推送',{exact:true}).click();
    const click = label=>page.getByRole('button',{name:label,exact:true}).click();
    await click('新建推送');
    await click('收件人');
    await click('指定好友');
    await page.getByLabel('用户 ID',{exact:true}).fill('70001');
    await click('加入');
    await click('确认收件人（1）');
    const modal = page.getByRole('region',{name:'发送私信',exact:true});
    assert.equal(await modal.getByRole('button',{name:'历史消息',exact:true}).count(),0);
    await click('粘贴配置');
    await page.getByLabel('消息配置文本').fill('base64://AAAA');
    await click('校验并填入消息');
    await modal.getByText(/当前账号没有上传素材权限/).waitFor();
    const blocks=[{type:'text',text:'权限撤销测试'}];
    await page.getByLabel('消息配置文本').fill(JSON.stringify({type:'alemonjs.message',version:1,blocks}));
    await click('校验并填入消息');
    await modal.getByText(/已填入 1 个气泡/).waitFor();
    await roles({op:'role',revision:account.revision,id:role,name,access:[{app:'alemonjs-console',actions:['view.friends']}]});
    const response=page.waitForResponse(r=>r.url().endsWith('/api/social') && r.request().postDataJSON().op==='sendUser');
    await click('确认发送私信');
    const status=(await response).status();
    assert.ok([401,403].includes(status),String(status));
    await modal.getByRole('alert').filter({hasText:/已保留草稿/}).waitFor();
    assert.ok(await modal.getByRole('button',{name:'确认发送私信'}).isDisabled());
    await click('复制消息');
    await modal.getByText('已复制消息',{exact:true}).waitFor();
    assert.deepEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())).blocks,blocks);
    const again = await page.context().browser().newPage();
    try {
      assert.ok((await again.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'member',name,value:app.password}})).ok());
      await again.goto(app.url);
      await again.locator('nav .links').getByText('联系人',{exact:true}).click();
      await again.getByRole('button',{name:'好友',exact:true,pressed:true}).waitFor({timeout:5000});
      await again.locator('.client-head .account-option').first().waitFor({state:'attached',timeout:5000});
      assert.equal(await again.getByRole('button',{name:/按 ID 发送|批量推送|推送给全部|好友推送|单独推送|推送频率/}).count(),0);
      assert.equal(await again.getByLabel('用户 ID',{exact:true}).count(),0);
    } finally {
      await again.close();
    }
    assert.equal(app.fixture.sends.length,0);
    assert.deepEqual(errors,[]);
    console.log('PASS role revocation',status);
  });
} finally {
  await app.close();
}
