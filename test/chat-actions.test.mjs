import assert from 'node:assert/strict';
import test from 'node:test';
import { instance } from './instance.mjs';

test('归档筛选、会话整理与清理边界',async t=>{
  const app=await instance(true);
  t.after(()=>app.close());
  const {recordChat,history}=await import('../lib/features/contacts/chat.js');
  const a={platform:'onebot',botId:'42'};
  const room={...a,scope:'group',id:'123',destination:{scope:'group',id:'123'}};
  const post=async(mode,params={})=>{
    const res=await fetch(app.url+'api/chat-state',{method:'POST',headers:{Authorization:'Bearer '+app.token,'Content-Type':'application/json'},body:JSON.stringify({...a,room,mode,...params})});
    return res;
  };
  await recordChat(room,{UserId:'13',MessageId:'abc',MessageText:'文字 https://example.org',IsAtMe:true,MessageMedia:[{Type:'audio'}]});
  await recordChat(room,{UserId:'14',MessageId:'def',MessageText:'普通消息',ReplyId:'abc'});
  const [first,second]=(await history(room,'')).items;
  assert.equal(second.replyTo,'abc');
  assert.equal((await (await post('original',{key:second.key})).json()).data.original,first.key);
  assert.equal(first.platformId,'abc');
  assert.equal((await post('flags',{patch:{pinned:true,muted:true,hidden:true,later:first.key,star:first.key,saved:true}})).status,200);
  const state=Object.values((await (await post('load')).json()).data.rows)[0];
  for(const name of ['pinned','muted','hidden'])assert.equal(state[name],true);
  for(const filter of ['all','later','stars','links','mentions','media']){
    const res=await post('archive',{filter});
    assert.equal(res.status,200);
    const body=(await res.json()).data;
    assert.deepEqual(body.results.map(x=>x.key),filter==='all'?[second.key,first.key]:[first.key],filter);
  }
  assert.equal((await post('flags',{patch:{later:first.key,saved:false,hidden:false}})).status,200);
  assert.equal((await (await post('archive',{filter:'later'})).json()).data.results.length,0);
  for(const mode of ['recall','edit','erase'])assert.notEqual((await post(mode,{keys:[first.key]})).status,200);
  assert.notEqual((await post('erase',{room:{...room,id:'99',destination:{scope:'group',id:'99'}},confirm:true,keys:[first.key]})).status,200);
  assert.notEqual((await post('recall',{keys:[first.key],confirm:true})).status,200);
  assert.notEqual((await post('erase',{keys:[first.key,first.key],confirm:true})).status,200);
  assert.equal((await post('erase',{keys:[first.key],confirm:true})).status,200);
  assert.equal((await (await post('original',{key:second.key})).json()).data.original,undefined);
  assert.deepEqual((await history(room,'')).items.map(x=>x.key),[second.key]);
  assert.equal((await (await post('archive',{filter:'mentions'})).json()).data.results.length,0);
});
