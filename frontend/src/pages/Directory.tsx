import { PanelLeft } from 'lucide-preact';
import { admin } from '@/api/console';
import { Avatar } from '@/components/ui/avatar';
import { useState, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { SearchInput } from '@/components/ui/input-group';
import { Pagination } from '@/components/ui/pagination';
import { Item, ItemContent, ItemActions } from '@/components/ui/item';
import { Empty } from '@/components/ui/empty';
import { contacts, type Bot, type Snapshot } from '@/api/contacts';
import { useConsole } from './shared';
import { ReachInfo, useDelivery } from './Delivery';

import { ChatShell } from './live-chat/ChatShell';
import type { Row } from '@/api/contacts';

const roomId = (row: Row) => JSON.stringify([row.scope, row.id, row.destination, row.server]);

export default function Recent({ allow }: { allow: (title: string) => boolean | Promise<boolean> }) {
  const [room, choose] = useState<Row>();
  const [listOnly, setListOnly] = useState(false);
  const kind = 'recent';
  const { sessionId, can } = useConsole();
  const [bots, setBots] = useState<Bot[]>([]),
    [key, select] = useState('');
  const [query, search] = useState(''),
    [page, go] = useState(0),
    [data, show] = useState<Snapshot>();
  const [busy, wait] = useState(false),
    [loading, load] = useState(true),
    [message, notify] = useState(''),
    [version, reload] = useState(0);
  const bot = bots.find(b => b.key === key);
  useEffect(() => {
    let alive = true;
    void Promise.allSettled([
      admin<Bot[]>(sessionId, 'social', '', { op: 'bots', refresh: true }),
      contacts<{ platform: string; botId: string }[]>(sessionId, 'accounts')
    ]).then(([live, saved]) => {
      if (!alive) return;
      const all = live.status === 'fulfilled' ? live.value : [];
      if (saved.status === 'fulfilled')
        for (const a of saved.value) {
          if (!all.some(b => b.Platform === a.platform && String(b.BotId) === a.botId))
            all.push({ Platform: a.platform, BotId: a.botId, key: JSON.stringify([a.platform, a.botId]), features: [], state: 'offline' });
        }
      setBots(all);
      select(all[0]?.key || '');
      load(false);
      if (live.status === 'rejected' || saved.status === 'rejected') notify('部分账号加载失败，请检查服务连接和存储配置');
    });
    return () => {
      alive = false;
    };
  }, [sessionId]);
  useEffect(() => {
    if (!room) show(undefined);
    if (!bot || !can('view.' + kind)) {
      load(false);
      return;
    }
    let alive = true;
    load(true);
    const timer = setTimeout(
      () =>
        void contacts<Snapshot>(sessionId, kind, bot, false, query, page)
          .then(s => {
            if (alive) {
              show(s);
              if (!room && !listOnly && can('view.chat') && s.items.length) choose(s.items[0]);
            }
          })
          .catch(e => {
            if (alive) notify(String(e));
          })
          .finally(() => {
            if (alive) load(false);
          }),
      150
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [bot, kind, page, query, version]);
  const reset = () => {
    setListOnly(!room && listOnly);
    choose(undefined);
    go(0);
    search('');
    notify('');
    show(undefined);
  };
  const chatAccess = can('view.chat') && can('view.recent');
  useEffect(() => {
    if (!bot || !room || !chatAccess) return;
    let active = true;
    let timer: number;
    async function update() {
      try {
        if (document.visibilityState === 'visible') {
          const snapshot = await contacts<Snapshot>(sessionId, kind, bot, false, query, page, '', false, true);
          if (active) {
            show(snapshot);
            notify('');
          }
        }
      } catch (error) {
        if (active) notify(String(error));
      } finally {
        if (active) timer = window.setTimeout(update, 8000);
      }
    }
    void update();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [bot, !!room, chatAccess, page, query, sessionId]);
  const offline = !bot || bot.routingBlocked || !['ready', 'observed'].includes(bot.state);

  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const returnTo = useRef('');
  const entering = useRef(false);
  const backToList = () => {
    if (room) returnTo.current = roomId(room);
    setListOnly(true);
    choose(undefined);
  };
  useLayoutEffect(() => {
    if (room && entering.current) {
      entering.current = false;
      heading.current?.focus();
    }
    if (room || !returnTo.current) return;
    const index = data?.items.findIndex(row => roomId(row) === returnTo.current);
    const button = panel.current?.querySelector<HTMLButtonElement>(`[data-room-index="${index}"]`);
    returnTo.current = '';
    (button ?? heading.current)?.focus();
  }, [room, data]);
  const delivery = useDelivery({ bot, kind, query, pageRows: [], busy, wait, message, notify });
  return (
    <Card ref={panel} className={room ? 'live-chat-card' : ''}>
      <div className='row toolbar'>
        {room && bot ? <>
          <span className="qq-account-avatar">
            <Avatar name={bot.Platform} />
            <i data-offline={offline} />
          </span>
          <h2 ref={heading} tabIndex={-1} title={bot.Platform + ' · ' + bot.BotId}>
            {bot.Platform} <span>{bot.BotId}</span>
          </h2>
          <span className="qq-account-state">{offline ? '离线' : '在线'}</span>
        </> : <h2 ref={heading} tabIndex={-1}>聊天室</h2>}
        <NativeSelect
          aria-label='选择机器人'
          disabled={busy || !bots.length}
          value={key}
          onChange={async e => {
            const next = e.currentTarget.value;
            if (key === next) return;
            e.currentTarget.value = key;
            if (!(await allow('切换机器人'))) return;
            reset();
            select(next);
          }}
        >
          {bots.map(b => (
            <option key={b.key} value={b.key}>
              {b.Platform} · {b.BotId}
              {['offline', 'stopped'].includes(b.state) ? '（离线）' : ''}
            </option>
          ))}
        </NativeSelect>
        {room && <Button variant="ghost" title="返回运营控制台" aria-label="返回运营控制台" disabled={busy} onClick={async () => {
          if (await allow('返回运营控制台')) {
            backToList();
          }
        }}><PanelLeft /></Button>}
      </div>
      {!room && bot && can('view.' + kind) && (
        <div className='row toolbar mt-4'>
          <SearchInput
            placeholder='搜索名称、备注或 ID'
            value={query}
            onValueChange={s => {
              go(0);
              search(s);
              show(undefined);
            }}
          />
          <Button
            disabled={busy || loading}
            onClick={() => {
              notify('');
              go(0);
              reload(v => v + 1);
            }}
          >
            刷新会话
          </Button>
        </div>
      )}
      {message && <p role='status'>{message}</p>}
      {!bot && !loading && <Empty>暂无账号。请连接机器人并接收首条消息。</Empty>}
      {loading && !room && <p>正在读取通讯录…</p>}
      {room && chatAccess && bot && data && <ChatShell key={JSON.stringify([key, room.scope, room.id, room.destination])}
        bot={bot} room={room} rows={data.items} previews={data.previews ?? []}
        total={data.total} page={page} changePage={go} choose={choose} back={backToList}
        compose={() => delivery.sendRecent(room)} offline={offline} enabled={data.recentEnabled} />}
      {!room && data && (
        <>
          <p>
            {'只记录目标、时间和次数，不保存消息正文。'}
            {data.updatedAt ? new Date(data.updatedAt).toLocaleString() : '暂无记录'} · {data.total} 条{data.partial ? ' · 本地名单可能含历史或人工条目' : ''}
          </p>
          {!data.recentEnabled && <p>会话记录已关闭。可在插件配置中开启最近会话。</p>}
          {!data.items.length && <Empty>{query ? '未找到匹配项' : '暂无最近会话'}</Empty>}
          {data.items.map((row, index) => (
            <Item key={roomId(row)}>
              {bot?.Platform === 'qq-bot' && !row.server && row.scope === 'group' && <Avatar name={row.name || row.id} groupId={row.id} />}
              {bot?.Platform === 'qq-bot' && row.scope === 'user' && <Avatar name={row.name || row.id} openId={row.id} appId={String(bot.BotId)} />}
              <ItemContent>
                <b>{row.name}</b>
                <small>
                  {row.id}　{row.note}
                </small>
                {row.reach && <ReachInfo row={row} privateChat={row.scope === 'user'} />}
                {row.lastSeen && (
                  <small>
                    {row.destination?.scope === 'direct'
                      ? '频道私信'
                      : row.destination?.scope === 'channel'
                        ? '文字频道'
                        : row.scope === 'user'
                          ? '私聊'
                          : '群聊'}
                    {row.destination?.topic ? ' · ' + row.destination.topic : ''} · {row.count} 次 · {new Date(row.lastSeen).toLocaleString()}
                  </small>
                )}
              </ItemContent>
              {can('view.chat') && <Button
                variant='outline'
                data-room-index={index}
                aria-label={'打开聊天 · ' + (row.name || row.id) + ' · ' + row.id}
                disabled={busy}
                onClick={() => {
                  entering.current = true;
                  choose(row);
                }}
              >打开聊天</Button>}
              {!row.destination && <small>缺少明确的发送目标，仅供查看</small>}

              {!row.reach?.blockedReason &&
                can('push.createPush') &&
                !offline &&
                row.scope &&
                !!row.destination &&
                bot?.features.includes(row.scope === 'user' ? 'sendUser' : 'sendGroup') && (
                  <ItemActions>
                    <Button
                      disabled={busy}
                      onClick={() => {
                        notify('');
                        delivery.sendRecent(row);
                      }}
                    >
                      发送消息
                    </Button>
                  </ItemActions>
                )}
            </Item>
          ))}
          <Pagination start={heading} page={page} pages={Math.ceil(data.total / 30)} onChange={go} />
        </>
      )}
      {delivery.dialogs}
    </Card>
  );
}
