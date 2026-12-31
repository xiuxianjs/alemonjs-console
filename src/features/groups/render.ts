import type { Card } from './cards.js';
export async function renderCard(card: Card) {
  const { createCanvas, GlobalFonts } = await import('@napi-rs/canvas');
  const family = GlobalFonts.families.find((f) =>
    /PingFang SC|Heiti|Microsoft YaHei|Noto Sans (CJK|SC)|WenQuanYi|Source Han Sans|SimHei/i.test(f.family)
  )?.family;
  if (!family) throw Error('缺少中文字体');
  const rows = card.rows.length ? card.rows : [{ label: '暂无记录', value: '' }];
  const h = 224 + rows.length * 74,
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
  sky.addColorStop(0, '#102957');
  sky.addColorStop(1, '#156581');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, 182);
  for (let i = 0; i < 4; i++) box(635 + 37 * i, 112 - i * 19, 23, 70 + i * 19, 10, '#ffffff23');
  text(card.title, 40, 69, 44, 720, '#ffffff');
  text(card.subtitle, 42, 118, 25, 718, '#c1edf7');
  rows.forEach((row, i) => {
    const y = 151 + i * 74;
    box(25, y, 770, 68, 12, i % 2 ? '#f8fbff' : '#ffffff');
    box(42, y + 13, 46, 42, 10, ['#ffe9a8', '#d8e5f7', '#ffdecb'][i] || '#edf3fb');
    text(String(i + 1), i < 9 ? 58 : 51, y + 42, 23, 40, '#234672');
    text(row.label, 110, y + 43, 26, 384, '#142e53');
    text(row.value, 768, y + 43, 25, 256, '#096b78', true);
  });
  text('ALEMONJS   /   CONSOLE', 40, h - 26, 17, 440, '#496685');
  text('群聊管理', 778, h - 26, 18, 200, '#496685', true);
  return canvas.toBuffer('image/png');
}
