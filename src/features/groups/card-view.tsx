/** @jsxImportSource react */
import type React from 'react';
import { Harbor, Icon, topics } from '../../img/views/Harbor.js';
import { QQ, QQBadge, QQIcon, qqStyles } from '../../img/qq/QQ.js';
import { css } from '../../img/views/style.js';
import type { Card } from './cards.js';

// qq-group-admin's original 1000px artwork, scaled as a whole for Console's 820px API.
const layout = `
html,body{width:820px}
body>div{width:1000px;zoom:.82}
.tool>div,.score{min-width:0}
.score{max-width:44%}
main>section+section{margin-top:20px}
.chart{display:flex;align-items:end;gap:6px;height:120px;padding-bottom:14px}
.chart i{flex:1;background:var(--sky);border-radius:5px}
`;
const aliases = new Map(
  Object.entries({
    群管统计: '发言榜',
    管理员: '群成员',
    平台黑名单: '黑名单',
    授权: '群成员',
    撤权: '群成员',
    刷新成员: '群成员',
    重新验证: '验证状态',
    绕过验证: '验证放行',
    踢人: '移出成员',
    平台拉黑: '拉黑成员',
    平台解除拉黑: '解除拉黑',
    解除全员禁言: '全员解禁',
    禁言: '成员禁言',
    解禁: '解除禁言',
    撤回消息: '群管面板',
    柠檬帮助: '群管帮助',
    返回帮助: '群管帮助',
    指令列表: '群信息',
    管理帮助: '群管帮助',
    管理面板: '群管面板',
    群聊互动: '群管面板',
    机器人状态: '群管面板',
    群活跃榜: '发言榜',
    发言排行榜: '发言榜',
    我的群名片: '我的标识',
    我的发言: '成员身份',
    已禁言: '成员禁言',
    已加入本地黑名单: '拉黑成员',
    本地黑名单: '黑名单',
    本群管理员: '群成员',
    查看群状态: '群信息',
    按成员管理: '成员禁言',
    查看申请: '入群申请',
    发言统计: '发言榜',
    昵称历史: '群成员'
  })
);
function topic(title: string) {
  const name = title.replace(/^\//, '').split(' · ').at(-1)!;
  return aliases.get(name) ?? (Object.prototype.hasOwnProperty.call(topics, name) ? name : '群信息');
}

type Rows = Card['rows'];
function Badge({ label, qq }: { label: string; qq: boolean }) {
  const key = topic(label);
  const [icon, tone] = topics[key];
  return qq ? (
    <QQBadge title={key} />
  ) : (
    <span className={'badge ' + tone}>
      <Icon name={icon} />
    </span>
  );
}

function Tools({ card, qq }: { card: Card; qq: boolean }) {
  const help = card.title === '管理帮助' && card.layout !== 'navigation';
  const queries = [
    ['发言榜', '/柠檬管理发言榜 7'],
    ['潜水榜', '/柠檬管理潜水榜 7'],
    ['管理面板', '/柠檬管理面板']
  ];
  return (
    <>
      {help && (
        <>
          <h2>常用查询</h2>
          <div className='tiles'>
            {queries.map(([label, cmd]) => (
              <section key={label}>
                <Badge label={label} qq={qq} />
                <b>{label}</b>
                <small>{cmd}</small>
              </section>
            ))}
          </div>
        </>
      )}
      <h2>{card.layout === 'navigation' ? '快捷入口' : help ? '管理指令' : card.title === '群聊互动' ? '互动指令' : '管理工具'}</h2>
      <section className='grid'>
        {card.rows.map(({ label, value }, i) => (
          <div className='tool' key={i}>
            <Badge label={label} qq={qq} />
            <div>
              <b>{label}</b>
              <small>{value}</small>
            </div>
          </div>
        ))}
      </section>
    </>
  );
}

function Fields({ rows }: { rows: Rows }) {
  return (
    <section>
      {rows.map(({ label, value }, i) => (
        <div key={i} className={'row field' + (value.length > 18 || label.length > 14 ? ' stacked' : '')}>
          <strong>{label}</strong>
          {['已开启', '已关闭', '开', '关', '是', '否'].includes(value) ? (
            <em className={['关', '否', '已关闭'].includes(value) ? 'off' : ''}>●　{value}</em>
          ) : (
            <span>{value}</span>
          )}
        </div>
      ))}
    </section>
  );
}

function Ranking({ card }: { card: Card }) {
  const plain = card.title === '发言排行榜';
  const rest: Rows = [];
  const entries = card.rows.flatMap((row, i) => {
    const match = plain ? null : /^(\d+)\. (.*)$/s.exec(row.label);
    if (!plain && !match) {
      rest.push(row);
      return [];
    }
    const [count, ...detail] = row.value.split(' · ');
    return [
      {
        name: match?.[2] ?? row.label,
        rank: match ? Number(match[1]) : (card.offset ?? 0) + i + 1,
        count,
        detail: detail.join(' · '),
        score: parseInt(count, 10) || 0
      }
    ];
  });
  const max = Math.max(1, ...entries.map(x => x.score));
  const top = entries.filter(r => r.rank <= 3);
  const list = entries.filter(r => r.rank > 3);
  const face = (name: string) => <div className='avatar'>{Array.from(name)[0]}</div>;
  return (
    <>
      {!!top.length && (
        <div className='podium'>
          {top.map(r => (
            <section key={r.rank}>
              <strong>NO. {r.rank}</strong>
              {face(r.name)}
              <b>{r.name}</b>
              <div className='count'>{r.count}</div>
              <small>{r.detail}</small>
            </section>
          ))}
        </div>
      )}
      {!!list.length && (
        <section>
          {list.map(r => (
            <div key={r.rank} className='row'>
              <strong>{r.rank}</strong>
              {face(r.name)}
              <div className='grow'>
                <b>{r.name}</b>
                <div className='track'>
                  <div style={{ width: (r.score * 100) / max + '%' }} />
                </div>
              </div>
              <div className='score'>
                <b>{r.count}</b>
                <small>{r.detail}</small>
              </div>
            </div>
          ))}
        </section>
      )}
      {!!rest.length && <Fields rows={rest} />}
    </>
  );
}

function Board({ card, qq }: { card: Card; qq: boolean }) {
  if (card.layout === 'result') {
    const result = card.rows.at(-1)?.value ?? '';
    return (
      <section className={'report ' + (/未确认|核实|跳过/.test(result) ? 'orange' : 'blue')}>
        <div className='row subject'>
          <Badge label={card.title} qq={qq} />
          <b className='grow'>{result}</b>
        </div>
        {card.rows.slice(0, -1).map(({ label, value }, i) => (
          <div className='row field' key={i}>
            <strong>{label}</strong>
            <span>{value}</span>
          </div>
        ))}
      </section>
    );
  }
  if (card.layout === 'words' && card.rows.length)
    return (
      <section className='words'>
        {card.rows.map((x, i) => (
          <em key={i}>{x.label}</em>
        ))}
      </section>
    );
  if (card.layout === 'cleanup' && card.rows.length)
    return (
      <>
        <div className='alert'>{qq ? <QQIcon name='error-triangle' /> : <Icon name='warn' />}五分钟内有效，确认后将复核成员身份和发言记录。</div>
        <section className='grid roster'>
          {card.rows.map((row, i) => (
            <div key={i} className='row'>
              <strong>{i + 1}</strong>
              <div className='grow'>
                <b>{row.label}</b>
                <small>{row.value}</small>
              </div>
            </div>
          ))}
        </section>
      </>
    );
  if (['已禁言', '已加入本地黑名单'].includes(card.title) && card.rows[0]?.label === '成员') {
    return (
      <section className='report orange'>
        <div className='row subject'>
          <Badge label={card.title} qq={qq} />
          <b className='grow'>{card.rows[0].value}</b>
        </div>
        {card.rows.slice(1).map(({ label, value }, i) => (
          <div key={i} className='row field'>
            <strong>{label}</strong>
            <span>{value}</span>
          </div>
        ))}
      </section>
    );
  }
  if (!card.rows.length)
    return (
      <section>
        <div className='row'>暂无记录</div>
      </section>
    );
  if (card.layout === 'navigation' || ['管理帮助', '管理面板', '群聊互动'].includes(card.title)) return <Tools card={card} qq={qq} />;
  if (card.title === '发言排行榜' || /(群活跃榜|发言榜)$/.test(card.title)) return <Ranking card={card} />;
  if (card.layout === 'list' || card.title === '入群申请' || card.title === '潜水榜')
    return (
      <section className={['群成员', '管理员', '黑名单', '平台黑名单'].includes(card.title) ? 'grid roster' : ''}>
        {card.rows.map((row, i) => (
          <div className='row apply' key={i}>
            <strong>{String((card.offset ?? 0) + i + 1).padStart(2, '0')}</strong>
            <div className='grow'>
              <b>{row.label}</b>
              <small>{row.value}</small>
            </div>
          </div>
        ))}
      </section>
    );
  return <Fields rows={card.rows} />;
}

export function CardView({ card, footer, platform }: { card: Card; footer: string; platform?: string }): React.ReactElement {
  const qq = platform === 'qq-bot';
  const Frame = qq ? QQ : Harbor;
  const key = footer === '运行监控' ? '群管面板' : topic(card.title);
  const trend = card.trend;
  const peak = trend ? Math.max(0, ...trend.counts) : 0;
  return (
    <html lang='zh-CN'>
      <head>
        <meta charSet='utf-8' />
        <style>{css + (qq ? qqStyles : '') + layout}</style>
      </head>
      <body>
        <Frame title={key} heading={card.title} subtitle={card.subtitle}>
          <main>
            <Board card={card} qq={qq} />
            {trend && (
              <section>
                <div className='row field'>
                  <strong>{trend.label}</strong>
                  <span>峰值 {peak} 条</span>
                </div>
                <div className='chart'>
                  {trend.counts.map((n, i) => (
                    <i
                      key={i}
                      style={{ height: Math.max(4, (n * 100) / Math.max(1, peak)), background: !n ? 'var(--pale)' : n === peak ? 'var(--deep)' : 'var(--mid)' }}
                    />
                  ))}
                </div>
              </section>
            )}
          </main>
          <footer>
            <span>
              {qq ? <QQIcon name='logo-qq' size={27} /> : <Icon name='check' size={27} />}
              {footer}
            </span>
            <span>{card.title.endsWith('年度报告') ? '按本群时区汇总 · 仅含已记录的发言' : 'ALemonJS Console'}</span>
          </footer>
        </Frame>
      </body>
    </html>
  );
}
