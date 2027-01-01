import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';
import { bubbleEditor } from './bubble-editor.mjs';

const app = await instance(true);
try {
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const login = await page.request.post(new URL('/api/console/auth-login',app.url).href,
      {data:{method:'password',value:app.password}});
    assert.ok(login.ok());
    const {list,rows,write,read} = bubbleEditor(page);
    const button = (root,name) => root.getByRole('button',{name,exact:true});
    await page.goto(app.url+'#/push-history');
    await button(page,'新建推送').click();
    await list.waitFor();
    const container = await list.locator('.bubble-rows').elementHandle();
    for (const [width,height] of [[1366,800],[960,700],[375,740],[320,640]]) {
      await page.setViewportSize({width,height});
      let baseline;
      async function check(n) {
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(await rows.count(),n);
        assert.equal(await list.locator('textarea').count(),0);
        assert.ok(await container.evaluate(el=>el.isConnected));
        const rects = await list.evaluate(el=>{
          const panel=el.closest('fieldset.push-input');
          return [el.querySelector('button'),el.querySelector('.bubble-rows'),panel.querySelector('.saveBar')].map(node=>{
            const r=node.getBoundingClientRect();
            return [r.x,r.y,r.width,r.height].map(Math.round);
          });
        });
        if (n === 1) assert.ok(await rows.first().evaluate(row=>{
          const list=row.parentElement;
          return row.scrollWidth <= row.clientWidth+1 && row.offsetHeight <= list.clientHeight+1;
        }), 'A short text bubble and its controls must fit the list');
        baseline ??= rects;
        assert.deepEqual(rects,baseline);
        for(const [x,y,w,h] of rects) assert.ok(x>=-1 && y>=-1 && x+w<=width+1 && y+h<=height+1);
        for(let i=0;i<n;i++) {
          const row=rows.nth(i);
          for(const action of ['编辑气泡','移除','复制气泡 '+(i+1),'收藏气泡 '+(i+1)]) assert.ok(await button(row,action).isVisible());
          assert.equal(await button(row,'上移气泡').isDisabled(),i===0);
          assert.equal(await button(row,'下移气泡').isDisabled(),i===n-1);
        }
      }
      await check(0);
      await write('开');
      await check(1);
      await button(rows.first(),'编辑气泡').click();
      await button(page.getByRole('dialog',{name:'气泡设计器'}),'取消').click();
      await check(1);
      await write('看看',1);
      await check(2);
      await button(rows.last(),'上移气泡').click();
      assert.equal(await read(),'看看');
      await write('',1);
      await check(1);
      await write('编辑后');
      assert.equal(await read(),'编辑后');
      await write('');
      await check(0);
      console.log('PASS',width,'empty → one → cancel → two → reorder → one → edit → empty');
    }
    assert.deepEqual(errors,[]);
  });
} finally {
  await app.close();
}
