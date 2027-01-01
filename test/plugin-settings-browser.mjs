import { checkpoint } from './surface-review.mjs';
import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, { data: { method: 'password', value: app.password } })).ok());
    await page.goto(app.url);
    await page.locator('nav .links').getByText('插件配置', { exact: true }).click();
    const button = name => page.getByRole('button', { name, exact: true });
    const interval = page.getByLabel('同步间隔（秒）');
    await page.locator('.client-slot').getByRole('button',{name:/会话与统计/}).click();
    await checkpoint(page, 24, '会话与统计配置');
    const recent = page.getByRole('switch', { name: '最近会话' });
    await recent.click();
    assert.equal(await recent.getAttribute('aria-checked'), 'false');
    await button('恢复默认值').click();
    assert.equal(await recent.getAttribute('aria-checked'), 'true');
    assert.ok(await button("撤销修改").isDisabled());
    await recent.click();
    await button('撤销修改').click();
    assert.equal(await recent.getAttribute('aria-checked'), 'true');
    const sections = page.locator('.client-slot');
    await sections.getByRole('button',{name:/通讯录同步/}).click();
    await interval.fill('59');
    await page.locator('.client-head summary').click();
    await button('消息记录设置').click();
    await recent.waitFor();
    assert.equal(await interval.inputValue(), '59');
    await sections.getByRole('button',{name:/基础配置/}).click();
    await button('保存配置 · 1').click();
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-invalid')==='true');
    await page.setViewportSize({width:320,height:650});
    for (const value of ['59','86401','60.5','']) {
      await interval.fill(value);
      await button('保存配置 · 1').click();
      await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-invalid')==='true');
      assert.ok(await interval.evaluate(el => document.activeElement === el && el.getBoundingClientRect().top >= 0));
      assert.equal(await interval.getAttribute('aria-invalid'),'true');
      assert.equal(await page.getByRole('alertdialog').count(),0);
    }
    await interval.fill('180');
    assert.equal(await interval.getAttribute('aria-invalid'),'false');
    await button('添加账号').click();
    await page.getByLabel('平台1').fill('icqq');
    await page.getByLabel('机器人 ID1').fill('001');
    await button('保存配置 · 2').click();
    await button('确认保存').click();
    await page.getByText(/已保存，请重载插件/).waitFor();
    await page.reload();
    assert.equal(await interval.inputValue(), '180');
    assert.equal(await page.getByLabel('机器人 ID1').inputValue(), '001');
    const other = await page.context().browser().newPage({storageState:await page.context().storageState()});
    await other.goto(app.url);
    await other.locator('nav .links').getByText('插件配置', {exact:true}).click();
    const otherInterval = other.getByLabel('同步间隔（秒）');
    await other.locator('.client-slot').getByRole('button',{name:/通讯录同步/}).click();
    await otherInterval.fill('300');
    await interval.fill('240');
    await page.getByLabel('配置分区').selectOption('1');
    await page.getByLabel('数据库实例名').fill('isolated-preview');
    await other.getByRole('button',{name:'保存配置 · 1'}).click();
    await other.getByRole('button',{name:'确认保存'}).click();
    await other.getByText('配置已保存。',{exact:true}).waitFor();
    await button('保存配置 · 2').click();
    await button('确认保存').click();
    await button('读取最新配置并保留修改').click();
    await checkpoint(page, 26, '配置冲突确认');
    await button('取消').click();
    assert.equal(await interval.inputValue(),'240');
    await button('读取最新配置并保留修改').click();
    await button('保留我的修改').click();
    assert.equal(await interval.inputValue(),'240');
    assert.equal(await page.getByLabel('数据库实例名').inputValue(),'isolated-preview');
    await button('撤销修改').click();
    assert.equal(await interval.inputValue(),'300');
    assert.equal(await page.getByLabel('数据库实例名').inputValue(),'');
    await other.close();
    for (const width of [390, 1280]) {
      await page.setViewportSize({width, height: 800});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.equal(await sections.getByRole('button',{name:/插件授权/}).count(),0);
    await sections.getByRole('button',{name:/存储管理/}).click();
    await button('保留期限').click();
    await page.getByLabel('聊天记录保留天数').waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS settings');
  });
} finally {
  await app.close();
}
