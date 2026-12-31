import { auditDialog } from './dialog-audit.mjs';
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
    await page.locator('nav .links').waitFor({ timeout: 15000 });
    const txt = (s, loc = page) => loc.getByText(s, { exact: true }),
      nav = s => page.locator('nav .links').getByRole('button', { name: s, exact: true }).click();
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
    const single = page.getByLabel('粘贴单条配置');
    await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === '粘贴单条配置');
    await paste('{');
    await page.getByText(/无法解析 JSON/).waitFor();
    assert.equal(await single.getAttribute('aria-invalid'), 'true');
    assert.ok(await single.evaluate(el => el.getAttribute('aria-describedby').split(' ').some(id => document.getElementById(id)?.textContent.includes('无法解析 JSON'))));
    await button('取消粘贴').click();
    await page.waitForFunction(() => document.activeElement.textContent.trim() === '粘贴配置');
    await page.keyboard.press('Enter');
    await single.waitFor();
    assert.equal(await single.getAttribute('aria-invalid'), null);
    await paste(JSON.stringify({ rules: [{}, {}] }));
    await page.getByText(/这里只能粘贴一条/).waitFor();
    await paste(c);
    await page.getByText(/原指令不会被覆盖/).waitFor();
    assert.ok(await button('保存指令').isDisabled());
    assert.equal((await api()).rules.length, 1);
    await page.getByPlaceholder('/早安', { exact: true }).fill('/新指令');
    await page.getByPlaceholder('/早上好，/早').fill('/新别名');
    await auditDialog(dlg,button('保存指令'));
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
    await auditDialog(dlg,button('保存响应'));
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
    const second = await page.context().browser().newPage({storageState:await page.context().storageState()});
    second.setDefaultTimeout(6000);
    const prepare = async (tab,name) => {
      if (tab !== page) await tab.goto(app.url);
      await tab.locator('nav .links').getByText('自定义指令',{exact:true}).click();
      await tab.getByText('＋ 新增指令',{exact:true}).click();
      await tab.getByPlaceholder('/早安',{exact:true}).fill(name);
      await tab.getByRole('button',{name:'粘贴配置',exact:true}).click();
      await tab.getByLabel('粘贴单条配置').fill(c);
      await tab.getByRole('button',{name:'校验并填入',exact:true}).click();
      await tab.getByPlaceholder("/早上好，/早").fill("");
      await tab.getByRole('button',{name:'保存指令',exact:true,disabled:false}).waitFor();
    };
    await page.keyboard.press("Escape");
    await page.setViewportSize({width:1366,height:840});
    await prepare(page,'/窗口甲');
    await prepare(second,'/窗口乙');
    const saveTab = async tab => {
      const result = tab.waitForResponse(r=>r.url().endsWith('/api/rules-import'));
      await tab.getByRole('button',{name:'保存指令',exact:true}).click();
      return (await result).status();
    };
    assert.equal(await saveTab(second),200);
    assert.equal(await saveTab(page),409);
    await button('备份当前草稿').click();
    const backup = JSON.parse(await page.getByLabel('当前草稿配置').inputValue());
    assert.equal(backup.rules[0].trigger,'/窗口甲');
    assert.deepEqual(backup.rules[0].blocks,blocks);
    const current = (await api()).rules.map(x=>x.trigger);
    assert.ok(current.includes('/窗口乙') && !current.includes('/窗口甲'));
    await second.close();
    console.log('PASS concurrent command drafts');
    const auth = await page.context().storageState();
    async function openExisting(event) {
      const tab = await page.context().browser().newPage({storageState:auth});
      tab.setDefaultTimeout(5000);
      await tab.goto(app.url);
      await tab.locator('nav .links').getByText(event ? '事件响应' : '自定义指令',{exact:true}).click();
      if (event) {
        await tab.getByRole('button',{name:'编辑群成员退出',exact:true}).click();
      } else {
        await tab.getByPlaceholder('搜索触发词、别名或回复内容').fill('/窗口乙');
        await tab.getByText('编辑',{exact:true}).click();
      }
      await tab.getByRole('dialog').waitFor();
      return tab;
    }
    for (const event of [false,true]) {
      const first = await openExisting(event);
      const other = await openExisting(event);
      const submit = async (tab, importing=false) => {
        const action = event ? importing ? 'events-import' : 'event-reply' : importing ? 'rules-import' : 'rules';
        const response = tab.waitForResponse(r=>r.url().endsWith('/api/'+action));
        await tab.getByRole('button',{name:event?'保存响应':'保存指令',exact:true}).click();
        if (importing) await tab.getByRole('button',{name:'确认替换'}).click();
        return (await response).status();
      };
      const alias = tab => tab.getByPlaceholder('/早上好，/早');
      if (event) {
        await first.getByRole('dialog').getByRole('switch').first().click();
        await other.getByText('继续传递',{exact:true}).click();
      } else {
        for (const tab of [first,other]) await tab.locator("summary").getByText("别名",{exact:true}).first().click();
        await alias(first).fill('/本地修改');
        await alias(other).fill('/远端修改');
      }
      assert.equal(await submit(other),200);
      assert.equal(await submit(first),409);
      await first.getByRole('button',{name:'备份当前草稿'}).click();
      const raw = await first.getByLabel('当前草稿配置').inputValue();
      const draft = JSON.parse(raw);
      const persisted = await api();
      if (event) {
        assert.equal(draft.responses[0].enabled,false);
        assert.equal(persisted.responses.find(r=>r.event==='member.remove').forward,true);
      } else {
        assert.deepEqual(draft.rules[0].aliases,['/本地修改']);
        assert.deepEqual(persisted.rules.find(r=>r.trigger==='/窗口乙').aliases,['/远端修改']);
      }
      const restore = await openExisting(event);
      await restore.getByRole('button',{name:'粘贴配置',exact:true}).click();
      await restore.getByLabel('粘贴单条配置').fill(raw);
      await restore.getByRole('button',{name:'校验并填入'}).click();
      await restore.getByText(/已填入当前草稿/).waitFor();
      assert.equal(await submit(restore,true),200);
      const after = await api();
      if (event) assert.deepEqual(after.responses.find(r=>r.event==='member.remove'),draft.responses[0]);
      else assert.deepEqual(after.rules.find(r=>r.trigger==='/窗口乙').aliases,['/本地修改']);
      for (const tab of [first,other,restore]) await tab.close();
      console.log('PASS concurrent edit and restore',event?'event':'command');
    }
  });
} finally {
  await app.close();
}
