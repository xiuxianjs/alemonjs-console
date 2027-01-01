import { randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import { check } from 'alemonjs/panel';
import { sql, write } from '../../infrastructure/sql.js';
import { account, owner, validId, hash, type Account } from '../../infrastructure/storage.js';
import { resolveOriginal, roomKey, starredMessages, type Address } from './chat.js';

const month = 30 * 86400000;
const messageKey = /^\d{13}-[a-f0-9]{64}$/;
type Member = { id:string; name:string };
type Draft = { text:string; image?:string; mention?:Member; quote?:string; timestamp?:number };
type Thread = {
  name?:string;
  pinned?:boolean;
  muted?:boolean;
  alias?:string;
  position?:string;
  hidden?:boolean;
  later?:string[];
  stars?:string[];
  draft?:Draft;
  alternate?:Draft;
  revision?:string;
};
export type Archive = { last?:string; rows:Record<string,Thread> };

export function parseAddress(a:Account, input: unknown): Address {
  const v = input as Address;
  check(v && ['group','user'].includes(v.scope) && validId(v.id),'会话类型或编号不正确');
  const dest = v.destination;
  if (dest) {
    check(dest.id === v.id && (v.scope === 'group' ? ['group','channel'] : ['user','direct']).includes(dest.scope)
      && [dest.guildId, dest.topic].every(id=>id === undefined || validId(id)), '请核对会话目标');
  }
  return { ...a, scope:v.scope, id:v.id, ...(dest && {destination:{
    scope:dest.scope,id:dest.id,guildId:dest.guildId,topic:dest.topic
  } as Address['destination']}) };
}

function cleanDraft(value: Draft, room: Address) {
  check(value && typeof value.text === 'string' && value.text.length<=16000,'草稿正文最多 16000 字');
  const result:Draft = { text:value.text, timestamp:Date.now() };
  if (value.image) {
    check(typeof value.image==='string' && /^[a-f0-9]{64}\.(?:png|jpg|jpeg|gif|webp)$/.test(value.image),'请使用素材库图片');
    result.image = value.image;
  }
  if (value.mention) {
    const { id, name } = value.mention;
    check(room.scope==='group' && validId(id) && typeof name==='string' && name.length<=256,'提及对象必须来自本群成员');
    result.mention = { id, name };
  }
  if (value.quote) {
    check(messageKey.test(value.quote) && typeof value.quote==='string','引用位置无效');
    result.quote=value.quote;
  }
  return result;
}
function unchanged(a?:Draft,b?:Draft) {
  return a?.text===b?.text && a?.image===b?.image && a?.mention?.id===b?.mention?.id && a?.quote===b?.quote;
}

export async function continuity(operator: string, input:any, authorize:()=>void, assets=true) {
  authorize();
  const a = account(input);
  const group = owner(a);
  const id = hash('chat-workspace',operator,group);
  const { chatPreferences, chatMessages } = await sql();
  const read = async (): Promise<Archive> => {
    const record=await chatPreferences.findByPk(id);
    if (!record || Number(record.get('updated')) < Date.now()-month) return {rows:{}};
    const state = JSON.parse(String(record.get('payload'))) as Archive;
    for(const row of Object.values(state.rows)) {
      if(row.draft && (row.draft.timestamp ?? 0)<Date.now()-month) delete row.draft;
      if(row.alternate && (row.alternate.timestamp ?? 0)<Date.now()-month) delete row.alternate;
    }
    if(!assets && input.mode==='load') for(const row of Object.values(state.rows)){
      if(row.draft) delete row.draft.image;
      if(row.alternate) delete row.alternate.image;
    }
    return state;
  };
  if (input.mode==='load') {
    const state = await read();
    authorize();
    return state;
  }
  const address = input.room && parseAddress(a,input.room);
  const key = address && JSON.stringify([address.scope,address.id,address.destination?.scope,address.destination?.id,address.destination?.guildId,address.destination?.topic]);
  if(input.mode==='original') {
    check(address && typeof input.key==='string','缺少会话或引用位置');
    const original=await resolveOriginal(address,input.key,authorize);
    authorize();
    return {original};
  }
  if(input.mode==='stars') {
    check(address && key,'缺少会话信息');
    const state=await read();
    authorize();
    const items=await starredMessages(address,state.rows[key]?.stars||[]);
    authorize();
    return {items};
  }
  return write(async()=>{
    authorize();
    const state = await read();
    const row:Thread = key ? state.rows[key] ?? {} : {};
    const patch = input.patch;
    check(patch && typeof patch==='object' && !Array.isArray(patch),'缺少会话修改内容');
    if (input.mode==='last') {
      state.last = key || '';
      if(key && address) {
        row.name=String(input.room.name||address.id).slice(0,256);
        state.rows[key]=row;
      }
    }
    else {
      check(key && address,'缺少会话信息');
      const assertMessage = async (marker:string)=>{
        check(typeof marker==='string' && messageKey.test(marker),'无效消息位置');
        const [at,eventId] = marker.split('-');
        check(await chatMessages.findOne({where:{room:roomKey(address),id:eventId,at:Number(at)},attributes:['id']}),'找不到原会话消息',404);
      };
      if (input.mode==='draft') {
        const next = patch.draft===null ? undefined : cleanDraft(patch.draft,address);
        if (next?.quote) await assertMessage(next.quote);
        if (next?.mention) {
          const { entries } = await sql();
          const { key: directoryKey } = await import('../../infrastructure/storage.js');
          const entry = await entries.findOne({ where:{ directory:directoryKey(a,'members',address.id), id:next.mention.id },attributes:['id'] });
          const sender = await chatMessages.findOne({where:{room:roomKey(address),
            at:{[Op.gte]:Date.now()-month},body:{[Op.like]:'%'+JSON.stringify({sender:next.mention.id}).slice(1,-1)+'%'}},attributes:['body']});
          check(entry || (sender && JSON.parse(String(sender.get('body'))).sender===next.mention.id),'无法核对该会话成员，请重新选择');

        }
        if(row.alternate && patch.resolve!==true) {
          check(unchanged(row.draft,next) || unchanged(row.alternate,next),'已有两份草稿，请先核对后再保存',409);
          authorize();
          return {revision:row.revision,alternate:assets?row.alternate:{...row.alternate,image:undefined},draft:assets?row.draft:{...row.draft,image:undefined}};
        }
        if (patch.resolve === true) check(row.revision===patch.base,'选择前草稿已更新，请重新核对',409);
        if ((row.revision || '') !== patch.base && !unchanged(row.draft,next)) {
          if (next && !unchanged(row.alternate,next)) {

            row.alternate = next;
            row.revision = randomUUID();
          }
        } else {
          row.draft = next;
          if(patch.resolve === true) delete row.alternate;
          row.revision = randomUUID();
        }
      } else {
        check(input.mode==='flags','未知设置');
        for (const field of ['pinned','muted'] as const) if(typeof patch[field]==='boolean') row[field]=patch[field];
        if (typeof patch.alias==='string') row.alias=patch.alias.trim().slice(0,128);
        if (typeof patch.position==='string') {
          if (patch.position) await assertMessage(patch.position);
          row.position=patch.position;
        }
        if(typeof patch.hidden==='boolean') row.hidden=patch.hidden;
        if(patch.later) {
          await assertMessage(patch.later);
          const ids=new Set(row.later);
          if(patch.saved===true) ids.add(patch.later);
          else ids.delete(patch.later);
          check(ids.size<=500,'每个会话最多标记 500 条');
          row.later=[...ids];
        }
        if (patch.star) {
          await assertMessage(patch.star);
          const ids = new Set(row.stars);
          if(patch.saved===true) ids.add(patch.star);
          else ids.delete(patch.star);
          check(ids.size<=500,'每个会话最多收藏 500 条');
          row.stars=[...ids];
        }
      }
      row.name = String(input.room.name || address.id).slice(0,256);

      state.rows[key]=row;
    }
    const payload=JSON.stringify(state);
    check(Buffer.byteLength(payload)<=4*1024*1024,'会话配置已满，请清理过期草稿');
    authorize();
    await chatPreferences.upsert({id,owner:group,payload,updated:Date.now()});
    if(!assets) {
      if(row.draft) delete row.draft.image;
      if(row.alternate) delete row.alternate.image;
    }
    return row;
  });
}
