import { auditDialog } from './dialog-audit.mjs';
import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  app.fixture.batch = { rows: Array.from({length: 31}, (_, i) => ({ id: String(100 + i), name: i === 30 ? '联系人30' + 'W'.repeat(96) : '联系人' + i, note: '' })), partial: false };
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    assert.ok((await page.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'password',value:app.password}})).ok());
    await page.goto(app.url);
    await page.locator('nav .links').waitFor({ timeout: 15000 });
    const button = name => page.getByRole('button',{name,exact:true});
    await page.locator('nav .links').getByText('联系人',{exact:true}).click();
    await button('群聊').click();
    await page.locator('.contact-menu-trigger').click();
    await button('刷新列表').click();
    await button('群聊管理器').click();
    await button('名单导入导出').click();
    const modal = page.getByRole('dialog',{name:'群聊名单导入导出'});
    await modal.waitFor();
    assert.equal(await modal.evaluate(el => !!el.closest('[hidden]')), false);
    const download = page.waitForEvent('download');
    await button('导出群聊名单').click();
    const path = await (await download).path();
    const input = modal.getByLabel('选择名单文件');
    const commit = button('导入群聊名单');
    await input.setInputFiles(path);
    await commit.waitFor();
    for (const [name,body,reason] of [['空文件.csv','','文件为空'],['损坏.json','{','文件格式无效']]) {
      await input.setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(body)});
      await modal.getByText('当前文件 · '+name).waitFor();
      await modal.getByText(new RegExp(reason)).first().waitFor();
      assert.equal(await commit.count(),0);
      await input.setInputFiles(path);
      await commit.waitFor();
    }
    await auditDialog(modal,commit);
    assert.equal(app.fixture.sends.length,0);
    console.log('PASS contact transfer');
  });
} finally {
  await app.close();
}
