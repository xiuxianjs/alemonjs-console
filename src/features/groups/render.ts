import type { Card } from './cards.js';
export async function renderCard(card: Card, footer = '群聊管理') {
  const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas');
  const family = GlobalFonts.families.find(f =>
    /PingFang SC|Heiti|Microsoft YaHei|Noto Sans (CJK|SC)|WenQuanYi|Source Han Sans|SimHei/i.test(f.family)
  )?.family;
  if (!family) throw Error('缺少中文字体');
  const rows = card.rows.length ? card.rows : [{ label: '暂无记录', value: '' }];
  const interactive = footer === '群聊互动';
  const menu = interactive && card.title === '群聊互动';
  const profile = interactive && card.title.endsWith('我的群名片');
  const trend = interactive ? card.trend : undefined;
  const h = 224 + (trend ? 160 : 0) + rows.length * 74,
    w = 820;
  const canvas = createCanvas(w, h),
    ctx = canvas.getContext('2d');
  function box(x: number, y: number, width: number, height: number, r: number, fill: string) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
  }
  function text(s: string, x: number, y: number, size: number, max: number, color: string, right = false) {
    ctx.font = size + 'px "' + family + '"';
    ctx.fillStyle = color;
    ctx.textAlign = right ? 'right' : 'left';
    const chars = Array.from(s.replace(/[\r\n\t]/g, ' ')).slice(0, 90);
    let t = chars.join('');
    while (chars.length && ctx.measureText(t).width > max) {
      chars.pop();
      t = chars.join('') + '…';
    }
    ctx.fillText(t, x, y);
  }
  box(0, 0, w, h, 0, '#edf3fc');
  const sky = ctx.createLinearGradient(0, 0, w, 180);
  sky.addColorStop(0, profile ? '#312e81' : menu ? '#14366e' : interactive ? '#083f4f' : '#102957');
  sky.addColorStop(1, profile ? '#7150ad' : menu ? '#0f719d' : interactive ? '#078478' : '#156581');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, 182);
  for (let i = 0; i < 4; i++) box(635 + 37 * i, 112 - i * 19, 23, 70 + i * 19, 10, '#ffffff23');
  text(card.title, 40, 69, 44, 720, '#ffffff');
  text(card.subtitle, 42, 118, 25, 718, '#c1edf7');
  const activity = interactive && card.title.endsWith('群活跃榜');
  const ranking = interactive && (activity || card.title.endsWith('发言榜'));
  const counts = rows.map(row =>
    ranking && (activity ? /^\d+天/.test(row.value) : /^\d+ 次$/.test(row.value)) ? Number.parseInt(row.value) : 0
  );
  const max = Math.max(1, ...counts);
  rows.forEach((row, i) => {
    const y = 151 + i * 74;
    box(25, y, 770, 68, 12, i % 2 ? '#f8fbff' : '#ffffff');
    if (counts[i]) box(110, y + 55, Math.max(4, (600 * counts[i]) / max), 5, 2, '#59c7ae');
    const entry = ranking ? /^(\d+)\. (.*)$/.exec(row.label) : null;
    const rank = entry ? Number(entry[1]) : i + 1;
    box(42, y + 13, 46, 42, 10, ['#ffe9a8', '#d8e5f7', '#ffdecb'][rank - 1] || '#edf3fb');
    text(String(rank), rank < 10 ? 58 : 51, y + 42, 23, 40, '#234672');
    text(entry?.[2] ?? row.label, 110, y + 43, 26, activity ? 340 : 384, '#142e53');
    text(row.value, 768, y + 43, activity ? 19 : 25, activity ? 300 : 256, '#096b78', true);
  });
  if (trend) {
    const y = h - 228,
      peak = Math.max(0, ...trend.counts),
      step = 710 / trend.counts.length;
    box(25, y, 770, 152, 12, '#ffffff');
    text(trend.label, 54, y + 36, 21, 500, '#234672');
    text('峰值 ' + peak + ' 条', 763, y + 36, 21, 180, '#096b78', true);
    trend.counts.forEach((n, i) => {
      const height = Math.max(3, (80 * n) / Math.max(1, peak));
      box(55 + i * step, y + 133 - height, step - 5, height, 3, n === 0 ? '#dae7ee' : n === peak ? '#047566' : '#64cdb7');
    });
  }
  text(
    menu ? '点击快捷按钮或发送对应指令' : interactive ? '今日 · 昨日 · 本周 · 本月 · 近7天 · 近30天' : 'ALEMONJS   /   CONSOLE',
    40,
    h - 26,
    17,
    440,
    '#496685'
  );
  text(footer, 778, h - 26, 18, 200, '#496685', true);
  return canvas.toBuffer('image/png');
}
