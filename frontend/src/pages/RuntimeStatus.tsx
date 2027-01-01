import { DetailView } from '@/components/ui/detail-view';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useAccount } from './Client';
import { Avatar } from '@/components/ui/avatar';
import { Activity, RefreshCw } from 'lucide-preact';
import { Loading } from '@/components/ui/skeleton';
import { viewRead } from '@/api/viewReads';
import { admin, AdminError } from '@/api/console';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useVisiblePoll } from './useVisiblePoll';
import type { RobotStatus } from '../../../src/features/runtime-status';
import './runtime-status.scss';

export function RuntimeStatus({ sessionId }: { sessionId: string }) {
  const statusRead = viewRead(sessionId, ['runtime'], () => admin<RobotStatus>(sessionId, 'runtime-status', '', {}), 8000);
  const [s, set] = useState<RobotStatus | undefined>(statusRead.cached);
  const [error, fail] = useState(false);
  const [busy, loading] = useState(false);
  const lock = useRef(false);
  async function refresh(force = true) {
    if (lock.current) return;
    lock.current = true;
    loading(true);
    try {
      set(await statusRead.load(force));
      fail(false);
    } catch (error) {
      if (error instanceof AdminError && [401, 403].includes(error.status)) set(undefined);
      fail(true);
    } finally {
      lock.current = false;
      loading(false);
    }
  }
  useEffect(() => {
    void refresh(false);
  }, []);
  useVisiblePoll(true, 15000, refresh);
  const { account } = useAccount();
  const selected = s?.accounts?.find(a => JSON.stringify([a.platform, String(a.botId)]) === account);
  const states: Record<string, string> = {
    ready: '就绪',
    online: '在线',
    connected: '已连接',
    offline: '离线',
    failed: '失败',
    connecting: '连接中',
    observed: '已观测',
    stopped: '已停止',
    disposed: '已卸载'
  };
  return (
    <Card className='robot-monitor'>
      <header>
        <h2>
          <Activity size={18} />
          运行状态
        </h2>
        {s && (
          <small>
            ALemonJS {s.version ?? '版本未知'} · {new Date(s.at).toLocaleTimeString()} 更新
          </small>
        )}
        <Button disabled={busy} onClick={() => void refresh()} aria-label='刷新运行状态'>
          <RefreshCw size={15} />
          刷新
        </Button>
      </header>
      {error && s && <p role='alert'>刷新失败，仍显示上次读取的运行状态。</p>}
      {error && !s ? (
        <p role='alert'>运行状态读取失败，请检查权限或稍后刷新。</p>
      ) : !s ? (
        <Loading variant="metrics">正在读取运行状态…</Loading>
      ) : (
        <>
          {selected && (
            <div className='runtime-account'>
              <Avatar name={selected.platform} groupId={account} />
              <div>
                <b>{selected.botId}</b>
                <small>
                  {selected.platform} · {states[selected.state] || selected.state}
                </small>
              </div>
            </div>
          )}
          <dl className='runtime-metrics'>
            {[
              [
                '运行时长',
                Math.floor(s.uptime / 86400) + '天 ' + (Math.floor(s.uptime / 3600) % 24) + '时 ' + (Math.floor(s.uptime / 60) % 60) + '分'
              ],
              ['进程 CPU · 单核基准', s.cpu + '%'],
              ['常驻内存', Math.round(s.rss / 1048576) + ' MiB'],
              ['事件循环延迟 P99', s.loopP99 === null ? '采样中' : s.loopP99 + ' ms']
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p>
            今日 · UTC　
            {s.today
              ? '接收 ' +
                s.today.messages +
                '　回复 ' +
                s.today.replied +
                '　活跃用户 ' +
                s.today.users +
                '　处理异常 ' +
                s.today.errors +
                '　回复失败 ' +
                s.today.failed
              : s.enabled
                ? '统计读取失败'
                : '未开启消息统计'}
          </p>
          <DetailView title="账号与应用明细">
            <dl>
              {[
                ['在线账号', s.accounts?.length ? s.online + ' / ' + s.accounts.length : s.accounts ? '暂无账号' : '读取失败'],
                ['就绪应用', s.loaded + ' / ' + s.apps.length],
                ['本分钟处理异常', s.minuteErrors],
                ['应用加载失败', s.apps.filter(a => a.status === 'failed').length]
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {s.accounts?.map(a => (
              <div className='monitor-line'>
                <span>
                  {a.platform} · {a.botId}
                </span>
                <b>{states[a.state] || a.state}</b>
              </div>
            ))}
            {s.apps.map(a => (
              <div className='monitor-line'>
                <span>{a.name}</span>
                <b>{states[a.status] || a.status}</b>
              </div>
            ))}
            {!s.accounts?.length && !s.apps.length && <p>暂无明细</p>}
          </DetailView>
        </>
      )}
    </Card>
  );
}
