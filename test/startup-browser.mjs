import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
try {
  await withChrome(async page => {
    page.setDefaultTimeout(8000);
    const login = await page.request.post(new URL('/api/console/auth-login', app.url).href,
      {data: {method: 'password', value: app.password}});
    assert.ok(login.ok());
    await page.route('**/assets/index.js', route => route.abort(), {times: 1});
    await page.goto(app.url + '#/app-commands');
    const recovery = page.getByRole('link', {name: '重新加载'});
    await recovery.waitFor();
    assert.equal(await page.locator('#root > *').count(), 0);
    await page.route('**/assets/AppCommands.js', route => route.abort(), {times: 1});
    await recovery.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', {name: '返回概览'}).waitFor();
    assert.equal(new URL(page.url()).hash, '#/app-commands');
    assert.equal(await recovery.count(), 0);
    await page.getByRole('button', {name: '重新载入控制台'}).click();
    await page.getByPlaceholder('搜索指令、描述或应用').waitFor();
    assert.equal(new URL(page.url()).hash, '#/app-commands');
    console.log('PASS startup and route failures, keyboard recovery, deep link');
  });
} finally {
  await app.close();
}
