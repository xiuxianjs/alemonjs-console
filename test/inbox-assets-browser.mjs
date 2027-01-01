import { checkpoint } from './surface-review.mjs';
import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  const { sql } = await import('../lib/infrastructure/sql.js');
  const { requests } = await sql();
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    const login = await page.request.post(new URL('/api/console/auth-login', app.url).href, {
      data: { method: 'password', value: app.password }
    });
    assert.ok(login.ok());
    await page.goto(app.url + '#/friends');
    const button = name => page.getByRole('button', { name, exact: true });
    await button('新群聊').click();
    await page.getByText('暂无新群聊记录').waitFor();
    await checkpoint(page, 11, '新群聊空态');
    for (const [i, botId] of ['42', '43', '42'].entries()) {
      await requests.create({
        id: 'row' + i, platform: 'onebot', botId, groupId: String(i + 1), userId: '10',
        name: '用户' + i, state: 'pending', actor: '', flag: 'private-flag', createdAt: Date.now() + i
      });
    }
    const read = page.waitForResponse(r => r.url().endsWith('/groups/joinInbox'));
    await page.reload();
    const response = await read;
    const rows = (await response.json()).data;
    assert.deepEqual(rows.map(r => r.id), ['row2', 'row0']);
    assert.doesNotMatch(JSON.stringify(rows), /private-flag/);
    await page.getByText('用户2 申请加入群 3').waitFor();
    await page.locator('nav [data-route="4"]').click();
    const tile = page.locator('.asset-drop');
    await tile.waitFor();
    const drop = async type => tile.evaluate(async (target, type) => {
      const dataTransfer = new DataTransfer();
      const canvas = document.createElement('canvas');
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      dataTransfer.items.add(new File([blob], 'sample.png', { type }));
      for (const name of ['dragover','drop']) {
        target.dispatchEvent(new DragEvent(name, { bubbles: true, cancelable: true, dataTransfer }));
      }
    }, type);
    await drop('text/plain');
    await page.getByText('请选择 PNG、JPEG、WebP 或 GIF 图片。').waitFor();
    await page.keyboard.press('Escape');
    await drop('image/png');
    await page.getByText('图片已入库', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: /查看素材/ }).first().click();
    await page.getByRole('dialog', { name: '素材预览' }).waitFor();
    await checkpoint(page, 16, '素材预览');
    console.log('PASS empty inbox, account isolation, newest first, redaction, invalid drop, PNG upload and preview');
  });
} finally {
  await app.close();
}
