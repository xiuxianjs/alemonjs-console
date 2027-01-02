import { historyDays } from '../../app/config.js';
import { captured, failed } from './archive.js';
import { createHash, randomUUID } from 'node:crypto';
import { Op, fn, col } from 'sequelize';
import type { SocialDestination } from 'alemonjs';
import { sql, write } from '../../infrastructure/sql.js';

export type Address = { platform: string; botId: string; scope: 'group' | 'user'; id: string; destination?: SocialDestination };
function digest(...parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
export function roomKey({ platform, botId, scope, id, destination }: Address) {
  return digest(platform, botId, scope, id, destination?.scope, destination?.id, destination?.guildId, destination?.topic);
}

const retention = () => historyDays('chatDays') * 86400000;
const mediaTypes = new Map([
  ['image', '图片'], ['audio', '语音'], ['video', '视频'], ['file', '文件'], ['sticker', '表情'], ['animation', '动图']
]);
function mediaItems(event: Record<string, unknown>) {
  const items = Array.isArray(event.MessageMedia) ? event.MessageMedia : [];
  return items.slice(0, 9).map(item => {
    const type = String(item?.Type);
    const label = mediaTypes.get(type) || '附件';
    if (event.IsBot === true && type === 'image' && /^[a-f0-9]{64}\.(png|jpg|jpeg|webp|gif)$/.test(item.Asset)) return { label, asset: item.Asset };
    const url = String(item?.Url ?? '');
    if (['image', 'animation', 'sticker'].includes(type) && url.length <= 2048 && /^https:\/\//i.test(url)) {
      try {
        const parsed = new URL(url);
        if (!parsed.username && !parsed.password && /(^|\.)(qpic\.cn|qlogo\.cn|qq\.com|discordapp\.com|discordapp\.net)$/i.test(parsed.hostname))
          return { label, url: parsed.href };
      } catch {
        // Keep the media label for unavailable platform links.
      }
    }
    return { label };
  });
}

let nextCleanup = 0;
// Store only bounded display labels anchored to the matching summary marker.
export type ButtonPreview = { offset: number; rows: string[][] };
function buttonPreviews(text: string, groups?: ButtonPreview[]) {
  if (!Array.isArray(groups)) return;
  const result: ButtonPreview[] = [];
  let next = 0;
  for (const group of groups.slice(0, 20)) {
    if (!Number.isInteger(group?.offset) || group.offset < next || !text.startsWith('[按钮]', group.offset)) continue;
    if (!Array.isArray(group.rows) || !group.rows.length || group.rows.length > 5 ||
        !group.rows.every(row => Array.isArray(row) && row.length && row.length <= 5 && row.every(label => typeof label === 'string'))) continue;
    result.push({ offset: group.offset, rows: group.rows.map(row => row.map(label => label.slice(0, 80))) });
    next = group.offset + '[按钮]'.length;
  }
  return result.length ? result : undefined;
}

export function recordChat(address: Address, event: Record<string, unknown>,
  delivery?: { transaction?: import('sequelize').Transaction; jobId: string },
  outgoing?: { receipts: string[]; existing: boolean; plugin?: string }, buttonGroups?: ButtonPreview[]) {
  const room = roomKey(address);
  const sender = String(event.UserId ?? '');
  const id = digest(room, sender, event.MessageId || randomUUID());
  const receipts = (outgoing?.receipts ?? []).map(value => digest(room, sender, value));
  const avatar = String(event.UserAvatar || '');
  const body = JSON.stringify({
    sender,
    platformId: outgoing ? (outgoing.receipts.length===1 ? outgoing.receipts[0] : undefined) : delivery || !event.MessageId ? undefined : String(event.MessageId),
    replyKey:event.ConsoleQuote,
    multi:event.ConsoleMulti===true,
    replyTo:event.ReplyId && String(event.ReplyId),
    sendJob: delivery?.jobId,
    plugin: outgoing?.plugin?.slice(0, 128),
    avatar: avatar.length < 1024 && /^https:\/\/(?:[a-z0-9-]+\.)*(?:qlogo\.cn|qpic\.cn|discordapp\.com|discordapp\.net)\//i.test(avatar) ? avatar : undefined,
    buttonGroups: buttonPreviews(String(event.MessageText || '').slice(0, 16000), buttonGroups),
    media: mediaItems(event),
    name: String(event.UserName || sender).slice(0, 256),
    text: String(event.MessageText || '').slice(0, 16000),
    mine: event.IsBot === true || sender === address.botId
  });
  const packet={address,room,sender,id,receipts,body,observed:Date.now(),stable:!!event.MessageId,mentioned:event.IsAtMe===true,bot:event.IsBot===true,outgoing};
  if(delivery) return insertPacket(packet,delivery);
  return write(async()=>{
    try {return await insertPacket(packet);}
    catch(error) {
      await failed(address,JSON.stringify(packet)).catch(()=>{});
      throw error;
    }
  });
}
type Packet={address:Address;room:string;sender:string;id:string;receipts:string[];body:string;observed:number;stable:boolean;mentioned:boolean;bot:boolean;outgoing?:{existing:boolean}};
export function replay(data:string) { return insertPacket(JSON.parse(data)); }
async function insertPacket(packet:Packet,delivery?:{transaction?:import('sequelize').Transaction;jobId:string}) {
  const {address,room,sender,id,receipts,body,stable,mentioned,bot,outgoing}=packet;
  const insert = async () => {
    const { chatMessages, chatIncoming, chatReceipts, chatRooms, db } = await sql();
    // Keep history cursors monotone even for a burst within one millisecond.
    const last = await chatMessages.max('at', { where: { room }, transaction: delivery?.transaction });
    const at = Math.max(Date.now(), Number(last || 0) + 1);
    if (!delivery && at >= nextCleanup) {
      await chatMessages.destroy({ where: { at: { [Op.lt]: at - retention() } } });
      await chatReceipts.destroy({ where: { at: { [Op.lt]: at - retention() } } });
      await chatIncoming.destroy({ where: { at: { [Op.lt]: at - retention() } } });
      await chatRooms.destroy({ where: { updated: { [Op.lt]: at - retention() } } });
      const { chatPreferences } = await sql();
      await chatPreferences.destroy({where:{updated:{[Op.lt]:Date.now()-30*86400000}}});

      const { chatReads, chatProfiles } = await sql();
      await chatReads.destroy({ where: { through: { [Op.lt]: at - retention() } } });
      await chatProfiles.destroy({ where: { until: { [Op.lt]: at } } });
      nextCleanup = at + 3600000;
    }
    const indexRoom = async (transaction: import('sequelize').Transaction) => {
      if(!delivery) await captured(address,stable || !!receipts.length,transaction);
      await chatRooms.upsert({ id:room, account:digest(address.platform,address.botId), updated:at,
        address: JSON.stringify(address) }, {transaction});
    };
    if (delivery) {
      await indexRoom(delivery.transaction!);
      await chatMessages.create({ id, room, at, body }, { transaction: delivery.transaction });
      return;
    }
    // Platform echoes can arrive on either side of the action callback. Never collapse
    // identical text: two identical sends with different receipts are distinct.
    const own = sender === address.botId;
    const keys = [...new Set(outgoing?.existing ? receipts : [id, ...receipts])];
    if (!keys.length) return false;
    if (own && stable) {
      const linked = await chatReceipts.findOne({ where: { id: keys }, attributes: ['id'] });
      if (linked && !outgoing) return false;
      if (linked || outgoing?.existing || await chatMessages.findOne({ where: { id: keys }, attributes: ['id'] })) {
        if (receipts.length) await db.transaction(async transaction => {
          await chatReceipts.bulkCreate(keys.map(key => ({ id: key, at })), { transaction, ignoreDuplicates: true });
          if (outgoing?.existing) {
            const prior=await chatMessages.findOne({where:{room,id},transaction});
            if(prior) {
              const saved=JSON.parse(String(prior.get('body')));
              if(saved.sendJob && !saved.multi && !saved.multiple) {
                if(receipts.length!==1 || saved.platformId && saved.platformId!==JSON.parse(body).platformId) {
                  saved.multiple=true;
                  delete saved.platformId;
                } else saved.platformId=JSON.parse(body).platformId;
                await prior.update({body:JSON.stringify(saved)},{transaction});
              }
            }
            await chatMessages.destroy({ where: { id: receipts, room }, transaction });
          }
        });
        return false;
      }
    } else if (await chatMessages.findByPk(id, { attributes: ['id'] })) return false;
    try {
      await db.transaction(async transaction => {
        await chatMessages.create({ id, room, at, body }, { transaction });
        await indexRoom(transaction);
        if (receipts.length > 1) {
          await chatReceipts.bulkCreate(keys.map(key => ({ id: key, at })), { transaction });
        }
        if (!bot && sender !== address.botId) {
          await chatIncoming.create({ id, room, at, mentioned: mentioned ? 1 : 0 }, { transaction });
        }
      });
      return true;
    } catch (error) {
      if (!(error instanceof Error && error.name === 'SequelizeUniqueConstraintError')) throw error;
      return false;
    }
  };
  return insert();
}

// Called only on an explicit jump when the quoted message is outside the loaded page.
export async function resolveOriginal(address:Address,key:string,authorize:()=>void) {
  const room=roomKey(address);
  const {chatMessages}=await sql();
  const since=Date.now()-retention();
  if(!/^\d{13}-[a-f0-9]{64}$/.test(key))return;
  const [at,id]=key.split('-');
  if(Number(at)<since)return;
  const current=await chatMessages.findOne({where:{id,room,at:Number(at)}});
  if(!current)return;
  const data=decode(current);
  if(!data.replyTo || data.recalled)return;
  const target=JSON.stringify({platformId:data.replyTo}).slice(1,-1);
  let before=Number(at);
  let prior='';
  for(;;) {
    authorize();
    const rows=await chatMessages.findAll({
      where:{room,at:{[Op.gte]:since},body:{[Op.like]:'%'+target+'%'},
        [Op.or]:[{at:{[Op.lt]:before}},...(prior?[{at:before,id:{[Op.lt]:prior}}]:[])]},
      order:[['at','DESC'],['id','DESC']],limit:25
    });
    for(const row of rows) {
      const message=decode(row);
      if(message.platformId===data.replyTo)return message.key;
      before=message.at;
      prior=String(row.get('id'));
    }
    if(rows.length<25)return;
  }
}

function decode(row: import('sequelize').Model) {
  return {
    ...JSON.parse(String(row.get('body'))),
    at: Number(row.get('at')),
    key: row.get('at') + '-' + row.get('id')
  };
}

// The host only exposes a rotating digest to delegated logins. Pair an additional
// authenticated session with a one-use secret. The secret never grants access to a room.
export async function readerIdentity(actor: { administrator: boolean; id: string }) {
  if (actor.administrator) return 'console:administrator';
  const { chatProfiles } = await sql();
  const profile = await chatProfiles.findByPk(digest('login', actor.id));
  if (profile && Number(profile.get('until')) > Date.now()) return String(profile.get('reader'));
  return 'session:' + actor.id;
}

export function pairReader(actor: { administrator: boolean; id: string; remainingMs: number },
  token: string, authorize: () => void) {
  return write(async () => {
    const { db, chatProfiles } = await sql();
    const sessionKey = digest('login', actor.id);
    const now = Date.now();
    authorize();
    if (!token) {
      const code = randomUUID();
      const reader = await readerIdentity(actor);
      authorize();
      await chatProfiles.create({ id: digest('link',code), reader, until: now + 300000 });
      return { code };
    }
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(token)) return;
    return db.transaction(async transaction => {
      const id = digest('link',token);
      const link = await chatProfiles.findByPk(id, { transaction });
      if (!link || Number(link.get('until')) <= Date.now()) return;
      const reader = String(link.get('reader'));
      if (reader === 'session:' + actor.id) return;
      authorize();
      const consumed = await chatProfiles.destroy({ where: { id, until: { [Op.gt]: Date.now() } }, transaction });
      if (!consumed) return;
      await chatProfiles.upsert({ id: sessionKey, reader, until: now + actor.remainingMs }, { transaction });
      authorize();
      return { paired: true };
    });
  });
}

export async function readThrough(address: Address, operator: string, key: string, authorize: () => void = () => {}) {
  if (!operator || !/^\d{13}-[a-f0-9]{64}$/.test(key)) throw Error('阅读位置无效');
  const room = roomKey(address);
  const id = digest(operator, room);
  const [time, messageId] = key.split('-');
  const through = Number(time);
  return write(async () => {
    const { chatMessages, chatReads } = await sql();
    if (through < Date.now() - retention()) return false;
    const message = await chatMessages.findOne({ attributes: ['id'], where: { room, id: messageId, at: through } });
    if (!message) return false;
    const prior = await chatReads.findByPk(id);
    authorize();
    if (prior && Number(prior.get('through')) >= through) return true;
    if (prior) await chatReads.update({ through }, { where: { id, through: { [Op.lt]: through } } });
    else await chatReads.create({ id, through });
    return true;
  });
}

// Messages archived before this index was installed have unknown read status.
async function unreadRooms(rooms: string[], operator: string, since: number) {
  const { chatReads, chatIncoming } = await sql();
  const marks = await chatReads.findAll({ where: { id: rooms.map(room => digest(operator, room)) } });
  const cursors = new Map(marks.map(row => [String(row.get('id')), Number(row.get('through'))]));
  const rows = await chatIncoming.findAll({
    attributes: ['room', [fn('COUNT', col('id')), 'unread'], [fn('SUM', col('mentioned')), 'mentions'], [fn('MIN', col('at')), 'firstAt']],
    where: { [Op.or]: rooms.map(room => ({ room, at: { [Op.gt]: Math.max(since - 1, cursors.get(digest(operator, room)) ?? 0) } })) },
    group: ['room']
  });
  const first = rows.length ? await chatIncoming.findAll({
    attributes: ['room', 'id', 'at'],
    where: { [Op.or]: rows.map(row => ({ room: row.get('room'), at: Number(row.get('firstAt')) })) }
  }) : [];
  const keys = new Map(first.map(row => [String(row.get('room')), row.get('at') + '-' + row.get('id')]));
  return new Map(rows.map(row => {
    const room = String(row.get('room'));
    return [room, { unread: Number(row.get('unread')), mentions: Number(row.get('mentions')), firstUnread: keys.get(room) }];
  }));
}

export async function previews(account: Pick<Address, 'platform' | 'botId'>, contacts: import('../../infrastructure/storage.js').Contact[], operator?: string) {
  const { chatMessages } = await sql();
  const since = Date.now() - retention();
  const rooms = new Map<string, (typeof contacts)[number]>();
  for (const row of contacts) {
    if (row.scope) rooms.set(roomKey({ ...account, id: row.id, scope: row.scope, destination: row.destination }), row);
  }
  if (!rooms.size) return [];
  // Select the last timestamp per conversation first, then break ties with the same ID order as history.
  const timestamps = await chatMessages.findAll({
    attributes: ['room', [fn('MAX', col('at')), 'latestAt']],
    where: { room: { [Op.in]: [...rooms.keys()] }, at: { [Op.gte]: since } },
    group: ['room']
  });
  if (!timestamps.length) return [];
  const rows = await chatMessages.findAll({
    where: { [Op.or]: timestamps.map(row => ({ room: String(row.get('room')), at: Number(row.get('latestAt')) })) },
    order: [['id', 'DESC']]
  });
  const counts = operator ? await unreadRooms([...rooms.keys()], operator, since) : undefined;
  const items = [];
  for (const latest of rows) {
    const id = String(latest.get('room'));
    const row = rooms.get(id);
    if (!row) continue;
    rooms.delete(id);
    const message = decode(latest);
    const text = message.text || message.media?.map((m: {label: string}) => '[' + m.label + ']').join('') || '[非文本消息]';
    items.push({
      id: row.id, scope: row.scope, destination: row.destination,
      preview: { ...(counts && (counts.get(id) ?? { unread: 0, mentions: 0 })), key: message.key, at: message.at, mine: message.mine, text: ((message.mine ? '我' : message.name) + '：' + text).slice(0, 120) }
    });
  }
  return items;
}

async function withDelivery(items: ReturnType<typeof decode>[]) {
  const ids = items.map(m => m.sendJob).filter(Boolean);
  if (!ids.length) return items;
  const { campaigns } = await sql();
  const rows = await campaigns.findAll({ attributes: ['id', 'payload'], where: { id: ids } });
  const receipts = new Map(rows.map(row => {
    const job = JSON.parse(String(row.get('payload'))) as import('./push.js').PushRecord;
    const item = job.items[0];
    return [String(row.get('id')), {
      requestId: job.requestId, revision: job.revision, state: item.state, error: item.error,
      waitingForBot: item.waitingForBot, confirmed: item.confirmed, total: item.total
    }];
  }));
  return items.map(({ sendJob, ...message }) => sendJob ? { ...message, delivery: receipts.get(sendJob) } : message);
}

export async function starredMessages(address:Address,keys:string[]) {
  const { chatMessages }=await sql();
  const ids=keys.slice(0,500).map(key=>key.split('-')[1]);
  if(!ids.length)return [];
  const rows=await chatMessages.findAll({where:{
    room:roomKey(address),id:ids,at:{[Op.gte]:Date.now()-retention()}
  },order:[['at','ASC'],['id','ASC']]});
  return withDelivery(rows.map(decode));
}

export async function history(address: Address, before: string, query = '', sender = '', around = '', direction = '', category = '', after = '') {
  const { chatMessages } = await sql();
  const room = roomKey(address);
  const since = Date.now() - retention();
  if (after) {
    const [time, id] = after.split('-');
    const at = Number(time);
    const rows = await chatMessages.findAll({
      where: {
        room, at: { [Op.gte]: since },
        [Op.or]: [{ at: { [Op.gt]: at } }, { at, id: { [Op.gt]: id } }]
      },
      order: [['at', 'ASC'], ['id', 'ASC']],
      limit: 51
    });
    const items = await withDelivery(rows.slice(0, 50).map(decode));
    return { items, more: false, cursor: '', newer: rows.length > 50 };
  }
  const needle = query.toLowerCase();
  const matches = [];
  let cursor = before;
  let hasNewer = false;
  if (around && !before) {
    const [time,id] = around.split('-');
    const at = Number(time);
    const newer = await chatMessages.findAll({
      attributes: ['at','id'],
      where: {room, [Op.or]: [{at:{[Op.gt]:at}}, {at,id:{[Op.gt]:id}}]},
      order: [['at','ASC'],['id','ASC']],
      limit: 21
    });
    hasNewer = newer.length === 21;
    if (hasNewer) cursor = newer[20].get('at') + '-' + newer[20].get('id');
  }
  // Bound work for sparse searches. The cursor also advances over non-matching messages.
  for (let batch = 0; batch < 6; batch++) {
    const [time, id] = cursor.split('-');
    const rows = await chatMessages.findAll({
      where: {
        room,
        at: { [Op.gte]: since },
        ...(cursor ? { [Op.or]: [{ at: { [Op.lt]: Number(time) } }, { at: Number(time), id: { [Op.lt]: id } }] } : {})
      },
      order: [['at', 'DESC'], ['id', 'DESC']],
      limit: 51
    });
    let scanned = 0;
    for (const row of rows.slice(0, 50)) {
      scanned++;
      const message = decode(row);
      cursor = message.key;
      if (direction && message.mine !== (direction==='mine')) continue;
      if (category) {
        const has=(...types:string[])=>message.media?.some((item:{label:string})=>types.includes(item.label));
        if (category==='图片/视频' && !has('图片','视频','动图')) continue;
        if (category==='表情' && !has('表情','动图') && !/\p{Extended_Pictographic}/u.test(message.text)) continue;
        if (category==='链接' && !/https?:\/\//i.test(message.text)) continue;
        if ((category==='文件'||category==='语音') && !has(category)) continue;
      }
      if (sender && message.sender !== sender) continue;
      if (needle && ![message.text, message.name, message.sender].some(value => String(value).toLowerCase().includes(needle))) continue;
      matches.push(message);
      if (matches.length === 50) break;
    }
    const more = rows.length > scanned;
    if (!more || matches.length === 50 || batch === 5) return { ...(around && { newer: hasNewer }), more, cursor, items: await withDelivery(matches.reverse()) };
  }
  return { more: false, cursor, items: await withDelivery(matches.reverse()) };
}
