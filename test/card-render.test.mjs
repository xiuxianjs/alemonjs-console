import test from 'node:test';
import assert from 'node:assert/strict';
import { imageSize } from 'image-size';
import { closeRenderer, renderCard } from '../lib/features/groups/render.js';

test('Shotium renders chat WebP and SDK PNG with the same layout', async t => {
  t.after(closeRenderer);
  const card = {
    title: '本周群活跃榜',
    subtitle: '近 7 天 · 第 2 页',
    buttons: [],
    rows: [{ label: '11. 成员 <甲>', value: '7天 · 58 条' }],
    trend: { label: '发言趋势', counts: [0, 12, 0, 2, 4, 8, 32] }
  };
  const [chat, sdk, long] = await Promise.all([
    renderCard(card, '群聊互动'),
    renderCard(card, '群聊互动', 'png'),
    renderCard({ ...card, subtitle: '长标题换行'.repeat(16) }, '群聊互动')
  ]);
  const { width, height, type } = imageSize(chat);
  assert.equal(type, 'webp');
  assert.equal(width, 820);
  assert.ok(height > 400);
  assert.deepEqual(imageSize(sdk), { type: 'png', width, height });
  assert.ok(imageSize(long).height > height);
  await closeRenderer();
  const empty = await renderCard({ ...card, rows: [], trend: undefined }, '群聊管理');
  assert.equal(imageSize(empty).type, 'webp');
});

test('shutdown drains pending renders and serializes reopening', async t => {
  t.after(closeRenderer);
  const card = { title: '群管理', subtitle: '并发测试', rows: [], buttons: [] };
  const first = renderCard(card);
  const coldClose = closeRenderer();
  assert.equal(closeRenderer(), coldClose);
  const next = renderCard(card);
  await coldClose;
  assert.equal(imageSize(await first).type, 'webp');
  assert.equal(imageSize(await next).type, 'webp');

  const pending = Array.from({ length: 4 }, () => renderCard(card));
  await new Promise(resolve => setImmediate(resolve));
  const stop = closeRenderer();
  assert.equal(closeRenderer(), stop);
  const images = await Promise.all(pending);
  await stop;
  assert.ok(images.every(image => imageSize(image).width === 820));
});

test('QQ and Harbor use the original artwork with Console commands and actual page ranks', async t => {
  t.after(closeRenderer);
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { CardView } = await import('../lib/features/groups/card-view.js');
  const help = { title: '管理帮助', subtitle: '群管理', rows: [{ label: '查看群状态', value: '面板' }], buttons: [] };
  const html = (card, platform) => renderToStaticMarkup(createElement(CardView, { card, platform, footer: '群聊管理' }));
  const qq = html(help, 'qq-bot');
  assert.match(qq, /class="qq-art"/);
  assert.doesNotMatch(qq, /class="coast"/);
  assert.match(qq, /\/柠檬管理面板/);
  assert.doesNotMatch(qq, /\/群管/);
  const harbor = html(help, 'discord');
  assert.match(harbor, /class="coast"/);
  assert.doesNotMatch(harbor, /class="qq-art"/);
  const rank = html({ ...help, title: '今日 · 发言榜', rows: [{ label: '11. 小满', value: '8 次' }] }, 'qq-bot');
  assert.match(rank, /<strong>11<\/strong>/);
  assert.doesNotMatch(rank, /class="podium"/);
  const [a,b] = await Promise.all(['qq-bot','discord'].map(platform => renderCard(help,'群聊管理','png',platform)));
  assert.ok(!a.equals(b));
  for (const image of [a,b]) assert.equal(imageSize(image).width,820);
});
