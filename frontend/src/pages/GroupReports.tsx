import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { Rules } from '../../../src/features/groups/rules';
import type { ReportPlan } from '../../../src/features/groups/report-settings';
import { useEffect, useState } from 'preact/hooks';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConsole } from './shared';
import type { Group } from '../../../src/features/groups/rules';
import type { ReportKind } from '../../../src/features/groups/report-settings';
export const titles: Record<ReportKind, string> = { daily: '群日报', weekly: '群周报', monthly: '群月报' };
export const kinds = Object.keys(titles) as ReportKind[];

export function GroupReports({ draft, set }: { draft: Rules; set: (value: Rules) => void }) {
  return (
    <section className='grid gap-3'>
      <h3>群聊报表</h3>
      <small>按本群时区汇总昨天、上周或上月。启用后成员可在群内查询，自动推送另行开启。仅包含机器人已收到的消息。</small>
      {kinds.map(kind => {
        const p = draft[kind],
          title = titles[kind];
        const change = (patch: Partial<ReportPlan>) => set({ ...draft, [kind]: { ...p, ...patch } });
        const toggle = (key: 'enabled' | 'summary' | 'peak' | 'ranking' | 'trend' | 'automatic', name: string) => (
          <label className='flex items-center gap-2'>
            <Checkbox
              checked={p[key]}
              aria-label={title + name}
              disabled={key === 'ranking' && !draft.publicRanking && !p.ranking}
              onInput={e => change({ [key]: e.currentTarget.checked })}
            />
            {name}
          </label>
        );
        return (
          <div key={kind} className='grid gap-3 border rounded-lg p-3'>
            {toggle('enabled', '/柠檬' + title)}
            {p.enabled && (
              <>
                <div className='grid grid-cols-2 gap-2 sm:grid-cols-4'>
                  {toggle('summary', '消息与活跃人数')}
                  {toggle('peak', '活跃高峰')}
                  {toggle('trend', '发言趋势')}
                  {toggle('ranking', '公开排名')}
                </div>
                {!draft.publicRanking && <small>展示排名需先开启 /柠檬发言榜。</small>}
                {!p.summary && !p.peak && !p.trend && !p.ranking && <small role='alert'>至少选择一项报表内容</small>}
                {toggle('automatic', '自动推送到本群')}
                {p.automatic && (
                  <>
                    <div className='grid sm:grid-cols-2 gap-2'>
                      {kind !== 'daily' && (
                        <label>
                          推送日期
                          <NativeSelect
                            aria-label={title + '推送日期'}
                            value={String(p.day)}
                            onChange={e => change({ day: Number(e.currentTarget.value) })}
                          >
                            {Array.from({ length: kind === 'weekly' ? 7 : 31 }, (_, i) => (
                              <option value={i + 1}>{kind === 'weekly' ? '每周' + '一二三四五六日'[i] : '每月 ' + (i + 1) + ' 日'}</option>
                            ))}
                          </NativeSelect>
                        </label>
                      )}
                      <label>
                        推送时间（UTC{draft.interactionZone >= 0 ? '+' : ''}
                        {draft.interactionZone}）
                        <Input
                          type='time'
                          aria-label={title + '推送时间'}
                          value={p.time}
                          onInput={e => change({ time: e.currentTarget.value })}
                        />
                      </label>
                    </div>
                    {kind === 'monthly' && p.day > 28 && <small>当月没有该日期时，在当月最后一天推送。</small>}
                    <small>离线后最多补发 15 分钟内到期的报表。实际送达取决于机器人发言权限。</small>
                  </>
                )}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

export function ReportPreview({ group, rules }: { group: Group; rules: Rules }) {
  const { sessionId } = useConsole();
  const [kind, select] = useState<ReportKind>(),
    [url, show] = useState(''),
    [error, fail] = useState('');
  const enabled = kinds.filter(k => rules[k].enabled);
  useEffect(() => {
    if (!kind) return;
    const controller = new AbortController();
    let src = '';
    fail('');
    show('');
    fetch('./api/groups/previewReport', {
      method: 'POST',
      headers: { 'X-Panel-Session': sessionId, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...group, kind }),
      signal: controller.signal
    })
      .then(async res => {
        if (!res.ok) throw Error((await res.json()).message || '预览失败');
        const blob = await res.blob();
        if (!controller.signal.aborted) {
          src = URL.createObjectURL(blob);
          show(src);
        }
      })
      .catch(e => {
        if (!controller.signal.aborted) fail(String(e));
      });
    return () => {
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [kind, sessionId, group.platform, group.groupId, group.botId]);
  if (!enabled.length) return null;
  return (
    <Card>
      <h3>报表预览</h3>
      <p>使用已保存的配置和上一完整周期的数据生成图片，不会发送消息。</p>
      <div className='row'>
        {enabled.map(k => (
          <Button onClick={() => select(k === kind ? undefined : k)}>{kind === k ? '关闭预览' : '预览' + titles[k]}</Button>
        ))}
      </div>
      {kind &&
        (error ? (
          <p role='alert'>{error}</p>
        ) : url ? (
          <img className='w-full max-w-lg mt-3' src={url} alt={titles[kind] + '卡片'} />
        ) : (
          <p>生成中…</p>
        ))}
    </Card>
  );
}
