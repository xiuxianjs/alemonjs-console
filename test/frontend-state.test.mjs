import assert from 'node:assert/strict';
import test from 'node:test';
import { ReadCache } from '../frontend/src/lib/readCache.ts';
import { RowHeights } from '../frontend/src/lib/rowHeights.ts';

test('动态高度查找与逐项累加一致，跨批次保留已测高度', () => {
  let index = new RowHeights(128, 48);
  const sizes = Array(128).fill(48);
  for (let i = 0; i < 128; i+=3) {
    sizes[i] = 21 + i * 0.5;
    index.measure(i, sizes[i]);
    assert.equal(index.measure(i, sizes[i]), false);
  }
  index = new RowHeights(256, 48, index);
  sizes.push(...Array(128).fill(48));
  let sum = 0;
  for (let i = 0; i < sizes.length; i++) {
    assert.equal(index.offset(i), sum);
    assert.equal(index.indexAt(sum + .1), i);
    sum += sizes[i];
    assert.equal(index.indexAt(sum), i);
  }
  assert.equal(index.indexAt(-500), 0);
  assert.equal(index.indexAt(sum + 1), 255);
});

test('同键请求合并、强制刷新与迟到响应互不覆盖', async () => {
  const cache = new ReadCache();
  const older = Promise.withResolvers();
  const key = ['room-preview','42','8','members'];
  const read = cache.query(key, () => older.promise, 5000);
  const first = read.load();
  assert.equal(read.load(), first);
  await cache.query(key, async () => '新', 5000).load(true);
  older.resolve('旧');
  await first;
  assert.equal(read.cached(), '新');
  const other = cache.query(['room-preview','43','8','members'], async () => '其他账号', 5000);
  await other.load();
  cache.invalidate(['room-preview','42','8']);
  assert.equal(read.cached(), undefined);
  assert.equal(other.cached(), '其他账号');
});

test('容量限制保留最常访问的结果和在途读取，失败后可重试', async () => {
  const cache = new ReadCache(2);
  const slow = Promise.withResolvers();
  const pending = cache.query(['slow'], () => slow.promise, 5000);
  const first = pending.load();
  const [a,b,c] = [1,2,3].map(i => cache.query([i], async () => i, 5000));
  await a.load();
  await b.load();
  await a.load();
  await c.load();
  assert.equal(b.cached(), undefined);
  assert.equal(a.cached(), 1);
  assert.equal(first, pending.load());
  slow.reject(new Error('网络错误'));
  await assert.rejects(first, /网络错误/);
  const retry = cache.query(['slow'], async () => '成功', 0);
  assert.equal(await retry.load(), '成功');
  assert.equal(retry.cached(), undefined);
});
