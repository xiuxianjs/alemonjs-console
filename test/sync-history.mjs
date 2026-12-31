import assert from 'node:assert/strict';
import * as client from 'alemonjs-console/client';
import { sync } from '../lib/features/contacts/index.js';
import { pushCall } from '../lib/features/contacts/push.js';
import { sql } from '../lib/infrastructure/sql.js';
import { read } from '../lib/infrastructure/storage.js';
import { resolveContactConflicts } from '../lib/features/contacts/profile.js';

export async function syncHistoryTests(t, withAppContext) {
  for (const kind of ['friends', 'groups'])
    await t.test(kind + ' 同步变更、跨页核对、权限与撤销保护', async () => {
      const a = { platform: 'onebot', botId: '971299' };
      const scope = { ...a, kind };
      const caller = 'segment-manager';
      const call = (method, extra = {}, app = caller) => withAppContext(app, () => client[method]({ ...scope, ...extra }));
      const diff = () => call('listContactConflicts');
      const history = () => call('listContactSyncRecords');
      const raw = async () => (await read(a, kind)).items;
      const seed = (rows, partial = false) => sync(a, kind, async () => ({ rows, partial }));
      const source = Array.from({ length: 55 }, (_, i) => ({ id: String(i + 1), name: '平台' + i, note: '原备注' }));
      await seed(source);
      const first = (await history()).items[0];
      assert.equal(first.added, 55);
      const changes = await call('getContactSyncDetails', { id: first.id, offset: 49, limit: 3 });
      assert.deepEqual(
        changes.items.map((x) => x.id),
        ['50', '51', '52']
      );
      await assert.rejects(call('undoContactSync', { id: first.id, snapshot: true, confirm: true }));
      const second = [{ ...source[0], name: '平台改名' }, ...source.slice(2).reverse(), { id: '60', name: '新增', note: '' }];
      await seed(second);
      const update = (await history()).items.find((x) => x.updated === 1);
      assert.deepEqual([update.added, update.removed], [1, 1]);
      const undo = { ...scope, id: update.id, confirm: true };
      await assert.rejects(pushCall('undoContactSync', undo));
      const { syncDetails } = await sql();
      const order = await syncDetails.findOne({ where: { record: update.id, position: -1 } });
      assert.ok(order);
      const payload = order.get('payload');
      const before = await raw();
      await order.update({ payload: JSON.stringify(JSON.parse(payload).reverse()) });
      await assert.rejects(pushCall('undoContactSync', { ...undo, snapshot: true }), /原始名单校验失败/);
      assert.deepEqual(await raw(), before);
      await order.update({ payload });
      await pushCall('undoContactSync', { ...undo, snapshot: true });
      assert.deepEqual(await raw(), source);
      await assert.rejects(pushCall('undoContactSync', { ...undo, snapshot: true }));
      const ids = ['1', '2'];
      const preview = await call('previewContactIds', { ids });
      await call('importContactIds', {
        ids,
        digest: preview.digest,
        choices: ids.map((id) => ({ id, kind, name: '人工' + id, note: '本地' })),
        confirm: true
      });
      const start = await diff();
      assert.deepEqual([start.names, start.notes, start.total], [2, 2, 2]);
      const batch = {
        digest: start.digest,
        confirm: true,
        changes: [
          { id: '1', name: 'keep', note: 'platform' },
          { id: '2', note: 'keep' }
        ]
      };
      await assert.rejects(call('resolveContactConflicts', { ...batch, confirm: false }));
      await assert.rejects(call('resolveContactConflicts', { ...batch, changes: [...batch.changes, batch.changes[0]] }));
      await assert.rejects(call('resolveContactConflicts', batch, 'example-pusher'));
      let checks = 0;
      await assert.rejects(
        resolveContactConflicts(
          { ...scope, ...batch },
          () => {
            if (++checks === 2) throw Error('权限变化');
          },
          caller
        )
      );
      assert.equal((await diff()).total, 2);
      const result = await call('resolveContactConflicts', batch);
      assert.deepEqual([result.total, result.kept, result.restored], [2, 2, 1]);
      assert.deepEqual(
        (await diff()).items.map((x) => x.conflicts),
        [['name']]
      );
      assert.equal((await call('getContactProfile', { id: '1' })).note, '原备注');
      assert.deepEqual(await raw(), source);
      await assert.rejects(call('resolveContactConflicts', batch));
      const query = { id: result.id, confirm: true };
      await assert.rejects(call('getContactSyncDetails', query, 'second-manager'));
      await assert.rejects(call('undoContactSync', query, 'second-manager'));
      await assert.rejects(call('undoContactSync', { ...query, botId: 'unknown' }));
      await call('undoContactSync', query);
      assert.equal((await diff()).notes, 2);
      await assert.rejects(call('undoContactSync', query));
      const all = await call('resolveContactConflicts', {
        digest: (await diff()).digest,
        confirm: true,
        all: { name: 'platform', note: 'keep' }
      });
      assert.equal((await diff()).total, 0);
      await seed([{ ...source[0], note: '新值' }], true);
      assert.equal((await raw()).length, 55);
      assert.deepEqual((await diff()).items[0].conflicts, ['note']);
      await assert.rejects(call('undoContactSync', { id: all.id, confirm: true }));
      await assert.rejects(pushCall('undoContactSync', { ...scope, id: first.id, snapshot: true, confirm: true }));
      await assert.rejects(
        sync(a, kind, async () => {
          throw Error('mock failure');
        })
      );
      assert.ok((await history()).items.some((x) => x.error));
      assert.equal((await raw()).length, 55);
    });
}
