import { Loading } from '@/components/ui/skeleton';
import { viewRead } from '@/api/viewReads';
import { Avatar } from '@/components/ui/avatar';
import { admin } from '@/api/console';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useEffect, useState } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import type { ReplyBlock } from '@/api/console';
import { ConsoleContext, Dialog, useConsole } from './shared';
import { useChanged } from './drafts';
import { BlockList } from './BlockList';
import { problem } from './FormatFields';
import type { Samples } from './CanvasPreview';

type Props = {
  initialPaste?: boolean;
  reuseText?: string;
  initialBlocks?: ReplyBlock[];
  bot: { Platform: string; BotId: string };
  target: { id: string; name: string; destination?: import('alemonjs').SocialDestination };
  privateChat: boolean;
  members?: import('./Markdown').MemberSource;
  busy: boolean;
  message: string;
  denied?: boolean;
  close: () => void;
  direct?: boolean;
  audience?: { adjust: () => void; scopeLabel: string; label: string; partial: boolean; updatedAt: number };
  batch?: { id: string; name: string }[];
  send: (blocks: ReplyBlock[], route?: Record<string, unknown>) => Promise<void>;
};
export default function DirectMessage({ reuseText, initialPaste, initialBlocks, audience, batch, direct, bot, target, privateChat, members, busy, message, denied, close, send }: Props) {
  const context = useConsole();
  const [recipientQuery, setRecipientQuery] = useState('');
  const term = recipientQuery.trim().toLowerCase();
  const matches = batch?.filter(row => row.name.toLowerCase().includes(term) || row.id.includes(term)) ?? [];
  const [blocks, set] = useState<ReplyBlock[]>(initialBlocks ?? []);
  const variables = [
    { key: 'platform', title: '平台', example: bot.Platform },
    { key: 'bot.id', title: '机器人 ID', example: bot.BotId },
    { key: 'target.id', title: '目标 ID', example: target.id }
  ];
  const [values, sample] = useState<Samples>(() => Object.fromEntries(variables.map(v => [v.key, v.example])));
  const guard = useChanged(blocks);

  const server = !privateChat && ['discord', 'kook', 'qq-bot'].includes(bot.Platform) && !direct;
  const room = !privateChat && bot.Platform === 'heybox';
  const stream = !privateChat && bot.Platform === 'zulip';
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [channel, choose] = useState('');
  const [status, report] = useState('正在读取文字频道…');
  const saved = target.destination;
  const [extra, change] = useState((room ? saved?.guildId : stream ? saved?.topic : undefined) ?? '');
  useEffect(() => {
    if (!server) return;
    let live = true;
    admin<{ id: string; name: string }[]>(context.sessionId, 'social', '', {
      op: 'channels',
      bot: JSON.stringify([bot.Platform, bot.BotId]),
      group: target.id
    })
      .then(rows => {
        if (!live) return;
        setChannels(rows);
        report(rows.length ? '请选择文字频道' : '未找到可发送的文字频道');
      })
      .catch(() => {
        if (live) report('读取失败，请检查权限或在群聊管理中按频道 ID 发送');
      });
    return () => {
      live = false;
    };
  }, [server, bot.Platform, bot.BotId, target.id, context.sessionId]);
  const route =
    saved?.scope === 'direct'
      ? { directSession: true }
      : saved?.scope === 'channel' && !room
      ? { channel: true, guildId: saved.guildId }
      : server
      ? { channel: true, group: channel, guildId: target.id }
      : room
      ? { channel: true, group: direct ? target.id : extra.trim(), guildId: direct ? extra.trim() : target.id }
      : stream && extra.trim()
      ? { topic: extra.trim() }
      : direct && !privateChat && ['kook', 'discord'].includes(bot.Platform)
      ? { channel: true }
      : undefined;
  const scope = saved?.scope === 'direct' ? 'direct' : privateChat ? 'user' : route?.channel ? 'channel' : 'group';
  const formatRead = viewRead(context.sessionId, ['push-formats', bot.Platform, bot.BotId, scope], () =>
    admin<import('alemonjs').PushFormats>(context.sessionId, 'push', '', {
      method: 'getPushCapabilities',
      input: { platform: bot.Platform, botId: bot.BotId, scope }
    }), 5000);
  const cachedFormats = formatRead.cached();
  const [formats, setFormats] = useState(cachedFormats?.supported ? cachedFormats : undefined);
  const [fault, setFault] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    setFormats(!attempt && cachedFormats?.supported ? cachedFormats : undefined);
    setFault('');
    formatRead.load(attempt > 0)
      .then(f => {
        if (live) {
          if (f?.supported) setFormats(f);
          else setFault('该账号不支持此推送目标');
        }
      })
      .catch(e => {
        if (live) setFault(String(e));
      });
    return () => {
      live = false;
    };
  }, [context.sessionId, bot.Platform, bot.BotId, scope, attempt]);
  const title = privateChat ? '发送私信' : '发送群消息';
  const destinationType = scope === 'direct' ? '频道私信' : scope === 'channel' ? '文字频道'
    : privateChat ? '用户私信' : stream ? '订阅流' : '群聊';
  const locked = busy || context.busy;
  const [when, setWhen] = useState(''),
    [retries, setRetries] = useState(0);
  const [requestId] = useState(() => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'));
  const scheduleAt = when ? new Date(when).getTime() : 0;
  const invalidTime = !!when && (!Number.isFinite(scheduleAt) || scheduleAt <= Date.now());
  const targets = audience
    ? undefined
    : batch?.map(row => ({
        scope: privateChat ? 'user' : route?.channel ? 'channel' : 'group',
        id: row.id,
        topic: route?.topic,
        guildId: route?.guildId
      }));

  return (
    <ConsoleContext.Provider value={{ ...context, state: { ...context.state, variables } }}>
      <Dialog title={title} close={guard(() => !locked && close())}>
        <h3>发送对象</h3>
        <div className="delivery-target">
          {(batch || [target]).slice(0,5).map(row=><div key={row.id} className="target-row">
            <Avatar name={row.name||row.id} groupId={row.id}/>
            <b>{row.name||row.id}</b>{row.name && row.name !== row.id && <small>ID {row.id}</small>}
          </div>)}
          {batch && batch.length>5 && <small>另有 {batch.length-5} 个目标，请展开名单核对</small>}
        </div>
        <fieldset className='saving-fields contents' disabled={locked}>
          {server && (
            <label>
              文字频道
              <NativeSelect aria-label='文字频道' value={channel} onChange={e => choose(e.currentTarget.value)}>
                <option value=''>{status}</option>
                {channels.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.id}
                  </option>
                ))}
              </NativeSelect>
            </label>
          )}
          {(room || stream) && (
            <label>
              {stream ? '话题（留空使用适配器默认值）' : direct ? '所属房间 ID' : '文字频道 ID'}
              <Input value={extra} maxLength={256} onInput={e => change(e.currentTarget.value)} />
            </label>
          )}
          {audience && batch && (
            <p role='note'>
              {audience.scopeLabel || '全部本地' + audience.label} · {batch.length} 个目标 · {Math.ceil(batch.length / 100)} 批 · 名单更新于{' '}
              {new Date(audience.updatedAt).toLocaleString()}。{audience.partial ? '本地名单可能含历史或人工条目，请核对。' : ''}
              提交后固定名单。
              <Button variant='outline' size='sm' onClick={audience.adjust}>
                调整范围与排除
              </Button>
            </p>
          )}
          {batch && (
            <details>
              <summary>核对推送对象（{batch.length}）</summary>
              <label className='block my-2'>
                查找收件人
                <Input type='search' placeholder='输入名称或 ID 核对' value={recipientQuery} onInput={e => setRecipientQuery(e.currentTarget.value)} />
              </label>
              <p role='status'>匹配 {matches.length} 个，发送范围仍为 {batch.length} 个</p>
              <div className='max-h-44 overflow-auto break-all' tabIndex={0} aria-label='收件人名单' role='region'>
                {matches.map(x => (
                  <p key={x.id}>
                    {x.name} · {x.id}
                  </p>
                ))}
              </div>
            </details>
          )}
          <h3>消息内容</h3>
          <div className='message-settings'>
            <div className='stack'>
              {!formats ? (
                fault ? <p role='alert'>
                  {fault} <Button onClick={() => retry(x => x + 1)}>重新查询</Button>
                </p> : <Loading variant="messages">正在查询推送能力…</Loading>
              ) : (
                <>
                  <small className='block mb-2 push-limits' role='note'>
                    {[
                      formats.image === 'https' ? '仅支持 HTTPS 图片' : formats.image === 'native' ? '支持图片和设计图' : '图片请改用链接',
                      formats.markdown === 'rich' ? '支持原生图文' : '图文按平台格式转换',
                      formats.buttons === 'none'
                        ? '不支持交互按钮'
                        : formats.buttons === 'command'
                        ? '仅支持指令按钮'
                        : '支持指令和链接按钮',
                      formats.placement === 'separate' ? '按钮单独发送' : '',
                      formats.maxButtons ? '每条最多 ' + formats.maxButtons + ' 个按钮' : '',
                      formats.callbackBytes ? '指令最多 ' + formats.callbackBytes + ' 字节' : '',
                      formats.mixed === 'separate' ? '图片和文字分开发送' : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  <BlockList reuseText={reuseText} initialPaste={initialPaste}
                    formats={formats}
                    members={members}
                    values={values}
                    blocks={blocks}
                    setBlocks={set}
                    sample={sample}
                    timer
                    privateChat={privateChat}
                  />
                </>
              )}
            </div>
          </div>
          <h3>发送设置</h3>
          <div className="delivery-options">
            <div>发送账号<b>{bot.Platform} · {bot.BotId}</b></div>
            <label>
              <span>发送时间（本地）<small>{when?'定时发送':'立即发送'}</small></span>
              <Input type='datetime-local' value={when} onInput={e => setWhen(e.currentTarget.value)} />
            </label>
            {when && (
              <Button variant='outline' onClick={() => setWhen('')}>
                改为立即发送
              </Button>
            )}
            <label>
              发送前失败重试
              <NativeSelect aria-label='发送前失败重试' value={retries} onChange={e => setRetries(Number(e.currentTarget.value))}>
                {[0, 1, 2, 3, 4, 5].map(n => (
                  <option value={n}>{n ? n + ' 次' : '不自动重试'}</option>
                ))}
              </NativeSelect>
            </label>
          </div>
          {invalidTime && <p className='warn'>请选择未来的时间</p>}
          <small>消息将按目标逐个发送。平台按钮与图文展示取决于适配器，回执不明时需人工核实。</small>
          {message && (
            <p role='alert' className='warn'>
              {message}
            </p>
          )}
          <div className='row footer saveBar'>
            <small className='min-w-0 break-all'>
              {destinationType} · {batch ? batch.length + ' 个目标' : route?.group || target.id}
              {route?.guildId && ' · 所属服务器 ' + route.guildId}
              {route?.topic && ' · 话题 ' + route.topic}
              <br />
              {when ? '计划于 ' + new Date(scheduleAt).toLocaleString() : '确认后立即发送'}</small>
            <Button
              variant='default'
              disabled={
                denied ||
                !formats ||
                locked ||
                invalidTime ||
                (server && !channel) ||
                (room && !extra.trim()) ||
                !blocks.length ||
                blocks.some(problem)
              }
              onClick={() => {
                if (!when || scheduleAt > Date.now()) void send(blocks, { ...route, requestId, scheduleAt, maxRetries: retries, targets });
              }}
            >
              {busy
                ? '提交中…'
                : audience
                ? audience.scopeLabel
                  ? '核对定向推送'
                  : '核对全量推送'
                : when
                ? '确认定时推送'
                : batch
                ? '确认批量推送'
                : '确认' + title}
            </Button>
          </div>
        </fieldset>
      </Dialog>
    </ConsoleContext.Provider>
  );
}
