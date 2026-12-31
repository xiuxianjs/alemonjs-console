import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  let revision = '';
  async function api(path = 'state', data) {
    const res = await fetch(app.url + 'api/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + app.token, 'X-Console-Revision': revision, 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const b = await res.json();
    assert.equal(res.status, 200, b.message);
    if (b.data.revision) revision = b.data.revision;
    return b.data;
  }
  await api();
  const blocks = [
    { type: 'text', text: '早安 {{user.name}}' },
    { type: 'text', text: '第二条', newBubble: true }
  ];
  await api('rules', [{ trigger: '/原指令', aliases: ['/问候'], help: false, enabled: true, blocks }]);
  await api('event-reply', { event: 'member.add', enabled: true, forward: false, blocks });
  await withChrome(async page => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(4500);
    // Keep the user's system clipboard intact while exercising both clipboard paths.
    await page.addInitScript(() => {
      let text = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async value => {
            text = value;
          },
          readText: async () => text
        }
      });
    });
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, { data: { method: 'password', value: app.password } })).ok());
    await page.goto(app.url);
    const txt = (s, loc = page) => loc.getByText(s, { exact: true }),
      nav = s => txt(s, page.locator('nav .links')).click();
    const button = name => page.getByRole('button', { name, exact: true });

    async function copy(name) {
      await button('复制配置 · ' + name).click();
      await page.getByText('已复制', { exact: true }).first().waitFor();
      return page.evaluate(() => navigator.clipboard.readText());
    }
    const dlg = page.getByRole('dialog');
    const paste = async s => {
      await page.getByLabel('粘贴单条配置').fill(s);
      await button('校验并填入').click();
    };
    await nav('自定义指令');
    const c = await copy('/原指令');
    assert.equal(JSON.parse(c).rules.length, 1);
    await txt('＋ 新增指令').click();
    await button('粘贴配置').click();
    await paste('{');
    await page.getByText(/无法解析 JSON/).waitFor();
    await paste(JSON.stringify({ rules: [{}, {}] }));
    await page.getByText(/这里只能粘贴一条/).waitFor();
    await paste(c);
    await page.getByText(/原指令不会被覆盖/).waitFor();
    assert.ok(await button('保存指令').isDisabled());
    assert.equal((await api()).rules.length, 1);
    await page.getByPlaceholder('/早安', { exact: true }).fill('/新指令');
    await page.getByPlaceholder('/早上好，/早').fill('/新别名');
    await button('保存指令').click();
    await dlg.waitFor({ state: 'hidden' });
    const rules = (await api()).rules;
    assert.deepEqual(
      rules.map(x => x.trigger),
      ['/原指令', '/新指令']
    );
    assert.deepEqual(rules[1].blocks, rules[0].blocks);
    console.log('PASS command');

    const { assetId } = await import('alemonjs/panel');
    const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('single-reply-asset')]);
    const id = assetId(png);
    const imported = JSON.parse(c);
    imported.assets = { [id]: png.toString('base64') };
    imported.rules[0].aliases = [];
    imported.rules[0].blocks.push({ type: 'image', image: id, newBubble: true });
    await txt('＋ 新增指令').click();
    const trigger = page.getByPlaceholder('/早安', { exact: true });
    await trigger.fill('/含图');
    await button('粘贴配置').click();
    await paste(JSON.stringify(imported));
    await page.getByText(/新图片将在保存时导入/).waitFor();
    assert.equal(await trigger.inputValue(), '/含图');
    assert.equal((await api()).assets.length, 0);
    await button('保存指令').click();
    await dlg.waitFor({ state: 'hidden' });
    assert.ok((await api()).assets.includes(id));
    const exported = await api('rules-export', { triggers: ['/含图'] });
    assert.deepEqual(exported.assets, imported.assets);
    console.log('PASS embedded image');

    await nav('事件响应');
    const ev = await copy('群成员加入');
    assert.equal(JSON.parse(ev).responses.length, 1);
    await button('编辑群成员退出').click();
    await page.setViewportSize({ width: 375, height: 812 });
    await button('粘贴配置').click();
    await paste(c);
    await page.getByText('请粘贴事件响应配置。').waitFor();
    await paste(ev);
    await page.getByText(/已填入当前草稿/).waitFor();
    assert.equal((await api()).responses.length, 1);
    await button('保存响应').click();
    await dlg.waitFor({ state: 'hidden' });
    const responses = (await api()).responses;
    assert.equal(responses.length, 2);
    assert.deepEqual(
      responses.find(x => x.event == 'member.remove'),
      { ...responses.find(x => x.event == 'member.add'), event: 'member.remove' }
    );
    console.log('PASS event');
    await button('编辑群成员退出').click();
    await button('粘贴配置').click();
    await paste(ev);
    await button('保存响应').click();
    await button('确认替换').click();
    await dlg.waitFor({ state: 'hidden' });
    assert.deepEqual((await api()).responses, responses);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await button('复制配置 · 群成员退出').click();
    assert.equal(JSON.parse(await page.getByLabel('单条配置文本').inputValue()).responses[0].event, 'member.remove');
    assert.deepEqual(errors, []);
    console.log('PASS manual fallback');
  });
} finally {
  await app.close();
}
