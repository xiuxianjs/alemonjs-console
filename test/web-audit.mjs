import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';
import assert from 'node:assert/strict';

const moderation = !process.argv.includes('--skip-moderation');
const app = await instance(true);
try {
  const { sync } = await import('../lib/features/contacts/index.js');
  await sync({platform:'onebot',botId:'42'}, 'groups', async () => [{id:'19',name:'测试群',note:'1'}]);
  app.fixture.bots[0].features.push('members');
  const { observe } = await import('../lib/features/contacts/worker.js');
  if (moderation) {
  const { groupPlatform } = await import('../lib/features/groups/platform.js');
  groupPlatform.info = async (_, id) => ({id,role:'admin',protected:false,joinedAt:Date.now()});
  }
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
    assert.deepEqual([...names].sort(), '运营概览 消息推送 自定义指令 应用指令 素材库 聊天室 自动化工作流 事件响应 联系人 数据分析 插件配置'.split(' ').sort());
    const directory = new Map([['好友管理','好友'],['群聊管理','群聊'],['申请管理','新朋友']]);
    const routes = [...names.filter(n=>n!=='联系人'),...directory.keys(),...(moderation ? ['群管中心'] : [])];
    for (const name of routes) {
      await page.setViewportSize({width:1366,height:840});
      const entry = name === '群管中心' ? '群聊管理' : name;
      await page.locator('nav .links').getByRole('button',{name:directory.has(entry)?'联系人':entry,exact:true}).click();
      if (directory.has(entry)) {
        const category = page.getByRole('group',{name:'联系人分类'}).getByRole('button',{name:directory.get(entry),exact:true});
        await category.click();
        await page.getByRole('group',{name:'联系人分类'}).getByRole('button',{pressed:true,name:directory.get(entry),exact:true}).waitFor();
      }
      if (name === '群管中心') {
        await page.getByRole('button',{name:'群管理',exact:true}).click();
        await page.getByRole('group',{name:'群管理功能'}).waitFor();
      }
      await page.getByRole('main',{name:directory.has(name)?'联系人':name,exact:true}).waitFor();
      await page.waitForLoadState('networkidle');
      const sectionButtons = page.getByRole('group',{name:'群管理功能'}).getByRole('button');
      if (name === '群管中心') await sectionButtons.nth(5).waitFor();
      const sections = name === '群管中心' ? await sectionButtons.allTextContents() : [''];
      if (name === '群管中心') assert.equal(sections.length,6);
      for (const section of sections) {
        if (section) {
          await sectionButtons.filter({hasText:section}).click();
          await page.waitForLoadState('networkidle');
          await page.locator('main .group-workspace details:not([open]) > summary:visible').evaluateAll(nodes => nodes.forEach(node => node.click()));
        }
      for (const width of [1366, 320]) {
        await page.setViewportSize({width,height:800});
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
        // The avatar is the pointer target. The native alternative appears on keyboard focus.
        if (name === '聊天室') {
          const switcher = page.locator('.room-account-switch > summary');
          await switcher.waitFor();
          const avatar = await switcher.boundingBox();
          assert.ok(avatar.width >= 24 && avatar.height >= 24);
          const selector = page.locator('.live-chat-card select[aria-label="选择机器人"]');
          await selector.focus();
          const box = await selector.boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 800);
        }
        const result = await page.evaluate(() => {
          const unnamed = [...document.querySelectorAll('main button,main input,main select,main textarea')].filter(el =>
            el.getClientRects().length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') &&
            !el.title && !el.labels?.length && !(el.tagName === 'BUTTON' && el.textContent.trim())
          ).map(el => el.placeholder || el.type);
          const clipped = [...document.querySelectorAll('main button,main label,main summary')].filter(el =>
            el.clientWidth && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX === 'hidden'
          ).map(el => el.textContent.trim().slice(0,22));
          const undersized = [...document.querySelectorAll('main button:enabled,main input:enabled,main select:enabled,main summary')].filter(el => {
            if (!el.getClientRects().length || el.type === 'file') return false;
            return [el,...(el.labels || [])].every(node => {
              const rect = node.getBoundingClientRect();
              return rect.width < 24 || rect.height < 24;
            });
          }).map(el => el.getAttribute('aria-label') || el.type || el.tagName);
          return {undersized,overflow:document.documentElement.scrollWidth - innerWidth, unnamed, clipped};
        });
        if (result.undersized.length || result.overflow > 1 || result.unnamed.length || result.clipped.length) errors.push({name,section,width,...result});
        }
      }
    }
    await page.setViewportSize({width:320,height:568});
    const mobileNav = page.getByRole('button',{name:'导航',exact:true});
    const drawer = page.getByRole('dialog',{name:'导航',exact:true});
    await mobileNav.focus();
    await page.keyboard.press('Enter');
    await drawer.waitFor();
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-current')==='page');
    const accessibility = await drawer.ariaSnapshot();
    assert.match(accessibility, /dialog "导航"/);
    assert.match(accessibility, /button "关闭"/);
    const client = await page.context().newCDPSession(page);
    const accessibleRoles = async () => (await client.send('Accessibility.getFullAXTree')).nodes
      .filter(node => !node.ignored).map(node => node.role.value);
    const modalRoles = await accessibleRoles();
    assert.ok(modalRoles.includes('dialog'));
    assert.ok(!modalRoles.includes('main'));
    const closeDrawer = drawer.getByRole('button', { name: '关闭', exact: true });
    const lastPage = drawer.getByRole('button').last();
    await closeDrawer.focus();
    await page.keyboard.press('Shift+Tab');
    assert.ok(await lastPage.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Tab');
    assert.ok(await closeDrawer.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Escape');
    await drawer.waitFor({state:'hidden'});
    assert.ok(await mobileNav.evaluate(node=>node===document.activeElement));
    assert.ok((await accessibleRoles()).includes('main'));
    await client.detach();
    for (const title of names) {
      await mobileNav.click();
      const link = drawer.getByRole('button',{name:title,exact:true});
      await link.scrollIntoViewIfNeeded();
      await link.click();
      await drawer.waitFor({state:'hidden'});
      const destination = page.getByRole('main',{name:title,exact:true});
      await destination.waitFor();
      assert.equal(await destination.locator(':scope > header, :scope > h1').count(), 0);
      assert.equal(await destination.getByRole('button',{name:/切换[浅深]色主题/}).count(),0);
      assert.ok(await destination.evaluate(el => el === document.activeElement), title + ' 导航后焦点');
      await page.locator('main').getByText(/正在加载页面/).waitFor({state:'hidden'});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),title);
    }
    await mobileNav.click();
    await drawer.waitFor();
    await page.setViewportSize({width:1366,height:700});
    await drawer.waitFor({state:'hidden'});
    assert.ok(await page.locator('nav [aria-current="page"]').evaluate(el => document.activeElement === el));
    const theme = page.getByRole('button',{name:/切换[浅深]色主题/});
    const themeValue = () => page.evaluate(() => document.documentElement.dataset.theme);
    for (const width of [1366,320]) {
      await page.setViewportSize({width,height:700});
      const mobile = width === 320;
      if (mobile) await mobileNav.click();
      const rail = mobile ? drawer : page.locator('nav');
      const more = rail.locator('.client-more > summary');
      const compact = await more.isVisible();
      if (compact) await more.click();
      const toggle = rail.getByRole('button',{name:/切换[浅深]色主题/});
      await toggle.waitFor();
      assert.equal(await theme.count(),1);
      const box = await toggle.boundingBox();
      const bounds = await (compact ? rail.locator('.client-more > div') : rail).boundingBox();
      assert.ok(box.x >= bounds.x && box.x + box.width <= bounds.x + bounds.width + 1 &&
        box.y >= bounds.y && box.y + box.height <= 700, JSON.stringify({box,bounds}));
      const before = await themeValue();
      await toggle.focus();
      const hint = rail.getByRole('tooltip');
      await hint.waitFor();
      const hintBox = await hint.boundingBox();
      assert.ok(hintBox.x >= 0 && hintBox.y >= 0 && hintBox.x + hintBox.width <= width && hintBox.y + hintBox.height <= 700);
      await page.keyboard.press('Enter');
      assert.notEqual(await themeValue(),before);
      if (mobile) await page.keyboard.press('Escape');
      await page.reload();
      await page.locator('main').waitFor();
      assert.notEqual(await themeValue(),before);
      assert.equal(await page.locator('main > header,main > h1').count(),0);
      await page.keyboard.press('Control+k');
      assert.equal(await page.getByRole('dialog',{name:'搜索页面'}).count(),0);
    }
    await page.setViewportSize({width:1366,height:800});
    await page.locator('nav .links').getByText('联系人',{exact:true}).click();
    for (const category of directory.values()) {
      const group = page.getByRole('group',{name:'联系人分类'});
      await group.getByRole('button',{name:category,exact:true}).click();
      await group.getByRole('button',{name:category,exact:true,pressed:true}).waitFor();
    }
    if (moderation) {
    await page.getByRole('group',{name:'联系人分类'}).getByRole('button',{name:'群聊',exact:true}).click();
    await page.getByRole('button',{name:'群管理',exact:true}).click();
    await page.getByRole('button',{name:'返回群列表'}).click();
    await page.getByRole('group',{name:'联系人分类'}).getByRole('button',{name:'群聊',exact:true,pressed:true}).waitFor();
    }
    await page.setViewportSize({width:1366,height:800});
    await page.locator('nav .links').getByText('插件配置',{exact:true}).click();
    const failAccounts = async route => {
      await route.fulfill({status:503,json:{message:'模拟账号断线'}});
    };
    await page.route('**/api/social',failAccounts);
    await page.route('**/api/contacts?*',failAccounts);
    // Test a disconnected startup without accounts cached by earlier routes.
    await page.reload();
    await page.locator('nav .links').getByText('联系人',{exact:true}).click();
    const problem = page.getByText(/无法读取在线账号和本地名单/);
    await problem.waitFor();
    assert.equal(await page.getByText(/未发现机器人/).count(),0);
    await page.setViewportSize({width:320,height:740});
    await page.getByRole('group',{name:'联系人分类'}).getByRole('button',{name:'群聊',exact:true}).click();
    await problem.waitFor();
    await page.unroute('**/api/social',failAccounts);
    await page.unroute('**/api/contacts?*',failAccounts);
    await page.getByRole('button',{name:'刷新账号',exact:true}).click();
    await page.getByLabel('选择机器人',{exact:true}).locator('option').first().waitFor({state:'attached'});
    await problem.waitFor({state:'hidden'});
    await page.getByRole('group',{name:'联系人分类'}).getByRole('button',{name:'群聊',pressed:true,exact:true}).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS', routes.length, 'pages at 320 and 1366');
  });
} finally {
  await app.close();
}
