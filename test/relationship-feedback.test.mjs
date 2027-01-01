import test from 'node:test';
import assert from 'node:assert/strict';
import { instance } from './instance.mjs';

test('回执、好友与机器人进退群事件共享状态，按账号和目标隔离', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { observeRelationship, receiptSignal, applyEvidence } = await import('../lib/features/contacts/relationship.js');
  const { socialContacts } = await import('../lib/infrastructure/social-contacts.js');
  const { pushCall, delivery } = await import('../lib/features/contacts/push.js');
  const a = { platform: 'onebot', botId: '42' };
  const user = { scope: 'user', id: '1701' };
  const group = { scope: 'group', id: user.id };
  const reach = target => socialContacts.get(a, target)?.reach;
  const emit = (name, userId, extra = {}) => observeRelationship(a, {
    Platform: a.platform, BotId: a.botId, GuildId: group.id, UserId: userId, name, ...extra
  });
  const earlier = Date.now() - 500;
  emit('private.friend.add', user.id);
  assert.equal(reach(user), undefined);
  emit('private.friend.add', user.id, { tag: 'friend_add' });
  assert.equal(reach(user).relation, 'active');
  emit('member.remove', '12');
  emit('member.remove', a.botId, {ChannelId:'different'});
  emit('guild.exit', a.botId, {BotId:'other'});
  emit('guild.exit', a.botId, {SpaceId:'GUILD:1701'});
  assert.equal(reach(group), undefined);
  emit('member.add', a.botId);
  assert.equal(reach(group).relation, 'active');
  emit('member.remove', a.botId, { Target: { scope: 'group', targetId: group.id, BotId: '43' } });
  assert.equal(reach(group).relation, 'active');
  emit('member.remove', a.botId);
  assert.equal(reach(group).relation, 'removed');
  assert.equal(reach(user).relation, 'active');
  assert.equal(socialContacts.reason({...a,botId:'43'},group),'');
  await new Promise(resolve=>setTimeout(resolve,4));
  emit('guild.join', '77');
  assert.equal(reach(group).relation, 'active');
  applyEvidence(a, group, 'removed', earlier);
  assert.equal(reach(group).relation, 'active');
  for (const result of [
    {code:429,data:{reason:'NOT_FRIEND'}}, {code:503,data:{reason:'NOT_FRIEND'}},
    {data:{reason:'NOT_FRIEND',platform:'other'}}, {data:{reason:'NOT_FRIEND',temporary:true}},
    {data:{reason:'NOT_FRIEND',retryable:true}}, {message:'NOT_FRIEND'}, {data:{reason:'TIMEOUT'}}, {data:{reason:'RATE_LIMIT'}},
    {data:{reason:'NOT_FRIEND',botId:'43'}}, {data:{reason:'NOT_FRIEND',targetId:'42'}},
    {data:{reason:'NOT_FRIEND',retryAfter:60}}, {data:{reason:'BOT_NOT_IN_GROUP'}}])
    assert.equal(receiptSignal(a,user,result),undefined);
  assert.equal(receiptSignal(a,{...group,topic:'thread'}, {data:{reason:'BOT_NOT_IN_GROUP'}}),undefined);
  const task = { ...a, targets:[user], blocks:[{type:'text',text:'回执测试'}], confirm:true };
  const send = requestId => pushCall('createPush',{...task,requestId});
  const attempts = [];
  let receipt = {code:4000,message:'未确认'};
  t.mock.method(delivery,'prepare',async () => [async () => {
    attempts.push('send');
    return delivery.interpret(a,user,receipt,Date.now());
  }]);
  assert.equal((await send('unknown-receipt')).items[0].state,'unconfirmed');
  assert.equal(reach(user).relation,'active');
  assert.equal(reach(user).proactive,'unknown');
  const beforeGrant = Date.now() - 200;
  applyEvidence(a, group, 'allowed', Date.now());
  applyEvidence(a, group, 'removed', beforeGrant);
  assert.equal(reach(group).relation, 'active');
  assert.equal(reach(group).proactive, 'yes');
  const disabled = { code:4000, data:{ reason:'PROACTIVE_MESSAGE_DISABLED', targetId:user.id, scope:'user', botId:a.botId } };
  assert.equal(receiptSignal(a,user,disabled),'denied');
  assert.equal(delivery.interpret({...a,replyId:'reply'},user,disabled,Date.now()),false);
  assert.equal(reach(user).proactive,'unknown');
  receipt = disabled;
  const rejected = await send('disabled-contact');
  assert.equal(rejected.items[0].state,'failed');
  assert.equal(reach(user).proactive,'no');
  assert.equal(reach(user).relation,'active');
  assert.equal((await send('preflight-block')).items[0].state,'failed');
  assert.equal(attempts.length,2);
  await new Promise(resolve=>setTimeout(resolve,5));
  applyEvidence(a,user,'allowed',Date.now());
  assert.equal(socialContacts.reason(a,user),'');
  receipt = {code:4000,data:{reason:'NOT_FRIEND',targetId:user.id}};
  const rejection = await send('not-friend');
  assert.equal(rejection.items[0].state,'failed');
  assert.equal(reach(user).relation,'removed');
  emit('private.friend.remove', user.id);
  assert.equal(reach(user).relation,'removed');
  assert.equal(reach(group).relation,'active');
  assert.equal((await send('removed-contact')).items[0].state,'failed');
  assert.equal(attempts.length,3);
  // A local preflight denial never overwrites the last actual platform receipt.
  assert.equal(reach(user).lastPush.state,'failed');
});

test('新事件优先于在途旧名单，部分名单不清除关系，完整缺席仅待核实', async t => {
  const app = await instance(true);
  t.after(() => app.close());
  const { socialContacts } = await import('../lib/infrastructure/social-contacts.js');
  const { syncBatch, list } = await import('../lib/features/contacts/index.js');
  const { observeRelationship } = await import('../lib/features/contacts/relationship.js');
  const a={platform:'onebot',botId:'42'};
  const row={id:'315',name:'橘子',note:''};
  const read=async()=> (await list('friends',a,true)).items.find(x=>x.id===row.id)?.reach;
  await syncBatch(a,'friends',async()=>[row]);
  await syncBatch(a,'friends',async()=>({partial:true, rows:[]}));
  assert.equal((await read()).relation,'active');
  await syncBatch(a,'friends',async()=>[]);
  assert.equal((await read()).relation,'unknown');
  await syncBatch(a,'friends',async()=>{
    await new Promise(resolve=>setTimeout(resolve,8));
    observeRelationship(a,{Platform:a.platform,BotId:a.botId,name:'private.friend.remove',UserId:row.id});
    return [row];
  });
  assert.equal((await read()).relation,'removed');
  await new Promise(resolve=>setTimeout(resolve,4));
  await syncBatch(a,'friends',async()=>[row]);
  assert.equal((await read()).relation,'active');
  socialContacts.close();
});
