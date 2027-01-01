import { randomUUID, createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { assetPattern, check, home, ConsoleError } from 'alemonjs/panel';
import { Op, QueryTypes, type Model, type ModelStatic, type Transaction } from 'sequelize';
import { sql, write } from '../infrastructure/sql.js';
import { config, historyDays } from './config.js';

const day = 86400000;
const lifetime = 5 * 60000;
const labels = {
  chat: '聊天记录',
  jobs: '推送任务与草稿',
  contacts: '通讯录与同步',
  workflows: '工作流执行记录',
  stats: '统计与活跃度',
  other: '其他插件数据',
  assets: '图片素材',
  trash: '素材回收站'
};
type Kind = keyof typeof labels;
type Action = 'chat' | 'workflows' | 'assets' | 'trash' | 'restore';
type Pool = Awaited<ReturnType<typeof sql>>;
type Table = ModelStatic<Model>;
type Plan = { policy:number; action: Action; token: string; expires: number; cutoff: number; days: number; rows: number; bytes: number; linked: number; fingerprint: string; session: string; database: string };
const plans = new Map<string, Plan>();
const groups: Record<string, Kind> = Object.fromEntries(Object.entries({
  chat: 'chatMessages chatIncoming chatReceipts chatPreferences chatReads chatRooms chatHealth chatProfiles',
  jobs: 'campaigns pushes pushSettings',
  contacts: 'sets entries syncStates recentReceipts socialRequests reportRuns notificationJobs syncRecords syncDetails contactJobs contactImports',
  workflows: 'flowRuns',
  stats: 'activity messageStats interactionDays interactionUsers interactionHours interactionSeen groupReportRuns speakers'
}).flatMap(([name, keys]) => keys.split(' ').map(key=>[key,name as Kind])));

function tables(pool: Pool) {
  return Object.entries(pool).flatMap(([key, table]) => {
    if (key === 'db' || typeof table !== 'function' || !('rawAttributes' in table)) return [];
    return [{ key, table: table as Table }];
  });
}

function payloads(table: Table) {
  return Object.entries(table.rawAttributes).filter(([, field])=>['TEXT','JSON','JSONB'].includes((field.type as {key?:string}).key || '') || ((field.type as {key?:string}).key === 'STRING' && ((field.type as unknown as {options?:{length?:number}}).options?.length ?? 256) >= 68)).map(([key])=>key);
}

// Measure the encoded payload, not every page of a shared host database.
async function measure(pool: Pool, table: Table, where: string = '', cutoff = 0, transaction?: Transaction) {
  const { db } = pool;
  const qi = db.getQueryInterface();
  const bytes = Object.keys(table.rawAttributes).map(key => {
    const field = table.rawAttributes[key].type as {key?:string};
    if (field.key === 'BIGINT' || field.key === 'DATE') return '8';
    if (field.key === 'INTEGER') return '4';
    if (field.key === 'BOOLEAN') return '1';
    const column = qi.quoteIdentifier(key);
    return db.getDialect() === 'sqlite'
      ? 'length(CAST(' + column + ' AS BLOB))'
      : 'OCTET_LENGTH(' + (db.getDialect() === 'postgres' ? column + '::text' : column) + ')';
  }).map(x => 'COALESCE(' + x + ',0)').join('+') || '0';
  const condition = where ? ' WHERE ' + qi.quoteIdentifier(where) + ' < :cutoff' : '';
  const [r] = await db.query<{ total: number; volume: number }>(
    'SELECT COUNT(*) AS total, SUM(' + bytes + ') AS volume FROM ' + qi.quoteIdentifier(table.tableName) + condition,
    { type: QueryTypes.SELECT, replacements: { cutoff }, transaction }
  );
  return { rows: Number(r.total), bytes: Number(r.volume || 0) };
}
const folders = {assets:'assets',trash:'console-recycle'};
function inventory(key: keyof typeof folders) {
  const root = home();
  const dir = join(root, folders[key]);
  const parent = lstatSync(root, {throwIfNoEntry:false});
  check(!parent || parent.isDirectory(), '运营目录异常，请检查文件权限和符号链接',409);
  const folder = lstatSync(dir,{throwIfNoEntry:false});
  check(!folder || folder.isDirectory(),'素材目录异常，已停止操作',409);
  const files = new Map<string, { bytes:number; changed:number; ino:number }>();
  if (folder) for(const id of readdirSync(dir)) {
    if(!assetPattern.test(id)) continue;
    const stat=lstatSync(join(dir,id),{throwIfNoEntry:false});
    if(stat?.isFile() && stat.nlink===1) files.set(id,{bytes:stat.size,changed:stat.ctimeMs,ino:stat.ino});
  }
  return {dir,files,rows:files.size,bytes:[...files.values()].reduce((n,v)=>n+v.bytes,0)};
}

function overviewRow(kind:Kind){
  return {kind,label:labels[kind],rows:0,bytes:0};
}
async function overview(pool:Pool) {
  const base = ['chat','jobs','contacts','workflows','stats','other'] as const;
  const rows = base.map(overviewRow);
  for(const {key,table} of tables(pool)) {
    const row=rows.find(r=>r.kind===(groups[key]??'other'))!;
    const info=await measure(pool,table);
    row.bytes+=info.bytes;
    row.rows+=info.rows;
  }
  const assets=inventory('assets'), trash=inventory('trash');
  let files=0;
  const root=resolve('data/alemonjs-console/console.sqlite');
  if(pool.owned) for(const ext of ['','-wal','-shm','-journal']){
    const info=lstatSync(root+ext,{throwIfNoEntry:false});
    if(info?.isFile()) files+=info.size;
  }
  return {
    database:pool.instance || '本地 SQLite', owned:pool.owned, fileBytes:pool.owned?files:null,
    pendingSwitch:(config().database?.trim()||'')!==(pool.instance||''),
    chatDays:historyDays('chatDays'),workflowDays:historyDays('workflowDays'),
    rows:[...rows,{...overviewRow('assets'),rows:assets.rows,bytes:assets.bytes},{...overviewRow('trash'),rows:trash.rows,bytes:trash.bytes}],
    measured:Date.now()
  };
}

const reference=/[a-f0-9]{64}\.(?:png|jpg|gif|webp)/g;
function scan(value:string, ids:Set<string>) {
  for (const match of value.matchAll(reference)) ids.delete(match[0]);
}
// A missing or unreadable reference source must never make an asset eligible for removal.
function inspectFiles(root:string, ids:Set<string>) {
  const base=lstatSync(root,{throwIfNoEntry:false});
  if(!base)return;
  check(base.isDirectory(),'配置目录异常，已停止清理',409);
  for(const entry of readdirSync(root,{withFileTypes:true})){
    const file=join(root,entry.name);
    check(!entry.isSymbolicLink(),'发现链接，请检查素材和配置目录',409);
    if(entry.isDirectory()){
      if(root===home() && ['assets','console-recycle','hooks'].includes(entry.name)) continue;
      inspectFiles(file,ids);
    }else if(/\.(json|ya?ml)$/i.test(entry.name)){
      check(entry.isFile() && lstatSync(file).size<=32*1024*1024,'配置文件过大或异常，无法核对引用',409);
      const raw=readFileSync(file,'utf8');
      if(/\.json$/i.test(entry.name)){
        try{scan(JSON.stringify(JSON.parse(raw)),ids);}
        catch{throw new ConsoleError('配置文件解析失败，已停止素材清理',409);}
      }else scan(raw,ids);
    }
  }
}

async function unused(pool:Pool,ids:Set<string>){
  for(const {table} of tables(pool)){
    if(!ids.size)break;
    const fields=payloads(table);
    if(!fields.length)continue;
    // Scan one bounded page at a time, including pending jobs, drafts, notices and chat attachments.
    const order=table.primaryKeyAttributes.map(k=>[k,'ASC'] as [string,string]);
    check(order.length,'数据表缺少主键，无法确认素材引用',409);
    for(let offset=0;ids.size;offset+=100){
      const rows=await table.findAll({attributes:fields,order,limit:100,offset,raw:true}) as unknown as Record<string,unknown>[];
      for(const row of rows) for(const value of Object.values(row)){
        if(typeof value==='string') scan(value,ids);
        else if(value) scan(JSON.stringify(value),ids);
      }
      if(rows.length<100)break;
    }
  }
}

function historyTables(pool: Pool, action: Action) {
  return action==='chat'
    ? [[pool.chatMessages,'at'],[pool.chatIncoming,'at'],[pool.chatReceipts,'at']] as const
    : [[pool.flowRuns,'started']] as const;
}
async function historyPlan(pool:Pool, action:Action, cutoff:number, transaction?:Transaction){
  let rows=0,linked=0,bytes=0;
  const digest=createHash('sha256');
  for(const [table,column] of historyTables(pool,action)){
    const report=await measure(pool,table,column,cutoff,transaction);
    // Expired records are immutable. Bind the preview to their exact identities,
    // even when a replacement record has the same payload length and timestamp.
    const qi=pool.db.getQueryInterface();
    const key=qi.quoteIdentifier('id');
    const time=qi.quoteIdentifier(column);
    const source=qi.quoteIdentifier(table.tableName);
    let last:string|undefined;
    while(report.rows){
      const page: {entry:string; stamp:string}[]=await pool.db.query(
        'SELECT '+key+' AS entry, '+time+' AS stamp FROM '+source+' WHERE '+time+' < :cutoff'+
        (last===undefined?'':' AND '+key+' > :last')+' ORDER BY '+key+' LIMIT 1000',
        {type:QueryTypes.SELECT,replacements:{cutoff,last:last??''},transaction});
      for(const record of page) digest.update(JSON.stringify([record.entry,String(record.stamp)]));
      if(page.length<1000)break;
      last=page[page.length-1].entry;
    }
    if(table===pool.chatMessages || table===pool.flowRuns) rows=report.rows;
    else linked+=report.rows;
    bytes+=report.bytes;
    digest.update(JSON.stringify(report));
  }
  return { rows,linked,bytes,fingerprint:digest.digest('hex') };
}

async function assetPlan(pool:Pool, action:Action, cutoff:number) {
  const source=inventory(action==='assets'?'assets':'trash');
  const ids=new Set(source.files.keys());
  if (action!=='trash') {
    // A user may have re-uploaded the image after it was recycled.
    for (const id of inventory(action==='assets'?'trash':'assets').files.keys()) ids.delete(id);
  }
  if(action!=='restore' && ids.size) {
    check(!config().legacyRoot?.trim(),'配置了外部旧插件目录，无法完整核对素材引用',409);
    await unused(pool,ids);
    inspectFiles(home(),ids);
    scan(JSON.stringify(config()),ids);
  }
  const linked=source.rows-ids.size;
  let bytes=0;
  const digest=createHash('sha256');
  const candidates:string[]=[];
  for(const id of [...ids].sort()){
    const file=source.files.get(id)!;
    if(action==='trash' && file.changed>=cutoff) continue;
    candidates.push(id);
    bytes+=file.bytes;
    digest.update(JSON.stringify([id,file]));
  }
  return { rows:candidates.length,bytes,linked,fingerprint:digest.digest('hex'),candidates,dir:source.dir };
}

function applyAssets(plan:Plan,current:Awaited<ReturnType<typeof assetPlan>>){
  const {dir,candidates}=current;
  const next=inventory(plan.action==='assets'?'trash':'assets');
  const paths=candidates.map(id=>({from:join(dir,id),to:join(next.dir,id)}));
  if(plan.action==='trash'){
    for(const {from} of paths) unlinkSync(from);
    return;
  }
  check(paths.every(({to})=>!lstatSync(to,{throwIfNoEntry:false})),'发现同名素材，请重新预览',409);
  mkdirSync(next.dir,{recursive:true,mode:0o700});
  const moved:typeof paths=[];
  try{
    for(const pair of paths){
      renameSync(pair.from,pair.to);
      moved.push(pair);
    }
  }catch(error){
    for(const {from,to} of moved.reverse()) if(!lstatSync(from,{throwIfNoEntry:false}))renameSync(to,from);
    throw error;
  }
}

const expiry=(action:Action)=> action==='chat'?historyDays('chatDays'):action==='workflows'?historyDays('workflowDays'):action==='trash'?7:0;

export type StorageOverview = Awaited<ReturnType<typeof overview>>;
export type StoragePreview = Pick<Plan,'action'|'token'|'expires'|'cutoff'|'days'|'rows'|'bytes'|'linked'>;
export async function manageStorage(input:Record<string,unknown>,session:string,authorize:()=>void){
  const pool=await sql();
  const {op,action,token}=input;
  const identity=createHash('sha256').update(session).digest('hex');
  if(op==='overview')return overview(pool);
  check(op==='preview'||op==='apply','无效的存储操作');
  const database=pool.instance||'';
  check(database===(config().database?.trim()||''),'数据库切换待重启，请重启后再操作',409);
  const now=Date.now();
  for(const [key,plan] of plans) if(plan.expires<=now) plans.delete(key);
  if(op==='preview'){
    check(action==='chat'||action==='workflows'||action==='assets'||action==='trash'||action==='restore','请选择清理范围');
    const policy=expiry(action);
    const days=input.days??policy;
    check(typeof days==='number' && (days===policy || ((action==='chat'||action==='workflows')&&Number.isInteger(days)&&days>=1&&days<=3650)),'预览天数无效');
    const cutoff=now-days*day;
    const info= action==='chat'||action==='workflows' ? await historyPlan(pool,action,cutoff) : await assetPlan(pool,action,cutoff);
    authorize();
    const ticket=randomUUID();
    const plan:Plan={policy,action:action as Action,token:ticket,expires:now+lifetime,cutoff,days,session:identity,database,rows:info.rows,bytes:info.bytes,linked:info.linked,fingerprint:info.fingerprint};
    if(plans.size>=128) plans.delete(plans.keys().next().value!);
    plans.set(ticket,plan);
    return {action,token:ticket,expires:plan.expires,cutoff,days,rows:info.rows,bytes:info.bytes,linked:info.linked};
  }
  check(typeof token==='string' && input.confirm===true,'请先预览并确认',400);
  const plan=plans.get(token);
  check(plan && plan.session===identity && plan.action===action && plan.database===database && plan.rows>0,'清理预览无效，请重新预览',409);
  plans.delete(token);
  const verify=(result:{fingerprint:string})=>{
    authorize();
    check(plan.expires>Date.now() && expiry(plan.action)===plan.policy && (config().database?.trim()||'')===database &&
      plan.fingerprint===result.fingerprint,'数据或规则已变化，请重新预览',409);
  };
  await write(async()=>{
    if(plan.action==='chat'||plan.action==='workflows'){
      await pool.db.transaction(async transaction=>{
        const current=await historyPlan(pool,plan.action,plan.cutoff,transaction);
        verify(current);
        for(const [table,column] of historyTables(pool,plan.action)){
          await table.destroy({where:{[column]:{[Op.lt]:plan.cutoff}},transaction});
        }
        authorize();
      });
    }else{
      const current=await assetPlan(pool,plan.action,plan.cutoff);
      verify(current);
      applyAssets(plan,current);
    }
  });
  return {action,rows:plan.rows,bytes:plan.bytes};
}
