import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';
const app=await instance(true);
try{
const {sync}=await import('../lib/features/contacts/index.js');
const {remember,flush}=await import('../lib/app/lifecycle.js');
const bot={platform:'onebot',botId:'42'};
const rows=Array.from({length:10},(_,i)=>({id:String(120+i),name:'测试会话'+i,note:'示例备注'}));
await sync(bot,'friends',async()=>rows);
for(const r of rows)remember(bot,'user',r.id,r.name,'','',{scope:'user',id:r.id});
await flush();
await withChrome(async page=>{
 page.setDefaultTimeout(5500);
 await page.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'password',value:app.password}});
 const click=async name=>page.getByRole('button',{name,exact:true}).click();
 const chatLayout=new Map();
 const modal=page.locator('dialog[open]').last();
 await page.goto(app.url);
 for(const [width,theme] of [[1366,'light'],[320,'dark'],[320,'light'],[1366,'dark']]){
 await page.evaluate(value=>localStorage.setItem('alemonjs-theme',value),theme);
 await page.setViewportSize({width,height:width===320?660:800});
 await page.goto(app.url+'?width='+width+'&theme='+theme+'#/friends');
 for(const [name,action] of [['book','好友管理器'],['history','聊天记录'],['room','会话资料']]){
 if(name==='history') await page.goto(app.url+'?width='+width+'#/chat');
 await click(action);
 await modal.waitFor();
 if(name==='history'){
   const layout=await page.locator('.chat-editor').evaluate(editor=>{
     const box=editor.getBoundingClientRect();
     return [box.x,box.width,box.height].map(Math.round);
   });
   if(chatLayout.has(width)) assert.deepEqual(layout,chatLayout.get(width),'Changing theme must preserve editor geometry');
   chatLayout.set(width,layout);
   const palette=await page.evaluate(()=>{
     const styles=getComputedStyle(document.documentElement);
     return ['--card','--page','--accent'].map(k=>styles.getPropertyValue(k).trim());
   });
   assert.deepEqual(palette,theme==='dark'?['#211e19','#1b1916','#edb77e']:['#fcfaf7','#f3f1ec','#8e4b13']);
 }
 const metrics = await modal.evaluate(el=>{
  const style=getComputedStyle(el);
  // Resolve both rgba() and color-mix() without assuming the browser's serialization.
  const pixel = document.createElement('canvas').getContext('2d');
  function alpha(color) {
    pixel.clearRect(0,0,1,1);
    pixel.fillStyle = color;
    pixel.fillRect(0,0,1,1);
    return pixel.getImageData(0,0,1,1).data[3];
  }
  const box=el.getBoundingClientRect();
  const issue=[...el.querySelectorAll('button:enabled, input:enabled, select:enabled')].filter(node=>{
    if(!node.getClientRects().length)return false;
    return [node,...node.labels||[]].every(target=>target.offsetWidth<24||target.offsetHeight<24);
  }).map(node=>node.getAttribute('aria-label') || node.textContent?.trim() || node.type);
  return {
    theme:document.documentElement.dataset.theme,
    inView:box.left>=-1 && box.right<=innerWidth+1 && box.top>=-1 && box.bottom<=innerHeight+1,
    overflow:el.scrollWidth-el.clientWidth,
    backdropAlpha:alpha(getComputedStyle(el,'::backdrop').backgroundColor),
    overlayAlpha:alpha(style.getPropertyValue('--theme-surface-overlay')),
    hasPanel:!!el.querySelector('[data-slot="panel-header"] h2'),
    surface:style.backgroundColor,
    issue
  };
 });
 assert.equal(metrics.theme,theme);
 assert.ok(metrics.inView && metrics.hasPanel,name+': '+JSON.stringify(metrics));
 assert.ok(metrics.overflow<=1,name+' horizontal overflow');
 // The address book is a full modal. Chat overlays retain the underlying context.
 const expected = metrics.overlayAlpha * (name === 'book' ? 1 : 0.24);
 assert.ok(expected > 0 && expected < 255 && Math.abs(metrics.backdropAlpha - expected) <= 1, name+' backdrop differs from theme');
 assert.notEqual(metrics.surface,'rgba(0, 0, 0, 0)');
 assert.deepEqual(metrics.issue,[],name+' touch targets '+metrics.issue.join(','));
 if(name==='history') {
   await modal.getByRole('button',{name:'筛选'}).click();
   const filter=page.getByRole('dialog',{name:'筛选消息'});
   await filter.waitFor();
   assert.ok(await filter.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await page.keyboard.press('Escape');
   await filter.waitFor({state:'hidden'});
   await page.getByRole('dialog',{name:'消息记录'}).waitFor();
 }
 await page.keyboard.press('Escape');
 await modal.waitFor({state:'hidden'});
 }
 console.log('PASS contact and chat panels',width,theme);
 }
 });
}finally{await app.close()}

