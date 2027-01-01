import { Loading } from '@/components/ui/skeleton';
import { viewRead } from '@/api/viewReads';
import { Avatar } from '@/components/ui/avatar';
import { admin } from '@/api/console';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useEffect, useState, useLayoutEffect } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import type { ReplyBlock } from '@/api/console';
import { ConsoleContext, Dialog, useConsole } from './shared';
import { useDraft, useChanged } from './drafts';
import { BlockList } from './BlockList';
import { problem } from './FormatFields';
import type { Samples } from './CanvasPreview';

import { useTask } from './PushTask';
import { splitBubbles } from '@/contracts/bubbles';
import { summary } from './FormatFields';
import { ImagePreview } from './ImageFields';
import { ArrowLeft, Clock3 } from 'lucide-preact';

export type PushDraft = {
  name?: string;
  days?: number;
  times?: number;
  blocks: ReplyBlock[];
  when: string;
  retries: number;
  requestId: string;
  extra: string;
  channel: string;
};
function ComposerPage({ title, close, children }: Parameters<typeof Dialog>[0]) {
  return (
    <section aria-label={title} className='push-compose'>
      <button className='push-back' aria-label='返回选择对象' title='返回选择对象' onClick={close}>
        <ArrowLeft size={18} />
      </button>
      {children}
    </section>
  );
}
type Props = {
  inline?: boolean;
  adjustTargets?: (draft: PushDraft) => void;
  persist?: (body: PushDraft) => Promise<void>;
  draft?: PushDraft;
  saveDraft?: (draft: PushDraft) => void;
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
export default function DirectMessage({
  inline,
  adjustTargets,
  persist,
  draft,
  saveDraft,
  reuseText,
  initialPaste,
  initialBlocks,
  audience,
  batch,
  direct,
  bot,
  target,
  privateChat,
  members,
  busy,
  message,
  denied,
  close,
  send
}: Props) {
  const Container = inline ? ComposerPage : Dialog;
  const context = useConsole();
  const task = useTask();
  const [name, rename] = useState(draft?.name ?? '');
  const [days, repeat] = useState(draft?.days ?? 0);
  const [times, count] = useState(draft?.times ?? 4);
  const [recipientQuery, setRecipientQuery] = useState('');
  const term = recipientQuery.trim().toLowerCase();
  const matches = batch?.filter(row => row.name.toLowerCase().includes(term) || row.id.includes(term)) ?? [];
  const [blocks, set] = useState<ReplyBlock[]>(draft?.blocks ?? initialBlocks ?? []);
  const variables = [
    { key: 'platform', title: '平台', example: bot.Platform },
    { key: 'bot.id', title: '机器人 ID', example: bot.BotId },
    { key: 'target.id', title: '目标 ID', example: target.id }
  ];
  const [values, sample] = useState<Samples>(() => Object.fromEntries(variables.map(v => [v.key, v.example])));
  const guard = useChanged(inline ? undefined : blocks);

  const server = !privateChat && ['discord', 'kook', 'qq-bot'].includes(bot.Platform) && !direct;
  const room = !privateChat && bot.Platform === 'heybox';
  const stream = !privateChat && bot.Platform === 'zulip';
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [channel, choose] = useState(draft?.channel ?? '');
  const [status, report] = useState('正在读取文字频道…');
  const saved = target.destination;
  const [extra, change] = useState(draft?.extra ?? (room ? saved?.guildId : stream ? saved?.topic : undefined) ?? '');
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
  const formatRead = viewRead(
    context.sessionId,
    ['push-formats', bot.Platform, bot.BotId, scope],
    () =>
      admin<import('alemonjs').PushFormats>(context.sessionId, 'push', '', {
        method: 'getPushCapabilities',
        input: { platform: bot.Platform, botId: bot.BotId, scope }
      }),
    5000
  );
  const cachedFormats = formatRead.cached();
  const [formats, setFormats] = useState(cachedFormats?.supported ? cachedFormats : undefined);
  const [fault, setFault] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    setFormats(!attempt && cachedFormats?.supported ? cachedFormats : undefined);
    setFault('');
    formatRead
      .load(attempt > 0)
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
  const acknowledged = inline && !denied && /^(平台已确认发送|已加入推送队列|已创建定时推送)/.test(message);
  const title = privateChat ? '发送私信' : '发送群消息';
  const destinationType = scope === 'direct' ? '频道私信' : scope === 'channel' ? '文字频道' : privateChat ? '用户私信' : stream ? '订阅流' : '群聊';
  const locked = busy || context.busy || !!task?.saving;
  const [when, setWhen] = useState(draft?.when ?? ''),
    [retries, setRetries] = useState(draft?.retries ?? 0);
  const [requestId] = useState(() => draft?.requestId ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'));
  const content = { blocks, when, retries, requestId, extra, channel, name, days, times };
  const isSaved =
    task?.saved &&
    task.saved.value.bot === JSON.stringify([bot.Platform, String(bot.BotId)]) &&
    JSON.stringify(task.saved.value.content) === JSON.stringify(content);
  useLayoutEffect(() => {
    saveDraft?.(content);
  }, [blocks, when, retries, extra, channel, requestId, name, days, times]);
  const [options, setOptions] = useState(false);
  const inlineGuard = useDraft(!!inline && !isSaved && (!!blocks.length || !!when || !!name));
  const scheduleAt = when ? new Date(when).getTime() : 0;
  const invalidRepeat = !!days && (!when || !Number.isInteger(times) || times < 2 || times > 52);
  const invalidTime = !!when && (!Number.isFinite(scheduleAt) || scheduleAt <= Date.now());
  const targets = audience
    ? undefined
    : batch?.map(row => ({
        scope: privateChat ? 'user' : route?.channel ? 'channel' : 'group',
        id: row.id,
        topic: route?.topic,
        guildId: route?.guildId
      }));

  const checkList = batch && (
    <details className='check-list'>
      <summary>核对推送对象（{batch.length}）</summary>
      <label className='block my-2'>
        查找收件人
        <Input type='search' placeholder='输入名称或 ID 核对' value={recipientQuery} onInput={e => setRecipientQuery(e.currentTarget.value)} />
      </label>
      <p role='status'>
        匹配 {matches.length} 个，发送范围仍为 {batch.length} 个
      </p>
      <div className='max-h-44 overflow-auto break-all' tabIndex={0} aria-label='收件人名单' role='region'>
        {matches.map(x => (
          <p key={x.id}>
            {x.name} · {x.id}
          </p>
        ))}
      </div>
    </details>
  );
  return (
    <ConsoleContext.Provider value={{ ...context, state: { ...context.state, variables } }}>
      <Container title={title} close={(inline ? inlineGuard : guard)(() => !locked && close())}>
        {inline ? (
          <>
            <div className='task-title'>
              <Input
                aria-label='任务名称'
                placeholder='任务名称，例如周五活动提醒'
                maxLength={80}
                value={name}
                disabled={locked}
                onInput={e => rename(e.currentTarget.value)}
              />
              <Button variant='ghost' disabled={locked || !persist || !!isSaved} onClick={() => persist?.(content)}>
                {task?.saving ? '保存中…' : isSaved ? '草稿已保存' : '保存草稿'}
              </Button>
            </div>
            <header className='push-recipient'>
              <span title={bot.Platform + ' · ' + bot.BotId}>
                {bot.Platform} · {bot.BotId}
              </span>
              <b>
                {batch
                  ? batch
                      .slice(0, 3)
                      .map(x => x.name || x.id)
                      .join('、') + (batch.length > 3 ? '…' : '')
                  : target.name || target.id}
              </b>
              {checkList}
              <Button variant='ghost' disabled={locked || !!denied} onClick={() => adjustTargets?.(content)}>
                修改对象
              </Button>
            </header>
            {task?.savedError && <p role='alert'>{task.savedError}</p>}
            <div className='push-stream' aria-label='消息预览'>
              {splitBubbles(blocks)
                .slice()
                .reverse()
                .map((group, i) => (
                  <article key={i}>
                    <div>
                      {group.map((block, n) =>
                        block.type === 'image' || block.type === 'canvas' ? (
                          <ImagePreview key={n} image={block} values={values} />
                        ) : (
                          <span key={n}>{summary(block)}</span>
                        )
                      )}
                    </div>
                  </article>
                ))}
              {!blocks.length && <small>输入消息或选择模板，预览发送效果</small>}
            </div>
          </>
        ) : (
          <>
            <h3>发送对象</h3>
            <div className='delivery-target'>
              {(batch || [target]).slice(0, 5).map(row => (
                <div key={row.id} className='target-row'>
                  <Avatar name={row.name || row.id} groupId={row.id} />
                  <b>{row.name || row.id}</b>
                  {row.name && row.name !== row.id && <small>ID {row.id}</small>}
                </div>
              ))}
              {batch && batch.length > 5 && <small>另有 {batch.length - 5} 个目标，请展开名单核对</small>}
            </div>
          </>
        )}
        <fieldset className={inline ? 'push-input' : 'saving-fields contents'} disabled={locked}>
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
          {!inline && checkList}
          {!inline && <h3>消息内容</h3>}
          <div
            className='message-settings'
            onKeyDown={e => {
              if (inline && e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && (e.target as Element).matches('textarea[aria-label=推送正文]')) {
                e.preventDefault();
                e.currentTarget.closest('fieldset')?.querySelector<HTMLButtonElement>('.saveBar button:not(.push-time)')?.click();
              }
            }}
          >
            <div className='stack'>
              {!formats ? (
                fault ? (
                  <p role='alert'>
                    {fault} <Button onClick={() => retry(x => x + 1)}>重新查询</Button>
                  </p>
                ) : (
                  <Loading variant='messages'>正在查询推送能力…</Loading>
                )
              ) : (
                <>
                  <small className='block mb-2 push-limits' role='note'>
                    {[
                      formats.image === 'https' ? '仅支持 HTTPS 图片' : formats.image === 'native' ? '支持图片和设计图' : '图片请改用链接',
                      formats.markdown === 'rich' ? '支持原生图文' : '图文按平台格式转换',
                      formats.buttons === 'none' ? '不支持交互按钮' : formats.buttons === 'command' ? '仅支持指令按钮' : '支持指令和链接按钮',
                      formats.placement === 'separate' ? '按钮单独发送' : '',
                      formats.maxButtons ? '每条最多 ' + formats.maxButtons + ' 个按钮' : '',
                      formats.callbackBytes ? '指令最多 ' + formats.callbackBytes + ' 字节' : '',
                      formats.mixed === 'separate' ? '图片和文字分开发送' : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  <BlockList
                    compact={inline}
                    reuseText={reuseText}
                    initialPaste={initialPaste}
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
          {!inline && <h3>发送设置</h3>}
          <div className='delivery-options' hidden={inline && !options}>
            <div>
              发送账号
              <b>
                {bot.Platform} · {bot.BotId}
              </b>
            </div>
            <label>
              <span>
                发送时间（本地）<small>{when ? '定时发送' : '立即发送'}</small>
              </span>
              <Input type='datetime-local' value={when} onInput={e => setWhen(e.currentTarget.value)} />
            </label>
            {inline && (
              <label>
                重复
                <NativeSelect aria-label='重复周期' value={days} onChange={e => repeat(Number(e.currentTarget.value))}>
                  <option value='0'>单次</option>
                  <option value='1'>每天</option>
                  <option value='7'>每周</option>
                </NativeSelect>
              </label>
            )}
            {!!days && (
              <label>
                共 <Input type='number' aria-label='总发送次数' min={2} max={52} value={times} onInput={e => count(Number(e.currentTarget.value))} /> 次
              </label>
            )}
            {when && (
              <Button
                variant='outline'
                onClick={() => {
                  setWhen('');
                  repeat(0);
                }}
              >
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
          {invalidRepeat && <p className='warn'>请选择首次发送时间和 2 至 52 次的总次数</p>}
          {options && !!days && !invalidRepeat && (
            <small>
              固定当前名单，每 {days * 24} 小时一次，末次 {new Date(scheduleAt + (times - 1) * days * 86400000).toLocaleString()}
            </small>
          )}
          {invalidTime && <p className='warn'>请选择未来的时间</p>}
          {!inline && <small>消息将按目标逐个发送。平台按钮与图文展示取决于适配器，回执不明时需人工核实。</small>}
          {acknowledged && !context.can('push.history') && <small role='status'>{message}</small>}
          {message && !acknowledged && (
            <p role='alert' className='warn'>
              {message}
            </p>
          )}
          <div className='row footer saveBar'>
            {inline && (
              <button
                type='button'
                className='push-time'
                aria-label='定时与重试'
                title='定时与重试'
                aria-expanded={options}
                onClick={() => setOptions(!options)}
              >
                <Clock3 size={17} />
                <span>{when ? (days === 7 ? '每周' : days ? '每天' : '定时') + ' ' + when.slice(5).replace('T', ' ') : '定时与重试'}</span>
              </button>
            )}
            <small className='min-w-0 break-all'>
              {destinationType} · {batch ? batch.length + ' 个目标' : route?.group || target.id}
              {route?.guildId && ' · 所属服务器 ' + route.guildId}
              {route?.topic && ' · 话题 ' + route.topic}
              <br />
              {!inline && (when ? '计划于 ' + new Date(scheduleAt).toLocaleString() : '确认后立即发送')}
            </small>
            <Button
              variant='default'
              disabled={
                denied ||
                !formats ||
                locked ||
                invalidTime ||
                invalidRepeat ||
                (server && !channel) ||
                (room && !extra.trim()) ||
                !blocks.length ||
                blocks.some(problem)
              }
              onClick={() => {
                if (!when || scheduleAt > Date.now())
                  void send(blocks, {
                    ...route,
                    requestId,
                    scheduleAt,
                    maxRetries: retries,
                    targets,
                    ...(inline && (name.trim() || days) ? { plan: { name: name.trim(), days, times: days ? times : 1 } } : {})
                  });
              }}
            >
              {busy
                ? '提交中…'
                : days
                  ? '确认周期推送（' + times + ' 次）'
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
      </Container>
    </ConsoleContext.Provider>
  );
}
