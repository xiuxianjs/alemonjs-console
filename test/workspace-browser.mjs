import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
const routes = {
  overview: '.overview-body', chat: '.qq-live-sidebar', friends: '.contact-book',
  'push-history': '.task-rail', assets: '.client-assets', commands: '.command-actions',
  'app-commands': '.directory-pane', events: '.event-actions', workflows: '.wfBody',
  statistics: '.stats-views', settings: '.client-settings'
};
try {
  await withChrome(async page => {
    page.setDefaultTimeout(6000);
    const login = await page.request.post(new URL('/api/console/auth-login', app.url).href,
      { data: { method: 'password', value: app.password } });
    assert.ok(login.ok());
    const errors = [];
    const reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', req => {
      if (req.url().endsWith('/api/push') && req.method() === 'POST') reads.push(req.postDataJSON().method);
    });
    await page.addInitScript(() => localStorage.setItem('alemon.console.sidebar', 'expanded'));
    const visit = async route => {
      await page.goto(app.url + '#/' + route);
      await page.locator(routes[route]).first().waitFor({state:'attached'});
      await page.waitForFunction(route => location.hash === '#/' + route && !document.querySelector('.skeleton-page'), route);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    for (const width of [1366, 1000, 375, 320]) {
      await page.setViewportSize({width, height: width > 600 ? 740 : 640});
      for (const route of Object.keys(routes)) {
        await visit(route);
        const issues = await page.evaluate(() => {
          const issues = [];
          for (const el of document.querySelectorAll('body,main,.client-slot,.client-pane,.contact-book,.task-rail,.qq-live-sidebar')) {
            if (!el.clientWidth) continue;
            if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflowX !== 'auto')
              issues.push([el.className,el.scrollWidth-el.clientWidth]);
          }
          if (document.querySelector('.directory-pane > h2,.task-rail > h2,.stats-views > h3,.contact-layout > .contact-controls')) issues.push('duplicate header');
          return issues;
        });
        if (process.env.CONSOLE_CHECK_DIR && width === 1000)
          await page.screenshot({path: process.env.CONSOLE_CHECK_DIR + '/' + route + '.png'});
        assert.deepEqual(issues, [], width + ' ' + route + ' ' + JSON.stringify(issues));
      }
      console.log('PASS', width, Object.keys(routes).length, 'routes');
    }
    await page.setViewportSize({width:1200,height:780});
    await visit('commands');
    const search = page.locator('.directory-pane input').first();
    await search.fill('恢复筛选');
    await visit('events');
    await visit('commands');
    assert.equal(await search.inputValue(), '恢复筛选');
    await search.fill('');
    await page.getByRole('button',{name:'＋ 新增指令'}).click();
    const editor = page.locator('main .workspace-editor');
    await editor.waitFor();
    assert.equal(await editor.evaluate(el => el.matches(':modal')), false);
    await editor.getByPlaceholder('/早安').fill('/仅测试');
    await page.keyboard.press('Escape');
    const warning = page.getByRole('alertdialog');
    await warning.waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await editor.getByPlaceholder('/早安').inputValue(), '/仅测试');
    await editor.getByRole('button',{name:'关闭',exact:true}).click();
    await warning.getByRole('button',{name:'放弃修改'}).click();
    await editor.waitFor({state:'detached'});
    await visit('push-history');
    await page.locator('.task-scroll .task-muted,.task-entry').first().waitFor();
    const before = reads.filter(x=>x==='listPushes').length;
    await page.locator('.task-tabs').getByText('草稿').click();
    await page.locator('.push-empty').getByText('暂无草稿').waitFor();
    assert.equal(reads.filter(x=>x==='listPushes').length,before);
    assert.equal(await page.locator('.task-receipt').count(),0);
    assert.deepEqual(errors, []);
    console.log('PASS search restoration, inline editing, draft protection and isolated drafts');
  });
} finally { await app.close(); }
