import assert from 'node:assert/strict';
import test from 'node:test';
import { instance } from './instance.mjs';

test('C3 跨设备、会话隔离、草稿分歧、原消息与权限',async t=>{
  const app=await instance(true);
  t.after(()=>app.close());
  const {continuity}=await import('../lib/features/contacts/continuity.js');
  const {recordChat,history}=await import('../lib/features/contacts/chat.js');
  const a={platform:'onebot',botId:'42'};
  const rooms=['group','user','group'].map((scope,i)=>({...a,botId:i===2?'43':'42',scope,id:'208',destination:{scope,id:'208'}}));
  const call=(room,mode,patch={},actor='a')=>continuity(actor,{...room,room,mode,patch},()=>{});
  const load=room=>call(room,'load');
  for(const [i,room] of rooms.entries()){
    await recordChat(room,{UserId:'88',UserName:'n',MessageId:'1',MessageText:'消息'});
    const quote=(await history(room,'')).items[0].key;
    const draft={text:'草稿'+i,image:String(i).repeat(64)+'.png',quote,...(room.scope==='group' && {mention:{id:'88',name:'n'}})};
    await call(room,'draft',{base:'',draft});
    await call(room,'flags',{muted:true,pinned:true,alias:'会话'+i,star:quote,saved:true,position:quote});
    await call(room,'last');
  }
  for(const [i,room] of rooms.entries()) {
    const row=Object.values((await load(room)).rows).find(x=>x.alias==='会话'+i);
    assert.equal(row.draft.text,'草稿'+i);
    assert.equal(row.draft.image,String(i).repeat(64)+'.png');
    assert.equal(row.draft.mention?.id,room.scope==='group'?'88':undefined);
    assert.equal(row.draft.quote,row.position);
    assert.deepEqual(row.stars,[row.position]);
    assert.equal((await call(room,'stars')).items[0].key,row.position);
    assert.ok(row.pinned && row.muted);
    assert.deepEqual((await call(room,'load',{},'b')).rows,{});
  }
  const room=rooms[0];
  const result=await call(room,'draft',{base:'',draft:{text:'同行'}});
  assert.equal(result.draft.text,'草稿0');
  assert.equal(result.alternate.text,'同行');
  await assert.rejects(call(room,'draft',{base:result.revision,draft:{text:'不应覆盖'}}),/草稿/);
  const final=await call(room,'draft',{resolve:true,base:result.revision,draft:result.alternate});
  assert.equal(final.draft.text,'同行');
  assert.equal(final.alternate,undefined);
  await assert.rejects(call(room,'draft',{draft:{text:'',mention:{id:'999',name:'假'}}}),/成员/);
  await assert.rejects(call(rooms[1],'flags',{star:result.position,saved:true}),/原会话/);
  await assert.rejects(continuity('a',{...a,mode:'load'},()=>{throw Error('撤权');}),/撤权/);
  const { authenticate } = await import(new URL('./application/runtime/console/auth.js', import.meta.resolve('alemonjs')));
  const configure = input => authenticate('auth-roles', 'Bearer '+app.token, input);
  let settings = await configure({});
  for (const [name, actions] of [['chat-member',['view.recent','view.chat']],['contacts-only',['view.recent']]]) {
    settings = await configure({op:'role',revision:settings.revision,name,access:[{app:'alemonjs-console',actions}]});
    settings = await configure({op:'account',revision:settings.revision,name,password:app.password,enabled:true,
      role:settings.roles.find(r=>r.name===name).id});
  }
  const signIn = async name => (await authenticate('auth-login','',{method:'member', name, value:app.password})).token;
  const original = await signIn('chat-member');
  const otherDevice = await signIn('chat-member');
  const viewer = await signIn('contacts-only');
  const stateRequest=async(token,params)=>fetch(app.url+'api/chat-state',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({...a,...params})});
  for(const mode of ['load','archive','flags','draft']) assert.equal((await stateRequest(viewer,{mode})).status,403);
  const saved=await stateRequest(original,{mode:'draft',room,patch:{base:'',draft:{text:'仅该阅读身份'}}});
  assert.equal(saved.status,200);
  assert.deepEqual((await (await stateRequest(otherDevice,{mode:'load'})).json()).data.rows,{});
  const response=await fetch(app.url+'api/chat-state',{method:'POST',headers:{Authorization:'Bearer '+app.token,'Content-Type':'application/json'},body:JSON.stringify({...a,mode:'load'})});
  assert.equal(response.status,200,await response.text());
});

test('C4 写入失败补写与实时重叠、断连、超过 500 会话和账号隔离',async t=>{
  const app=await instance(true);
  t.after(()=>app.close());
  const {recordChat,history}=await import('../lib/features/contacts/chat.js');
  const {archive,connection}=await import('../lib/features/contacts/archive.js');
  const {sql}=await import('../lib/infrastructure/sql.js');
  const a={platform:'onebot',botId:'42'};
  const room={...a,scope:'group',id:'208'};
  const event={UserId:'12',MessageId:'777',MessageText:'历史唯一'};
  const query=(options={})=>archive({...a,...options},()=>{});
  const db=await sql();
  const failure=t.mock.method(db.chatMessages,'create',async()=>{throw Error('故障');});
  await assert.rejects(recordChat(room,event),/故障/);
  failure.mock.restore();
  assert.equal((await query()).health.pending,1);
  connection(a,false);
  await db.chatHealth.count();
  await recordChat(room,event);
  assert.equal((await query()).health.online,false);
  connection(a,true);
  const result=await query({retry:true});
  assert.equal(result.health.pending,0);
  const probe=t.mock.method(db.chatHealth,'findByPk',async()=>{throw Error('状态表暂不可读');});
  const outage=t.mock.method(db.chatMessages,'max',async()=>{throw Error('数据库故障');});
  await assert.rejects(recordChat(room,{...event,MessageId:'recoverable',MessageText:'异常恢复'}));
  probe.mock.restore();
  outage.mock.restore();
  const restored=await query({retry:true,query:'异常恢复'});
  assert.equal(restored.health.failures,2);
  assert.equal(restored.results.length,1);
  assert.ok(result.health.lastSuccess && result.health.gaps[0].end);
  assert.equal(result.results.length,1);
  assert.equal(result.health.online,true);
  await recordChat(room,{...event,MessageId:'',MessageText:'没有稳定编号'});
  assert.ok((await query()).health.unstable);
  await recordChat(room,{...event,MessageId:'x',MessageText:'内容相同'});
  await recordChat(room,{...event,MessageId:'y',MessageText:'内容相同'});
  assert.equal((await query({query:'内容相同'})).results.length,2);
  for(let i=0;i<501;i++)await recordChat({...room,id:'new'+i},{...event,MessageText:'新会话'});
  const found=await query({query:'历史唯一'});
  assert.equal(found.results[0].room.id,'208');
  assert.equal((await history(room,'','','',found.results[0].key)).items[0].text,'历史唯一');
  assert.equal((await query({botId:'43'})).results.length,0);
  await assert.rejects(archive(a,()=>{throw Error('撤权');}),/撤权/);
});
