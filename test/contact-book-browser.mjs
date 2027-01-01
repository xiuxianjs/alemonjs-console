import { checkpoint } from './surface-review.mjs';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';
import assert from 'node:assert/strict';
const app = await instance(true);
try {
  const { sync } = await import('../lib/features/contacts/index.js');
  const account = {platform:'onebot',botId:'42'};
  const rows = ['柠檬冲水','小溪','明月','木木','阿七','青禾'].map((name,i)=>({id:String(120+i),name,note:i?'工作室':'测试账号'}));
  await sync(account,'friends',async()=>rows);
  await sync(account,'groups',async()=>[{id:'120',name:'文游社',note:'336'},{id:'121',name:'柠檬作者群',note:'132'}]);
  app.fixture.bots[0].features.push('members');
  await sync({...account,groupId:'120'},'members',async()=>rows.map(row=>({...row,role:'member'})));
  await withChrome(async page=>{
    page.setDefaultTimeout(4800);
    await page.goto(app.url);
    const login = await page.request.post(new URL('/api/console/auth-login',page.url()).href,{data:{method:'password',value:app.password}});
    await page.goto(app.url);
    await page.locator('nav .links').waitFor({ timeout: 15000 });
    assert.ok(login.ok(), '框架登录失败');
    await page.locator('nav .links').getByRole('button',{name:'联系人',exact:true}).click();
    const click=(name,root=page)=>root.getByRole('button',{name,exact:true}).click();
    const modal=page.locator('dialog.book-window');
    const side=page.locator('.contact-tree');
    const snap=async name=>{
      if (process.env.CONTACT_DIR) await page.screenshot({path:process.env.CONTACT_DIR+'/'+name+'.png'});
    };
    const save=async name=>{
      await modal.getByLabel('分组名称',{exact:true}).fill(name);
      await click('保存分组',modal);
      await modal.getByRole('button',{name:'重命名 '+name,exact:true}).waitFor();
    };
    const confirm=async()=>click('确认移动',page.getByRole('alertdialog'));
    const open=async title=>{
      await click(title);
      await modal.locator('.book-record label').first().waitFor();
    };
    for (const [tab,name] of [['好友','柠檬冲水'],['群聊','文游社']]) {
      await click(tab);
      await side.getByText(name,{exact:true}).first().click();
      assert.equal(await side.getByRole('checkbox').count(),0);
      await page.locator('.contact-detail').getByText(name,{exact:true}).first().waitFor();
      await checkpoint(page, 10, '分组与联系人详情');
      assert.doesNotMatch(await page.locator('.contact-layout').innerText(),
        /名单更新|暂无本地快照|消息送达信息|主动消息|首次记录|最近更新|资料更新|平台通讯录/);
      for (const inbox of ['新朋友','新群聊']) {
        await click(inbox);
        await page.getByRole('button',{name:tab+'管理器',exact:true}).waitFor();
        await page.getByRole('button',{name:tab,exact:true,pressed:true}).waitFor();
        await page.locator('.contact-finder .contact-menu-trigger').waitFor();
        assert.equal(await page.locator('.contact-layout > .contact-controls').count(), 0);
      }
      await page.locator('.group-inbox').waitFor();
      assert.equal(await page.getByRole('button', {name: /^(群邀请|入群申请)$/}).count(), 0);
      assert.equal(await page.locator('.contact-finder button').filter({hasText: /推送/}).count(), 0);
      assert.equal(await page.locator('.directory-count').count(), 0);
      await side.getByText(name,{exact:true}).first().click();
      if (tab === '好友') {
        const { observeRelationship } = await import('../lib/features/contacts/relationship.js');
        const emit = (event, tag) => observeRelationship(account, {
          Platform: account.platform, BotId: account.botId, UserId:'120', name:event, tag
        });
        const refresh = async () => {
          const response = page.waitForResponse(res => res.url().includes('/api/contacts?') && res.ok());
          await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
          await response;
        };
        emit('private.friend.remove');
        await refresh();
        await page.locator('.contact-facts').getByText(/已解除好友关系/).first().waitFor();
        assert.equal(await page.getByRole('button',{name:'发消息',exact:true}).count(),0);
        emit('private.friend.add','friend_add');
        await refresh();
        await page.locator('.contact-facts').getByText(/已解除好友关系/).first().waitFor({state:'hidden'});
      }
      await click('发消息');
      await page.waitForURL('**/#/chat');
      await page.locator('.qq-live-sidebar').getByText(name,{exact:true}).waitFor();
      await page.locator('.chat-editor').waitFor();
      await page.locator('nav .links').getByRole('button',{name:'联系人',exact:true}).click();
    }
    await click('好友');
    await open('好友管理器');
    await click('添加分组',modal);
    await save('工作伙伴');
    await click('重命名 工作伙伴',modal);
    await save('项目组');
    const search=modal.getByRole('searchbox');
    await search.fill('12');
    await modal.getByLabel('选择对象 120',{exact:true}).check();
    await modal.getByLabel('选择对象 121',{exact:true}).check();
    await search.fill('120');
    await modal.getByText('已选 2 个，列表外 1 个').waitFor();
    await click('核对已选',modal);
    assert.equal(await modal.getByLabel('选择对象 121',{exact:true}).isChecked(),true);
    await click('返回筛选结果',modal);
    assert.equal(await search.inputValue(),'120');
    await modal.getByLabel('目标分组',{exact:true}).selectOption({label:'项目组'});
    await click('批量移动',modal);
    await page.getByRole('alertdialog').getByText(/含列表外 1 个目标/).waitFor();
    await confirm();
    await modal.getByText(/已将 2 项/).waitFor();
    await click('关闭管理器',modal);
    await page.reload();
    await side.getByText('项目组',{exact:true}).waitFor();
    await side.getByText('项目组',{exact:true}).click();
    assert.equal(await side.getByText('小溪',{exact:true}).count(),0);
    await side.getByText('项目组',{exact:true}).click();
    await side.getByText('小溪',{exact:true}).click();
    await page.locator('.contact-detail').getByText('小溪',{exact:true}).waitFor();
    const detail=page.locator('.contact-detail');
    assert.equal(await detail.getByLabel('修改分组 121',{exact:true}).inputValue(),await detail.getByLabel('修改分组 121',{exact:true}).locator('option:checked').getAttribute('value'));
    assert.equal(await detail.getByLabel('修改分组 121',{exact:true}).locator('option:checked').innerText(),'项目组');
    await snap('profile');
    const changeOne=detail.getByLabel('修改分组 121',{exact:true});
    await changeOne.selectOption({label:'未分组'});
    await click('取消',page.getByRole('alertdialog'));
    assert.equal(await changeOne.locator('option:checked').innerText(),'项目组');
    await open('好友管理器');
    const membership=id=>modal.getByLabel('修改分组 '+id,{exact:true});
    assert.ok(await membership(120).inputValue());
    assert.equal(await membership(120).inputValue(),await membership(121).inputValue());
    assert.equal(await membership(122).inputValue(),'');
    await snap('manager');
    await membership(121).selectOption({label:'未分组'});
    await confirm();
    await modal.getByText(/已将 1 项/).waitFor();
    assert.equal(await membership(121).inputValue(),'');
    await page.setViewportSize({width:360,height:820});
    await snap('mobile');
    assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.querySelector('.book-rows').scrollWidth<=el.querySelector('.book-rows').clientWidth+1));
    await click('关闭管理器',modal);
    await page.setViewportSize({width:1366,height:840});
    await click('群聊',page.locator('main'));
    await side.getByText('文游社',{exact:true}).click();
    await page.locator('.contact-detail').getByText('文游社',{exact:true}).waitFor();
    await detail.getByText('已同步成员',{exact:true}).waitFor();
    assert.equal(await detail.locator('[title*=" · "]').count() >= 6,true);
    await page.setViewportSize({width:360,height:820});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await page.locator('.contact-detail').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.setViewportSize({width:1366,height:840});
    await snap('group');
    await open('群聊管理器');
    assert.equal(await membership(120).inputValue(),'');
    assert.equal(await modal.getByText('项目组',{exact:true}).count(),0);
    await click('添加分组',modal);
    await save('置顶群聊');
    await membership(120).selectOption({label:'置顶群聊'});
    await confirm();
    await modal.getByText(/已将 1 项/).waitFor();
    await click('删除 置顶群聊',modal);
    await click('确认删除',page.getByRole('alertdialog'));
    await modal.getByText('已删除分组').waitFor();
    assert.equal(await membership(120).inputValue(),'');
    console.log('CONTACTS OK');
  });
} finally {await app.close();}
