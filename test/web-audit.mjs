import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';
import assert from 'node:assert/strict';

const app = await instance(true);
try {
  const { sync } = await import('../lib/features/contacts/index.js');
  await sync({platform:'onebot',botId:'42'}, 'groups', async () => [{id:'19',name:'测试群',note:'1'}]);
  app.fixture.bots[0].features.push('members');
  const { observe } = await import('../lib/features/contacts/worker.js');
  const { groupPlatform } = await import('../lib/features/groups/platform.js');
  groupPlatform.info = async (_, id) => ({id,role:'admin',protected:false,joinedAt:Date.now()});
  observe({platform:'onebot',botId:'42'},'connection.ready');
  await withChrome(async page => {
    page.setDefaultTimeout(6500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, {data:{method:'password',value:app.password}})).ok());
    await page.goto(app.url);
    const links = page.locator('nav .links button[aria-label]');
    await page.locator('nav .links').getByText('插件配置', {exact:true}).waitFor();
    const names = await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')));
    assert.deepEqual([...names].sort(), '运营概览 推送记录 自定义指令 应用指令 素材库 最近会话 自动化工作流 事件响应 好友管理 群聊管理 申请管理 数据分析 插件配置'.split(' ').sort());
    for (const name of [...names,'群管中心']) {
      await page.setViewportSize({width:1366,height:840});
      const entry = name === '群管中心' ? '群聊管理' : name;
      await page.locator('nav .links').getByRole('button',{name:entry,exact:true}).click();
      if (name === '群管中心') {
        await page.getByRole('button',{name:'群管理',exact:true}).click();
        await page.getByRole('group',{name:'群管理功能'}).waitFor();
      }
      await page.getByRole('heading',{level:1,name,exact:true}).waitFor();
      await page.waitForLoadState('networkidle');
      const sectionButtons = page.getByRole('group',{name:'群管理功能'}).getByRole('button');
      if (name === '群管中心') await sectionButtons.nth(5).waitFor();
      const sections = name === '群管中心' ? await sectionButtons.allTextContents() : [''];
      if (name === '群管中心') assert.equal(sections.length,6);
      for (const section of sections) {
        if (section) {
          await sectionButtons.filter({hasText:section}).click();
          await page.waitForLoadState('networkidle');
          await page.locator('main details:not([open]) > summary:visible').evaluateAll(nodes => nodes.forEach(node => node.click()));
        }
      for (const width of [1366, 320]) {
        await page.setViewportSize({width,height:800});
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
        const result = await page.evaluate(() => {
          const unnamed = [...document.querySelectorAll('main button,main input,main select,main textarea')].filter(el =>
            el.getClientRects().length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') &&
            !el.title && !el.labels?.length && !(el.tagName === 'BUTTON' && el.textContent.trim())
          ).map(el => el.placeholder || el.type);
          const clipped = [...document.querySelectorAll('main button,main label,main summary')].filter(el =>
            el.clientWidth && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX === 'hidden'
          ).map(el => el.textContent.trim().slice(0,22));
          return {overflow:document.documentElement.scrollWidth - innerWidth, unnamed, clipped};
        });
        if (result.overflow > 1 || result.unnamed.length || result.clipped.length) errors.push({name,section,width,...result});
        }
      }
    }
    for (const width of [320,1366]) {
      await page.setViewportSize({width,height:700});
      await page.keyboard.press('Control+k');
      const dialog = page.getByRole('dialog',{name:'搜索页面'});
      const field = dialog.getByRole('combobox');
      await field.waitFor();
      assert.ok(await field.evaluate(el => el === document.activeElement));
      await field.fill('无此页面123');
      await dialog.getByRole('status').filter({hasText:'没有匹配的页面'}).waitFor({state:'attached'});
      assert.equal(await field.getAttribute('aria-activedescendant'),null);
      await field.fill('');
      await page.keyboard.press('End');
      await page.waitForFunction(() => {
        const option = document.querySelector('dialog [aria-selected=true]');
        const list = document.querySelector('dialog [role=listbox]');
        return option?.textContent.includes('插件配置') && option.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1;
      });
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await page.keyboard.press('Control+k');
      await field.fill('好友管理');
      await page.keyboard.press('Enter');
      await page.getByRole('heading',{level:1,name:'好友管理',exact:true}).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log('PASS', names.length + 1, 'pages at 320 and 1366');
  });
} finally {
  await app.close();
}
