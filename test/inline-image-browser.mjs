import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';

const app = await instance(true);
// Media quota is queried only when the selected account matches the QQ preview.
app.fixture.bots[0] = {...app.fixture.bots[0], Platform:'qq-bot', key:JSON.stringify(['qq-bot','42'])};
try {
  const { assetId } = await import('alemonjs/panel');
  await withChrome(async page => {
    page.setDefaultTimeout(5500);
    const errors = [];
    const uploads = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => {
      if (req.url().endsWith('/api/upload')) uploads.push(req.url());
      if (req.url().endsWith('/api/message-preview')) {
        if (/data:image|base64:\/\//i.test(req.postData())) errors.push('raw image in preview request');
      }
    });
    await page.addInitScript(() => {
      let content = '';
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async value => {
            content = value;
          },
          readText: async () => content
        }
      });
    });
    assert.ok((await page.request.post(new URL('/api/console/auth-login', app.url).href, { data: { method: 'password', value: app.password } })).ok());
    await page.goto(app.url);
    const click = (name, root = page) => root.getByRole('button', { name, exact: true }).click();
    const pasted = (field, text) =>
      field.evaluate((el, text) => {
        const data = new DataTransfer();
        data.setData('text/plain', text);
        el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
      }, text);
    const [png, jpeg, webp] = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      c.getContext('2d').fillRect(1, 1, 6, 6);
      return ['png', 'jpeg', 'webp'].map(ext => c.toDataURL('image/' + ext));
    });
    const raw = uri => uri.split(',')[1];
    const id = uri => assetId(Buffer.from(raw(uri), 'base64'));
    const base = uri => 'base64://' + raw(uri);
    await page.locator('nav .links').getByText('自定义指令', { exact: true }).click();
    await click('＋ 新增指令');
    await page.getByPlaceholder('/早安', { exact: true }).fill('/图片导入');
    await click('粘贴消息');
    const config = page.getByLabel('消息配置文本');
    const canvas = {
      width: 400,
      height: 200,
      background: '#ffffff',
      layers: [{ type: 'image', asset: base(png), width: 40, height: 40, x: 0, y: 0, radius: 0, fit: 'contain' }]
    };
    const blocks = [
      { type: 'image', image: png },
      {
        type: 'markdown',
        items: [
          { kind: 'image', url: base(png), width: 42, height: 32 },
          { kind: 'image', canvas }
        ]
      },
      { type: 'canvas', canvas, newBubble: true }
    ];
    await config.fill(JSON.stringify(blocks));
    await click('预览配置');
    const preview = page.locator('.reuse-preview');
    await preview.waitFor();
    const normalized = JSON.parse(await config.inputValue()).blocks;
    assert.equal(normalized[0].image, id(png));
    assert.equal(normalized[1].items[0].url, id(png));
    assert.equal(normalized[1].items[0].width, 42);
    assert.equal(normalized[1].items[1].canvas.layers[0].asset, id(png));
    assert.equal(normalized[2].canvas.layers[0].asset, id(png));
    assert.equal(uploads.length, 1);
    const blob = await page.request.get(app.url + 'api/assets/' + id(png), { headers: { Authorization: 'Bearer ' + app.token } });
    assert.ok((await blob.body()).equals(Buffer.from(raw(png), 'base64')));
    await preview
      .locator('img')
      .first()
      .evaluate(img => img.decode());
    await click('校验并填入消息');
    await page.getByText(/已填入 2 个气泡/).waitFor();
    await click('收藏模板');
    await page.getByLabel('模板名称').fill('素材复用');
    await click('保存模板');
    await page.getByText('已收藏「素材复用」').waitFor();
    await click('选择模板');
    const templates = page.getByRole('dialog', { name: '选择模板' });
    const template = { type: 'alemonjs.message', version: 1, blocks: [{ type: 'image', image: base(png) }] };
    await templates
      .locator('input[type=file]')
      .setInputFiles({ name: '内嵌图片.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(template)) });
    await click('保存模板');
    await templates.getByText('内嵌图片', { exact: true }).waitFor();
    await click('使用全部 · 1 个气泡');
    await preview.waitFor();
    await click('查看配置文本');
    assert.equal(JSON.parse(await config.inputValue()).blocks[0].image, id(png));
    await page.keyboard.press('Escape');
    await click('粘贴消息');
    await config.fill(
      JSON.stringify([
        { type: 'image', image: jpeg },
        { type: 'image', image: 'base64://???' }
      ])
    );
    await click('追加气泡');
    await page.getByText(/Base64 编码无效/).waitFor();
    assert.equal(uploads.length, 1);
    await config.evaluate(el => {
      el.value = 'base64://' + 'A'.repeat(6990512);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('追加气泡');
    await page.getByText(/单张图片不能超过/).waitFor();
    assert.equal(uploads.length, 1);
    await config.fill(base(jpeg));
    await click('追加气泡');
    await page.getByText(/已追加，现有 3/).waitFor();
    await click('复制气泡 3');
    const copied = async () => JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).blocks;
    assert.equal((await copied())[0].image, id(jpeg));
    await click('新增气泡');
    const designer = page.getByRole('dialog', { name: '气泡设计器', exact: true });
    await click('添加图片', designer);
    const field = designer.getByPlaceholder('https://…');
    await field.fill('https://example.org/a.png');
    await pasted(field, 'data:image/jpeg;base64,' + raw(png));
    await designer.getByText('图片声明的格式与实际内容不一致').waitFor();
    assert.equal(await field.inputValue(), 'https://example.org/a.png');
    await pasted(field, webp);
    await designer.locator('img[src^="blob:"]').first().waitFor();
    await click('应用气泡', designer);
    await click('复制气泡 4');
    assert.equal((await copied())[0].image, id(webp));
    assert.equal(uploads.length, 3);
    await click('新增气泡');
    await click('添加图片', designer);
    await designer.getByText('自行设计', { exact: true }).click();
    const canvasEditor = page.getByRole('dialog', { name: '图片设计器', exact: true });
    await click('＋ 图片', canvasEditor);
    const layer = canvasEditor.getByLabel('粘贴图层图片');
    await layer.waitFor();
    await pasted(layer, base(png));
    await layer.waitFor({ state: 'hidden' });
    await click('应用到回复', canvasEditor);
    await click('应用气泡', designer);
    await click('复制气泡 5');
    assert.equal((await copied())[0].canvas.layers.at(-1).asset, id(png));
    await click('新增气泡');
    await page.route('**/api/social', route => (route.request().postDataJSON().op === 'mediaInfo' ? route.fulfill({ json: { data: {} } }) : route.continue()));
    await click('添加Markdown', designer);
    await click('添加 Markdown 图片', designer);
    await pasted(field, base(jpeg));
    await designer.getByText('额度查询失败，请重试').waitFor();
    await click('应用气泡', designer);
    await click('复制气泡 6');
    assert.equal((await copied())[0].items.find(part => part.kind === 'image').url, id(jpeg));
    const fresh = await page.evaluate(() => document.createElement('canvas').toDataURL());
    await click('新增气泡');
    await click('粘贴配置', designer);
    const reuse = page.getByRole('dialog', { name: '复用气泡' });
    await reuse.getByLabel('消息配置文本').fill(base(fresh));
    await click('校验并填入消息', reuse);
    await reuse.waitFor({ state: 'hidden' });
    await click('应用气泡', designer);
    await click('复制气泡 7');
    assert.equal((await copied())[0].image, id(fresh));
    await click('保存指令');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    const state = async () => {
      const res = await page.request.get(app.url + 'api/state', { headers: { Authorization: 'Bearer ' + app.token } });
      return (await res.json()).data;
    };
    assert.ok((await state()).rules[0].blocks.some(block => block.image === id(webp)));
    const gif = 'data:image/gif;base64,' + Buffer.from('47494638396101000100800000000000ffffff2c00000000010001000002024401003b', 'hex').toString('base64');
    const bundle = {
      version: 1,
      rules: [
        {
          trigger: '/批量图片',
          enabled: false,
          aliases: [],
          help: false,
          blocks: [
            { type: 'image', image: base(gif) },
            { type: 'image', image: png, newBubble: true }
          ]
        }
      ],
      assets: {}
    };
    await click('导入');
    const transfer = page.getByRole('dialog', { name: '导入自定义指令' });
    await transfer.locator('input[type=file]').setInputFiles({ name: 'rules.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bundle)) });
    await click('确认导入 · 1', transfer);
    await transfer.waitFor({ state: 'hidden' });
    const rule = (await state()).rules.find(x => x.trigger === '/批量图片');
    assert.deepEqual(
      rule.blocks.map(x => x.image),
      [id(gif), id(png)]
    );
    assert.equal(uploads.length, 5);
    await page.locator('nav .links').getByText('事件响应', { exact: true }).click();
    await click('编辑群成员退出');
    await click('粘贴配置');
    const event = {
      version: 1,
      kind: 'alemonjs.event-replies',
      responses: [{ event: 'member.add', enabled: false, forward: false, blocks: [{ type: 'image', image: gif }] }],
      assets: {}
    };
    await page.getByLabel('粘贴单条配置').fill(JSON.stringify(event));
    await click('校验并填入');
    await page.getByText(/已填入当前草稿/).waitFor();
    await click('保存响应');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal((await state()).responses[0].blocks[0].image, id(gif));
    assert.equal(uploads.length, 5);
    assert.deepEqual(errors, []);
    console.log('PASS image fields, markdown, canvas, clipboard, templates, invalid data, deduplication and asset preview');
  });
} finally {
  await app.close();
}
