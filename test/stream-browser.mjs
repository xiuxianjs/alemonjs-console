import assert from 'node:assert/strict';
import { instance } from './instance.mjs';
import { withChrome } from './chrome.mjs';
const app=await instance(true);
try {
 const {remember,flush}=await import('../lib/app/lifecycle.js');
 const {recordChat}=await import('../lib/features/contacts/chat.js');
 const {pushCall,mailPage}=await import('../lib/features/contacts/push.js');
 const account={platform:'onebot',botId:'42'};
 const address={...account,id:'991',scope:'group',destination:{scope:'group',id:'991'}};
 for(let i=0;i<95;i++) remember(account,'group',String(2000+i),'房间'+i,'','',{scope:'group',id:String(2000+i)});
 remember(account,'group','991','目标会话','','',address.destination);
 await flush();
 for(let i=0;i<118;i++)await recordChat(address,{UserId:'887',UserName:'甲',MessageId:'stream-'+i,MessageText:'测试消息 '+i});
 const seed = i=>pushCall('createPush',{...account,requestId:'scheduled-stream-'+i,confirm:true,
   scheduleAt:Date.now()+36000000,targets:[{scope:'user',id:'118'}],blocks:[{type:'text',text:'测试推送 '+i}]});
 for(let i=0;i<26;i++)await seed(i);
 const first=await mailPage({...account,tasks:true,limit:10,after:''});
 assert.ok(first.cursor);
 const original=await mailPage({...account,tasks:true,limit:50});
 await seed(27);
 const next=await mailPage({...account,tasks:true,limit:10,after:first.cursor});
 assert.deepEqual([...first.items,...next.items].map(r=>r.requestId),original.items.slice(0,20).map(r=>r.requestId));
 assert.equal((await mailPage({...account,botId:'43',after:first.cursor})).reset,true);
 console.log('PASS insert between batches and foreign cursor');
 await withChrome(async page=>{
   page.setDefaultTimeout(6000);
   const errors=[], reads=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('request',r=>{if(r.url().endsWith('/api/push')){
     const {method,input}=r.postDataJSON(); if(method==='listPushes'&&input.tasks) reads.push(input.after);
   }});
   assert.ok((await page.request.post(new URL('/api/console/auth-login',app.url).href,{data:{method:'password',value:app.password}})).ok());
   await page.goto(app.url+'#/push-history');
   const rail=page.locator('.task-scroll');
   await page.locator('.task-entry').first().waitFor();
   for(let i=0;i<4;i++){
     await rail.evaluate(el=>el.scrollTop=el.scrollHeight);
     await page.waitForTimeout(260);
   }
   assert.equal(await rail.locator('.task-entry').count(),27);
   assert.equal(reads.length,3);
   assert.equal(new Set(reads).size,3);
   const position=await rail.evaluate(el=>el.scrollTop);
   assert.ok(position>0);
   const nav=label=>page.locator('nav .links').getByText(label,{exact:true}).click();
   await nav('聊天室');
   const rooms=page.locator('.chat-rooms');
   await rooms.locator('.chat-room').first().waitFor();
   for(let i=0;i<5;i++){
     await rooms.evaluate(el=>el.scrollTop=el.scrollHeight);
     await page.waitForTimeout(260);
   }
   await page.waitForFunction(()=>!document.querySelector('.chat-rooms [data-stream-edge]'));
   await rooms.evaluate(el=>el.scrollTop=0);
   await page.getByRole('searchbox',{name:'搜索会话',exact:true}).fill('目标会话');
   await page.keyboard.press('Escape');
   await rooms.locator('.chat-room').filter({hasText:'目标会话'}).first().click();
   const log=page.locator('[role=log]');
   await page.waitForFunction(()=>document.querySelectorAll('[data-chat-id]').length>=50);
   const before=await log.evaluate(el=>{
     el.scrollTop=90;
     const row=[...el.querySelectorAll('[data-chat-id]')].find(r=>r.getBoundingClientRect().top>=el.getBoundingClientRect().top);
     return [row.dataset.chatId,row.getBoundingClientRect().top];
   });
   await page.waitForFunction(()=>document.querySelectorAll('[data-chat-id]').length>=100);
   const after=await page.locator('[data-chat-id="'+before[0]+'"]').evaluate(el=>el.getBoundingClientRect().top);
   assert.ok(Math.abs(after-before[1])<3,'history jumped '+(after-before[1]));
   await log.evaluate(el=>el.scrollTop=0);
   await page.waitForFunction(()=>document.querySelectorAll('[data-chat-id]').length===118);
   await page.waitForFunction(()=>document.querySelectorAll('[data-chat-id] .chat-message').length<70);
   assert.ok(await log.locator('[data-chat-id] .chat-message').count()>0);
   assert.equal(await log.locator('[data-chat-id]').evaluateAll(rows=>new Set(rows.map(r=>r.dataset.chatId)).size),118);
   await nav('消息推送');
   await page.waitForFunction(pos=>Math.abs(document.querySelector('.task-scroll')?.scrollTop-pos)<3,position);
   assert.deepEqual(errors,[]);
   assert.equal(app.fixture.sends.length,0);
   console.log('PASS 27 tasks in three reads, restored scroll, 118 messages, anchor delta',after-before[1]);
 });
}finally{await app.close();}
