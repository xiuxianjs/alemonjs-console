import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
const failures = [];
try {
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => failures.push(e.message));
    const btn = name => page.getByRole('button',{name,exact:true});
    const visit = async (route, selector) => {
      await page.goto('about:blank');
      await page.goto(app.url+'#/'+route);
      await page.locator(selector).first().waitFor();
    };
    const login = await page.request.post(new URL('/api/console/auth-login',app.url).href,
      {data:{method:'password',value:app.password}});
    assert.ok(login.ok());
    for (const [width,height] of [[1366,740],[960,700],[375,700],[320,640]]) {
      await page.setViewportSize({width,height});
      const measure = async label => {
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const issue = await page.evaluate(()=>{
          const root = document.documentElement;
          const main = document.querySelector('main');
          const modal = [...document.querySelectorAll('dialog:modal')].at(-1);
          const bounds = (modal || main).getBoundingClientRect();
          const result = {
            page:root.scrollHeight-innerHeight,
            width:root.scrollWidth-innerWidth,
            panel:main.scrollHeight-main.clientHeight,
            dialog:modal ? modal.scrollHeight-modal.clientHeight : 0,
            edge:Math.ceil(Math.max(bounds.right-innerWidth, -bounds.left, -bounds.top, bounds.bottom-innerHeight))
          };
          return Object.fromEntries(Object.entries(result).filter(([,v])=>v>2));
        });
        if(Object.keys(issue).length) failures.push([width,label,issue]);
      };
      await visit('overview','.robot-monitor');
      await measure('概览');
      await btn('账号与应用明细').click();
      await page.getByText('本分钟处理异常',{exact:true}).waitFor();
      await measure('账号明细');
      await page.keyboard.press('Escape');
      if(await btn('运营数据').isVisible()){
        await btn('运营数据').click();
        await measure('运营数据');
      }
      await visit('settings','.client-settings fieldset');
      const sections=page.getByLabel('配置分区');
      const mobile=await sections.isVisible();
      const navigation=page.locator('.client-slot');
      const obsolete=mobile
        ? sections.locator('option').filter({hasText:'插件授权'})
        : navigation.getByRole('button',{name:/插件授权/});
      assert.equal(await obsolete.count(),0);
      for(const name of ['会话与统计','基础配置','通讯录同步','存储管理']){
        if(mobile) await sections.selectOption({label:name});
        else await navigation.getByRole('button',{name:new RegExp(name)}).click();
        assert.equal(await page.locator('.client-settings fieldset > .card:visible').count(),1);
        await measure(name);
      }
      await page.locator('.storage-line').first().waitFor();
      await measure('存储用量列表');
      const usage=page.locator('.storage-rows');
      const bounds=await usage.evaluate(el=>[el.clientHeight,el.clientWidth,el.scrollWidth,el.firstElementChild.clientHeight]);
      assert.ok(bounds[0]>=bounds[3] && bounds[1]+2>=bounds[2], '存储列表至少应容纳一个完整条目 '+JSON.stringify(bounds));
      const toolbar=await btn('保留期限').boundingBox();
      await page.locator('.storage-line').last().scrollIntoViewIfNeeded();
      assert.deepEqual(await btn('保留期限').boundingBox(),toolbar);
      await btn('保留期限').click();
      await page.getByLabel('聊天记录保留天数').waitFor();
      await measure('保留期限');
      await visit('workflows','.wfStart');
      await measure('流程触发器');
      await page.locator('.wfStart').getByText('定时触发',{exact:true}).click();
      await measure('定时触发');
      await page.getByRole('button',{name:/执行时间 ·/}).click();
      await measure('执行日期');
      await page.keyboard.press('Escape');
      await page.locator('.workflow-views button').last().click();
      await measure('执行步骤');
      await btn('模拟运行').click();
      await measure('模拟运行');
      await btn('运行记录').click();
      await page.locator('.wfBody[data-history=true]').waitFor();
      await measure('运行记录');
      await visit('commands','.command-actions button:visible');
      await btn('＋ 新增指令').click();
      await page.getByPlaceholder('/早安',{exact:true}).fill('/测试草稿');
      await measure('指令编辑');
      const editor = page.locator('.workspace-editor');
      const beforePaste = await editor.boundingBox();
      await btn('粘贴配置').click();
      await page.getByLabel('粘贴单条配置').waitFor();
      await measure('粘贴配置');
      assert.deepEqual(await editor.boundingBox(),beforePaste);
      await page.keyboard.press('Escape');
      assert.deepEqual(await editor.boundingBox(),beforePaste);
      assert.equal(await page.getByPlaceholder('/早安',{exact:true}).inputValue(),'/测试草稿');
      if(await btn('回复气泡').isVisible()) await btn('回复气泡').click();
      await measure('指令气泡');
      await btn('新增气泡').click();
      await page.locator('.bubble-designer').waitFor();
      await measure('设计器');
      await page.keyboard.press('Escape');
      await visit('events','.event-actions button:visible');
      await measure('事件列表');
      await page.locator('.event-actions').first().getByText('编辑',{exact:true}).click();
      await measure('事件编辑');
      console.log('checked',width);
    }
  });
  assert.deepEqual(failures,[]);
} finally {
  await app.close();
}
