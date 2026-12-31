import assert from 'node:assert/strict';
import * as client from 'alemonjs-console/client';
import { mailPage, delivery, tickPushes, startPushes, stopPushes } from '../lib/features/contacts/push.js';

export async function pushTests(t, { a, db, withAppContext }) {
  await t.test('逐平台核对社交功能、私聊、群和频道的推送能力绑定', async () => {
    const { socialPlatforms, socialCapabilities, getPushFormats } = await import('alemonjs');
    for (const platform of socialPlatforms) {
      const botId = 'mock-only';
      const social = await client.getSocialCapabilities({ platform, botId });
      const expected = socialCapabilities(platform);
      assert.deepEqual(social.features, expected.features, platform);
      for (const scope of ['user', 'group', 'channel']) {
        const actual = await withAppContext('example-pusher', () => client.getPushCapabilities({ platform, botId, scope }));
        const formats = await getPushFormats(platform, botId, scope);
        assert.deepEqual(actual, JSON.parse(JSON.stringify(formats)), platform + '/' + scope);
        assert.equal(actual.types.includes('text'), actual.supported);
        assert.equal(actual.types.includes('buttons'), actual.buttons !== 'none');
        assert.equal(actual.types.includes('image'), ['native', 'https'].includes(actual.image));
        if (scope === 'user') assert.equal(actual.supported, expected.sendUser);
        if (scope === 'group' && ['discord', 'kook'].includes(platform)) assert.equal(actual.supported, false);
      }
    }
  });
  await (await import('./sync-history.mjs')).syncHistoryTests(t, withAppContext);
  for (const kind of ['friends', 'groups'])
    await t.test(kind + ' 平台同步、人工资料、导入冲突与关联恢复', async () => {
      const { sync } = await import('../lib/features/contacts/index.js');
      const { read } = await import('../lib/infrastructure/storage.js');
      const a = { platform: 'onebot', botId: '978122' };
      const scope = { ...a, kind };
      const id = '0501';
      const call = (method, input = {}, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...scope, ...input }));
      const get = () => call('getContactProfile', { id });
      const update = (p, changes) => call('updateContactProfile', { id, digest: p.digest, confirm: true, ...changes });
      const platform = (name, note, partial = false) => sync(a, kind, async () => ({ rows: name ? [{ id, name, note }] : [], partial }));
      await platform('初始', '平台备注');
      const group = await call('changeContactList', {
        action: 'save',
        name: '客户',
        type: 'group',
        revision: 0,
        confirm: true,
        members: []
      });
      const tags = await call('changeContactList', { action: 'save', name: '重要', type: 'tag', revision: 1, confirm: true, members: [] });
      const groupIds = [group.lists[0].id],
        tagIds = [tags.lists[1].id];
      const before = await get();
      await assert.rejects(call('getContactProfile', { id }, 'example-pusher'));
      await assert.rejects(call('updateContactProfile', { id, digest: before.digest, confirm: true, note: '禁止' }, 'example-pusher'));
      await assert.rejects(update(before, { note: '禁止', tagIds: groupIds }));
      const custom = await update(before, { note: '手动备注', groupIds, tagIds });
      assert.deepEqual(custom.fields, { note: 'manual' });
      assert.ok(custom.lists.every((x) => x.selected));
      await assert.rejects(update(before, { note: '过期覆盖' }));
      await platform('改名', '平台新备注');
      const renamed = await get();
      assert.deepEqual([renamed.name, renamed.note, renamed.synced.note], ['改名', '手动备注', '平台新备注']);
      assert.deepEqual(renamed.conflicts, ['note']);
      assert.equal((await read(a, kind)).items[0].note, '平台新备注');
      const diff = await call('listContactConflicts', { limit: 1 });
      assert.equal(diff.total, 1);
      assert.deepEqual(diff.items[0].conflicts, ['note']);
      assert.equal((await call('listContactConflicts', { offset: 1 })).items.length, 0);
      await assert.rejects(call('listContactConflicts', {}, 'example-pusher'));
      assert.equal((await call('previewDirectoryPush', { groupIds, tagIds })).count, 1);
      await platform('改名', '再次更新');
      await assert.rejects(update(renamed, { name: '旧编辑' }));
      const input = {
        overwrite: true,
        bundle: {
          ...(await call('exportContactBundle')),
          contacts: [{ id, name: '导入名', note: '外部备注' }],
          lists: [{ type: 'tag', name: '外部', members: [id] }]
        }
      };
      const preview = await call('previewContactImport', input);
      assert.equal(preview.protectedFields, 1);
      assert.deepEqual(
        preview.conflictSamples.map((x) => x.decision),
        ['file', 'manual']
      );
      const result = await call('importContactBundle', { ...input, digest: preview.digest, confirm: true });
      await platform('新群名', '新备注');
      const imported = await get();
      assert.deepEqual([imported.name, imported.note, imported.lists.filter((x) => x.selected).length], ['导入名', '手动备注', 3]);
      await call('undoContactImport', { id: result.importId, confirm: true });
      const undone = await get();
      assert.deepEqual([undone.name, undone.note, undone.lists.length], ['新群名', '手动备注', 2]);
      await platform('', '', true);
      assert.equal((await get()).note, '手动备注');
      await platform('', '');
      assert.equal((await call('exportContactBundle')).contacts.length, 0);
      await assert.rejects(call('previewDirectoryPush', { tagIds }));
      await platform('重新出现', '同步备注');
      const back = await get();
      assert.equal(back.note, '手动备注');
      assert.ok(back.lists.every((x) => x.selected));
      const cleared = await update(back, { note: '', tagIds: [] });
      await platform('再改名', '非空值');
      const blank = await get();
      assert.equal(blank.note, '');
      assert.deepEqual(
        blank.lists.map((x) => x.selected),
        [true, false]
      );
      await assert.rejects(update(cleared, { note: null }));
      assert.equal((await update(blank, { note: null })).note, '非空值');
      const manual = await call('previewContactIds', { ids: [id] });
      await call('importContactIds', {
        ids: [id],
        choices: [{ id, kind, name: '手动别名', note: '常用' }],
        digest: manual.digest,
        confirm: true
      });
      await platform('平台别名', '覆盖测试');
      const known = await get();
      assert.deepEqual([known.name, known.note], ['手动别名', '常用']);
      assert.equal((await call('previewContactIds', { ids: [id] })).rows[0].name, kind === 'groups' ? undefined : '手动别名');
      await platform('', '');
      assert.equal((await get()).note, '常用');
      assert.equal((await call('previewDirectoryPush', { groupIds })).count, 1);
    });
  await t.test('修正、撤销、失败导出与跨插件隔离', async () => {
    const scope = { platform: 'onebot', botId: '901772', kind: 'friends' };
    const call = (method, input = {}, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...scope, ...input }));
    const issue = { line: 2, id: '9876543210123457000', reason: 'ID 数值精度不可靠', source: scope, kind: scope.kind };
    const { id } = await call('reportContactFailures', { issues: [issue, { line: 3, id: '101', reason: '资料冲突' }] });
    const changes = [{ index: 0, id: '9876543210123456789' }];
    await assert.rejects(call('previewContactCorrections', { id, changes: [{ index: 0, id: issue.id }] }));
    const { digest } = await call('previewContactCorrections', { id, changes });
    const commit = { id, changes, digest, confirm: true };
    assert.equal((await call('listContactImports', {}, 'second-manager')).total, 0);
    for (const method of ['getContactFailures', 'previewContactCorrections', 'importContactCorrections'])
      await assert.rejects(call(method, commit, 'second-manager'));
    const { importId } = await call('importContactCorrections', commit);
    const rows = async (mode) =>
      (
        await client.readContactTable(
          await withAppContext('segment-manager', () => client.exportContactFailures({ ...scope, id }, 'csv', mode)),
          { format: 'csv' }
        )
      ).rows;
    assert.deepEqual(
      (await rows()).map((x) => x[1]),
      ['101']
    );
    assert.equal((await rows('audit')).length, 2);
    const undo = { id: importId, confirm: true };
    await assert.rejects(call('undoContactImport', undo, 'second-manager'));
    await call('undoContactImport', undo);
    assert.equal((await rows()).length, 2);
  });
  await t.test('跨平台服务器不能通过修正、表格回导或任务重试写入', async () => {
    const scope = { platform: 'qq-bot', botId: '900773', kind: 'groups' };
    const call = (method, input = {}) => withAppContext('segment-manager', () => client[method]({ ...scope, ...input }));
    const bundle = {
      ...(await call('exportContactBundle')),
      source: { platform: 'discord', botId: 'other' },
      contacts: [{ id: '999', name: '频道', note: '', server: true }]
    };
    const { issues } = await call('inspectContactImport', { bundle });
    assert.equal(issues[0].code, 'source_mismatch');
    const { id } = await call('reportContactFailures', { issues });
    await assert.rejects(call('previewContactCorrections', { id, changes: [{ index: 0, id: '999' }] }));
    const out = await client.readContactTable(await client.writeContactFailures(issues), { format: 'csv' });
    out.rows[0][1] = '999';
    assert.equal(client.inspectContactTable(out, { kind: 'groups', source: scope }).bundle, undefined);
    const job = await call('createContactImportJob', { bundle, confirm: true, requestId: 'invalid-server', digest: 'stale' });
    await (await import('../lib/features/contacts/import-jobs.js')).tickContactImports();
    const result = await call('getContactImportJob', { id: job.id });
    assert.equal(result.state, 'failed');
    assert.equal(result.retryable, false);
    assert.equal(result.failedRows, 1);
    await assert.rejects(call('previewContactJobRetry', { id: job.id }));
    assert.deepEqual((await call('exportContactBundle')).contacts, []);
    await call('cancelContactImportJob', { id: job.id, confirm: true });
  });
  await t.test('校验断点、暂停重启、失败重试与在线修正回滚', async () => {
    const scope = { platform: 'telegram', botId: '98713', kind: 'groups' };
    const call = (method, input = {}, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...scope, ...input }));
    const { contactJobs } = await (await import('../lib/infrastructure/sql.js')).sql();
    const { tickContactImports, startContactImports, stopContactImports, changeContactJobState } = await import(
      '../lib/features/contacts/import-jobs.js'
    );
    const contacts = Array.from({ length: 1200 }, (_, i) => ({ id: i === 3 ? '900' : '-' + (20000 + i), name: '群' + i, note: '备注' }));
    const bundle = {
      kind: 'groups',
      source: scope,
      format: 'alemonjs-console.contacts',
      version: 1,
      contacts,
      lists: [{ type: 'tag', name: '外部', members: ['900'] }]
    };
    const input = { bundle, skipInvalid: true };
    const preview = await call('previewContactImport', input);
    const queued = await call('createContactImportJob', { ...input, digest: preview.digest, requestId: 'break', confirm: true });
    const query = { id: queued.id };
    await assert.rejects(call('getContactImportJob', query, 'second-manager'));
    await assert.rejects(call('pauseContactImportJob', query, 'second-manager'));
    await assert.rejects(call('pauseContactImportJob', query, 'example-pusher'));
    await assert.rejects(call('pauseContactImportJob', { ...query, kind: 'friends' }));
    assert.equal((await call('pauseContactImportJob', query)).state, 'paused');
    await stopContactImports();
    await startContactImports();
    await tickContactImports();
    assert.equal((await call('getContactImportJob', query)).state, 'paused');
    let pause;
    const checkpoints = [];
    contactJobs.addHook('afterBulkUpdate', 'pause-at-500', (opts) => {
      if (opts.where.id === query.id && opts.attributes.processed > 0) {
        checkpoints.push(opts.attributes.processed);
        if (opts.attributes.processed === 500 && !pause)
          pause = changeContactJobState({ ...scope, ...query }, true, () => {}, 'segment-manager');
      }
    });
    try {
      await call('resumeContactImportJob', query);
      await tickContactImports();
      assert.equal((await pause).processed, 500);
      assert.equal((await call('exportContactBundle')).contacts.length, 0);
      await stopContactImports();
      await startContactImports();
      assert.equal((await call('getContactImportJob', query)).processed, 500);
      await call('resumeContactImportJob', query);
      await tickContactImports();
      assert.equal(checkpoints.filter((x) => x === 500).length, 1);
    } finally {
      contactJobs.removeHook('afterBulkUpdate', 'pause-at-500');
    }
    const job = await call('getContactImportJob', query);
    assert.equal(job.state, 'completed');
    assert.equal(job.skipped, 1);
    assert.equal(job.accepted, 1199);
    await assert.rejects(call('previewContactJobRetry', query));
    const id = job.importId;
    const correction = { id, changes: [{ index: 0, id: '-900', note: '重试', groups: 'A;B' }] };
    await assert.rejects(call('previewContactCorrections', { id, changes: [{ index: 0, id: '900' }] }));
    const confirm = await call('previewContactCorrections', correction);
    const commit = { ...correction, confirm: true, digest: confirm.digest };
    await assert.rejects(call('importContactCorrections', { ...commit, botId: '98714' }));
    await assert.rejects(call('importContactCorrections', { ...commit, changes: [{ index: 0, id: '-901' }] }));
    const corrected = await call('importContactCorrections', commit);
    await assert.rejects(call('importContactCorrections', commit));
    assert.equal((await call('getContactFailures', { id }))[0].resolvedBy, corrected.importId);
    const out = await call('exportContactBundle');
    assert.equal(out.contacts.length, 1200);
    assert.equal(out.contacts.find((x) => x.id === '-900').note, '重试');
    assert.equal(out.lists.length, 3);
    await call('undoContactImport', { id: corrected.importId, confirm: true });
    assert.equal((await call('getContactFailures', { id }))[0].resolvedBy, undefined);
    assert.equal((await call('exportContactBundle')).contacts.length, 1199);
    const next = {
      bundle: { ...bundle, contacts: [{ id: '-902', name: '补充', note: '' }], lists: [] },
      requestId: 'again',
      confirm: true,
      digest: 'stale'
    };
    const failed = await call('createContactImportJob', next);
    await tickContactImports();
    const retry = { id: failed.id };
    assert.equal((await call('getContactImportJob', retry)).retryable, true);
    const fresh = await call('previewContactJobRetry', retry);
    await assert.rejects(call('retryContactImportJob', { ...retry, confirm: true, digest: 'wrong' }));
    const restart = { ...retry, confirm: true, digest: fresh.digest };
    assert.equal((await call('retryContactImportJob', restart)).retries, 1);
    await assert.rejects(call('retryContactImportJob', restart));
    await tickContactImports();
    assert.equal((await call('getContactImportJob', retry)).state, 'completed');
    assert.equal((await contactJobs.findByPk(failed.id)).get('payload'), null);
    assert.equal((await call('exportContactBundle')).contacts.length, 1200);
  });

  await t.test('混合错误、失败重导、后台进度、取消、恢复与重复请求', async () => {
    const scope = { platform: 'telegram', botId: '98701', kind: 'groups' };
    const call = (method, input = {}, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...scope, ...input }));
    const { contactJobs } = await (await import('../lib/infrastructure/sql.js')).sql();
    const { tickContactImports, startContactImports, stopContactImports, cancelContactImportJob } = await import(
      '../lib/features/contacts/import-jobs.js'
    );
    const csv =
      'ID,名称,备注,分组,标签\n-100,有效,正常,测试,普通\n123,错误,修正备注,错误组,标签甲\n-101,坏标签,备注,不能残留,' + '长'.repeat(49);
    const sheet = await client.readContactTable(new TextEncoder().encode(csv), { format: 'csv' });
    const mapped = client.inspectContactTable(sheet, { kind: scope.kind, skipInvalid: true });
    assert.equal(mapped.issues.length, 1);
    assert.equal(mapped.bundle.contacts.length, 2);
    assert.equal(
      mapped.bundle.lists.some((x) => x.name === '不能残留'),
      false
    );
    const input = { skipInvalid: true, bundle: mapped.bundle, lines: mapped.lines, rowIssues: mapped.issues };
    const preview = await call('inspectContactImport', input);
    assert.deepEqual(
      preview.issues.map((x) => x.line),
      [3, 4]
    );
    assert.equal(preview.preview.added, 1);
    assert.equal((await call('inspectContactImport', { ...input, skipInvalid: false })).preview, undefined);
    const result = await call('importContactBundle', { ...input, digest: preview.preview.digest, confirm: true });
    const history = await call('listContactImports');
    assert.equal(history.items[0].status, 'partial');
    assert.equal(history.items[0].failed, 2);
    assert.equal((await call('exportContactBundle')).lists.length, 2);
    const retry = await client.readContactTable(await call('exportContactFailures', { id: result.importId }), { format: 'csv' });
    retry.rows[0][retry.headers.indexOf('ID')] = '-123';
    retry.rows[1][retry.headers.indexOf('标签')] = '修正';
    const bundle = client.mapContactTable(retry, { kind: 'groups' });
    assert.equal(bundle.contacts.length, 2);
    assert.equal(bundle.contacts[0].note, '修正备注');
    const next = await call('previewContactImport', { bundle });
    await call('importContactBundle', { bundle, digest: next.digest, confirm: true });
    assert.equal((await call('exportContactBundle')).contacts.length, 3);
    await call('undoContactImport', { id: result.importId, confirm: true });
    assert.equal((await call('exportContactBundle')).contacts.length, 2);
    const bulk = {
      ...bundle,
      contacts: Array.from({ length: 1550 }, (_, i) => ({ id: '-' + (i + 10000), name: '测试' + i, note: '' })),
      lists: []
    };
    const digest = (await call('previewContactImport', { bundle: bulk })).digest;
    const submit = (requestId) => call('createContactImportJob', { bundle: bulk, digest, confirm: true, requestId });
    await stopContactImports();
    try {
      const queued = await submit('queued');
      assert.equal((await submit('queued')).id, queued.id);
      await assert.rejects(call('createContactImportJob', { bundle: bulk, confirm: true, requestId: 'queued', digest: 'changed' }));
      assert.equal((await call('cancelContactImportJob', { id: queued.id, confirm: true })).state, 'cancelled');
      const cancel = await submit('running');
      let stopped;
      contactJobs.addHook('afterBulkUpdate', 'cancel-at-500', (opts) => {
        if (opts.attributes.processed === 500 && !stopped)
          stopped = cancelContactImportJob({ ...scope, id: cancel.id, confirm: true }, () => {}, 'segment-manager');
      });
      try {
        await startContactImports();
        await tickContactImports();
        assert.equal((await stopped).state, 'cancelled');
        assert.equal((await call('getContactImportJob', { id: cancel.id })).processed, 500);
        assert.equal((await call('exportContactBundle')).contacts.length, 2);
      } finally {
        contactJobs.removeHook('afterBulkUpdate', 'cancel-at-500');
      }
      await stopContactImports();
      const recover = await submit('recover');
      const friends = { kind: 'friends', bundle: { ...bulk, kind: 'friends', contacts: [{ id: '123456', name: '好友', note: '同账号' }] } };
      const friendPreview = await call('previewContactImport', friends);
      const friendJob = await call('createContactImportJob', {
        ...friends,
        digest: friendPreview.digest,
        confirm: true,
        requestId: 'friends'
      });

      await contactJobs.update({ state: 'running', processed: 500 }, { where: { id: recover.id } });
      await startContactImports();
      await tickContactImports();
      await tickContactImports();
      assert.equal((await call('getContactImportJob', { id: friendJob.id, kind: 'friends' })).state, 'completed');
      assert.equal((await call('exportContactBundle', { kind: 'friends' })).contacts[0].name, '好友');
      const end = await call('getContactImportJob', { id: recover.id });
      assert.equal(end.state, 'completed');
      assert.equal(end.accepted, 1550);
      assert.equal((await call('listContactImportJobs')).total, 3);
      assert.equal((await contactJobs.findByPk(end.id)).get('payload'), null);
      await assert.rejects(call('cancelContactImportJob', { id: end.id, confirm: true }));
      await assert.rejects(call('getContactImportJob', { id: end.id, botId: '98702' }));
      await call('undoContactImport', { id: end.importId, confirm: true });
      assert.equal((await call('exportContactBundle')).contacts.length, 2);
    } finally {
      await startContactImports();
    }
  });

  await t.test('模板版本与权限、失败明细、导入记录、撤销和冲突保护', async () => {
    const scope = { platform: 'onebot', botId: '96202', kind: 'friends' };
    const call = (method, input = {}, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...scope, ...input }));
    const change = {
      action: 'save',
      revision: 0,
      name: '会员',
      preset: { options: { format: 'csv' }, mapping: { id: '会员号', tags: '喜好' } }
    };
    await assert.rejects(call('changeContactTemplate', change, 'example-pusher'));
    const {
      items: [template]
    } = await call('changeContactTemplate', change);
    await assert.rejects(call('changeContactTemplate', change));
    assert.equal((await call('listContactTemplates')).items[0].mapping.id, '会员号');
    assert.equal((await call('listContactTemplates', { kind: 'groups' })).items.length, 0);
    await call('changeContactTemplate', { action: 'delete', revision: 1, id: template.id, confirm: true });
    const issues = [{ line: 5, id: '=SUM(1)', reason: '缺少必填值' }];
    const failure = await call('reportContactFailures', { format: 'csv', fileName: 'a.csv', issues });
    assert.deepEqual(await call('getContactFailures', { id: failure.id }), issues);
    await assert.rejects(call('getContactFailures', { id: failure.id, botId: '999' }));
    assert.ok(new TextDecoder().decode(await call('exportContactFailures', { id: failure.id })).includes("'=SUM(1)"));
    const bundle = {
      format: 'alemonjs-console.contacts',
      version: 1,
      kind: 'friends',
      source: scope,
      contacts: [{ id: '001', name: '初始', note: '备注' }],
      lists: [{ name: '原组', type: 'group', members: ['001'] }]
    };
    const add = async (bundle) => {
      const input = { bundle, overwrite: true };
      const { digest } = await call('previewContactImport', input);
      return (await call('importContactBundle', { ...input, digest, confirm: true, fileName: '客户.xlsx', format: 'xlsx' })).importId;
    };
    const first = await add(bundle);
    const second = await add({ ...bundle, contacts: [{ id: '001', name: '重命名', note: '新备注' }] });
    const third = await add({ ...bundle, contacts: [{ id: '002', name: '其它', note: '' }], lists: [] });
    const undo = (id) => call('undoContactImport', { id, confirm: true });
    await assert.rejects(undo(first));
    await assert.rejects(call('undoContactImport', { id: second, confirm: true }, 'example-pusher'));
    await assert.rejects(call('undoContactImport', { id: second, kind: 'groups', confirm: true }));
    assert.equal((await undo(second)).status, 'undone');
    await assert.rejects(undo(second));
    assert.equal((await call('exportContactBundle')).contacts.find((x) => x.id === '001').note, '备注');
    await undo(first);
    const out = await call('exportContactBundle');
    assert.deepEqual(
      out.contacts.map((x) => x.id),
      ['002']
    );
    assert.equal(out.lists.length, 0);
    const history = await call('listContactImports', { limit: 2 });
    assert.equal(history.items.length, 2);
    assert.equal(history.total, 4);
    await undo(third);
  });

  await t.test('好友和群聊名单往返、备注冲突、关联及导入保护', async () => {
    const { save } = await import('../lib/infrastructure/storage.js');
    const call = (method, input, app = 'segment-manager') => withAppContext(app, () => client[method](input));
    for (const kind of ['friends', 'groups']) {
      const src = { platform: 'onebot', botId: '86201', kind },
        dest = { ...src, botId: '86202' };
      const ids = ['001', '98765432101234567890'];
      const seed = (scope, ids, note) =>
        save({ ...scope, updatedAt: Date.now(), items: ids.map((id) => ({ id, name: '名称' + id, note })) });
      await seed(src, ids, '测试,备注\n🍋');
      await seed(dest, ['001', '002'], '本地');
      const add = (scope, type, members, revision) =>
        call('changeContactList', { ...scope, revision, action: 'save', type, name: '订阅', members, confirm: true });
      await add(src, 'group', ids, 0);
      await add(src, 'tag', ids, 1);
      const destList = await add(dest, 'group', ['002'], 0);
      const bundle = await call('exportContactBundle', src);
      assert.equal(bundle.contacts.length, 2);
      for (const format of ['xlsx', 'csv']) {
        const data = await withAppContext('segment-manager', () => client.exportContactTable(src, { format }));
        const table = await client.readContactTable(data, { format });
        const imported = client.mapContactTable(table, { kind });
        const p = await call('previewContactImport', { ...dest, bundle: imported });
        assert.equal(p.links, 4);
        assert.equal(p.added, 1);
      }

      const input = { ...dest, bundle };
      const preview = await call('previewContactImport', input);
      assert.deepEqual([preview.created, preview.links, preview.added, preview.conflicts], [1, 4, 1, 1]);
      assert.equal((await call('exportContactBundle', dest)).lists.length, 1);
      const commit = { ...input, confirm: true, digest: preview.digest };
      await assert.rejects(call('importContactBundle', commit, 'example-pusher'));
      await assert.rejects(call('importContactBundle', { ...commit, overwrite: true }));
      await assert.rejects(call('importContactBundle', { ...commit, confirm: false }));
      await assert.rejects(call('previewContactImport', { ...input, bundle: { ...bundle, kind: 'members' } }));
      await assert.rejects(
        call('previewContactImport', { ...input, bundle: { ...bundle, contacts: [...bundle.contacts, bundle.contacts[0]] } })
      );
      const { importContactBundle } = await import('../lib/features/contacts/transfer.js');
      let checks = 0;
      await assert.rejects(
        importContactBundle(commit, () => {
          if (++checks === 2) throw Error('授权已失效');
        }),
        /授权已失效/
      );
      assert.equal((await call('listManualContacts', dest))[kind].length, 0);
      assert.equal((await call('listContactLists', dest)).lists.length, 1);
      await call('importContactBundle', commit);
      await assert.rejects(call('importContactBundle', commit));
      const merged = await call('exportContactBundle', dest);
      assert.equal(merged.contacts.length, 3);
      assert.equal(merged.contacts.find((x) => x.id === '001').note, '本地');
      assert.equal(merged.contacts.find((x) => x.id === ids[1]).note, '测试,备注\n🍋');
      const lists = await call('listContactLists', dest);
      assert.equal(lists.lists[0].id, destList.lists[0].id);
      assert.deepEqual(lists.lists[0].members, ['001', '002', ids[1]]);
      assert.equal((await call('previewDirectoryPush', { ...dest, tagIds: [lists.lists[1].id] })).count, 2);
      const replace = { ...input, overwrite: true };
      const next = await call('previewContactImport', replace);
      assert.equal(next.links, 0);
      await call('importContactBundle', { ...replace, confirm: true, digest: next.digest });
      assert.equal((await call('exportContactBundle', dest)).contacts.find((x) => x.id === '001').note, '测试,备注\n🍋');
    }
    const source = { platform: 'qq-bot', botId: '86201', kind: 'groups' };
    await save({ ...source, updatedAt: Date.now(), items: [{ id: 'guild', name: '频道', note: '' }] });
    const server = { ...source, botId: '86202', bundle: await call('exportContactBundle', source) };
    const plan = await call('previewContactImport', server);
    await call('importContactBundle', { ...server, digest: plan.digest, confirm: true });
    await assert.rejects(call('previewDirectoryPush', { ...source, botId: '86202' }));
  });

  await t.test('批量识别、重号、人工名单隔离、重同步和无列表推送预览', async () => {
    const { save } = await import('../lib/infrastructure/storage.js');
    const bot = { platform: 'onebot', botId: '9790' };
    const call = (method, input = {}, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...bot, ...input }));
    const seed = (kind, ids) => save({ ...bot, kind, updatedAt: Date.now(), items: ids.map((id) => ({ id, name: id, note: '' })) });
    await seed('friends', ['001', '2']);
    await seed('groups', ['3', '2']);
    await save({ ...bot, kind: 'recent', updatedAt: Date.now(), items: [{ scope: 'group', id: 'session', name: '群会话', note: '' }] });
    const history = await call('previewContactIds', { ids: 'session', recent: true });
    assert.equal(history.rows[0].source, 'recent');
    assert.equal(history.rows[0].kind, 'groups');
    assert.equal((await call('previewContactIds', { ids: 'session' })).rows[0].source, 'unknown');
    const server={platform:'discord',botId:'9791'};
    await save({...server,kind:'recent',updatedAt:Date.now(),items:[
      {scope:'group',id:'987',name:'频道',note:'',destination:{scope:'channel',id:'987',guildId:'123'}},
      {scope:'group',id:'988',name:'旧频道',note:''}
    ]});
    const special=await call('previewContactIds',{...server,ids:'987 988',recent:true});
    assert.ok(special.rows.every(r=>!r.kind&&r.source==='conversation'));
    const ids = '001，2 3;Abc、001';
    const p = await call('previewContactIds', { ids });
    assert.deepEqual(
      p.rows.map((x) => x.source),
      ['directory', 'conflict', 'directory', 'unknown']
    );
    assert.equal(p.duplicates, 1);
    const input = {
      ids,
      digest: p.digest,
      choices: [
        { kind: 'friends', id: '001' },
        { kind: 'groups', id: 'Abc', name: '自建群' }
      ],
      confirm: true
    };
    await assert.rejects(call('importContactIds', input, 'example-pusher'));
    await assert.rejects(call('importContactIds', { ...input, choices: [{ id: 'outside', kind: 'groups' }] }));
    const book = await call('importContactIds', input);
    await assert.rejects(call('importContactIds', input));
    assert.equal((await call('listManualContacts', { botId: '9791' })).groups.length, 0);
    assert.equal((await call('previewDirectoryPush', { kind: 'friends' })).count, 2);
    await seed('friends', []);
    assert.equal((await call('previewDirectoryPush', { kind: 'friends' })).items[0].id, '001');
    await call('removeManualContacts', { revision: book.revision, kind: 'groups', ids: ['Abc'], confirm: true });
    assert.equal((await call('previewDirectoryPush', { kind: 'groups' })).count, 2);
    const tg = { platform: 'telegram', ids: ['9999999999999999999', '-1234', 'bad'] };
    const result = await call('previewContactIds', tg);
    assert.deepEqual(
      result.rows.map((x) => x.kind),
      ['friends', 'groups', undefined]
    );
    await call('importContactIds', {
      ...tg,
      digest: result.digest,
      choices: result.rows.slice(0, 2).map(({ id, kind }) => ({ id, kind })),
      confirm: true
    });
    const { savedAccounts } = await import('../lib/infrastructure/storage.js');
    assert.ok((await savedAccounts()).some((a) => a.platform === 'telegram' && a.botId === bot.botId));
    assert.equal((await call('listFriends', { platform: 'telegram' })).items[0].manual, true);
    const tag = await call('changeContactList', {
      platform: 'telegram',
      kind: 'groups',
      action: 'save',
      revision: 0,
      name: '人工',
      members: ['-1234'],
      type: 'tag',
      confirm: true
    });
    assert.equal(
      (await call('previewDirectoryPush', { platform: 'telegram', kind: 'groups', tagIds: [tag.lists[0].id] })).items[0].id,
      '-1234'
    );
  });
  await t.test('分组与标签交集、跨账号隔离、排除、同步和名单版本保护', async () => {
    const { save } = await import('../lib/infrastructure/storage.js');
    const bot = { platform: 'onebot', botId: '9802' };
    const call = (method, input, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...bot, ...input }));
    for (const kind of ['friends', 'groups']) {
      const sync = () =>
        save({ ...bot, kind, updatedAt: Date.now(), items: ['1', '2', '3', '4'].map((id) => ({ id, name: '测试' + id, note: '' })) });
      await sync();
      let book = await call('listContactLists', { kind });
      assert.equal(book.lists.length, 0);
      const add = async (type, name, members) => {
        book = await call('changeContactList', { kind, revision: book.revision, action: 'save', type, name, members, confirm: true });
        return book.lists.at(-1).id;
      };
      const g = await add('group', '活动组', ['1', '2', '3']);
      const t1 = await add('tag', '订阅', ['1', '2', '4']);
      const t2 = await add('tag', '内部', ['2', '3']);
      const filter = { kind, groupIds: [g], tagIds: [t1, t2], excludeIds: ['3'] };
      await sync();
      const p = await call('previewDirectoryPush', filter);
      assert.deepEqual(
        p.items.map((x) => x.id),
        ['1', '2']
      );
      assert.equal(p.excluded, 1);
      assert.equal((await call('previewDirectoryPush', { ...filter, tagMode: 'all' })).count, 1);
      assert.equal((await call('previewDirectoryPush', { kind, excludeIds: ['2'] })).count, 3);
      await assert.rejects(call('previewDirectoryPush', { kind, tagIds: ['unknown'] }));
      await assert.rejects(call('previewDirectoryPush', { ...filter, excludeIds: ['1', '2', '3'] }));
      assert.equal((await call('listContactLists', { kind, botId: '42' })).lists.length, 0);
      const task = {
        ...filter,
        snapshot: p.snapshot,
        count: p.count,
        requestId: 'selected-' + kind,
        confirm: true,
        blocks: [{ type: 'text', text: '通知' }],
        scheduleAt: Date.now() + 3600000
      };
      await call('createDirectoryPush', task);
      const j = await call('getPush', { requestId: task.requestId });
      assert.deepEqual(
        j.items.map((x) => x.target.id),
        ['1', '2']
      );
      await call('cancelPush', { requestId: task.requestId, revision: j.revision, confirm: true });
      const remove = { kind, revision: book.revision, action: 'delete', id: g, confirm: true };
      await assert.rejects(call('changeContactList', remove, 'example-pusher'));
      await assert.rejects(call('changeContactList', { ...remove, revision: 0 }));
      await call('changeContactList', remove);
      await assert.rejects(call('createDirectoryPush', { ...task, requestId: 'changed-' + kind }));
    }
  });
  await t.test('账号间隔和滚动分钟额度跨调用者、气泡和重启共享', async (t) => {
    const bot = { platform: 'onebot', botId: '9803' };
    const call = (method, input, app = 'segment-manager') => withAppContext(app, () => client[method]({ ...bot, ...input }));
    const policy = { intervalMs: 5000, perMinute: 2, revision: 0, confirm: true };
    await assert.rejects(call('setPushRate', policy, 'example-pusher'));
    await call('setPushRate', policy);
    await assert.rejects(call('setPushRate', policy));
    let now = Date.now(),
      sent = [];
    const clock = t.mock.method(Date, 'now', () => now);
    t.mock.method(delivery, 'online', async () => true);
    t.mock.method(delivery, 'prepare', async (j) => j.blocks.map((_, k) => async () => !!sent.push(j.requestId + '-' + k)));
    const cmd = {
      targets: [{ scope: 'user', id: '22' }],
      blocks: [
        { type: 'text', text: 'A' },
        { type: 'text', text: 'B', newBubble: true }
      ],
      requestId: 'rate-a',
      confirm: true
    };
    try {
      const first = await call('createPush', cmd);
      assert.equal(first.items[0].confirmed, 1);
      assert.equal(first.state, 'pending');
      await stopPushes();
      await startPushes();
      now += 5000;
      await tickPushes();
      await tickPushes();
      assert.deepEqual(sent, ['rate-a-0', 'rate-a-1']);
      const second = await call('createPush', { ...cmd, blocks: cmd.blocks.slice(0, 1), requestId: 'rate-b' }, 'example-pusher');
      assert.equal(second.items[0].nextAt, now + 55000);
      now += 55000;
      await tickPushes();
      await tickPushes();
      assert.deepEqual(sent, ['rate-a-0', 'rate-a-1', 'rate-b-0']);
    } finally {
      clock.mock.restore();
    }
  });
  await t.test('全量推送跨页分批、名单变化与重复提交保护', async () => {
    const { save } = await import('../lib/infrastructure/storage.js');
    const bot = { platform: 'onebot', botId: '9801' };
    const call = (method, input) => withAppContext('example-pusher', () => client[method]({ ...bot, ...input }));
    for (const kind of ['friends', 'groups']) {
      const items = Array.from({ length: 205 }, (_, i) => ({ id: String(i + 1), name: '联系人' + i, note: '' }));
      const sync = (rows) => save({ ...bot, kind, items: rows, updatedAt: Date.now() });
      await sync(items);
      const { snapshot, count } = await call('previewDirectoryPush', { kind });
      assert.equal(count, 205);
      const input = {
        kind,
        snapshot,
        count,
        requestId: 'all-' + kind,
        confirm: true,
        blocks: [{ type: 'text', text: '测试' }],
        scheduleAt: Date.now() + 3600000
      };
      await sync(items.slice(1));
      await assert.rejects(call('createDirectoryPush', input));
      await assert.rejects(call('getPush', { requestId: input.requestId }));
      await sync(items);
      const reply = await call('createDirectoryPush', input);
      assert.equal(reply.batchIds.length, 3);
      const history = await mailPage(bot);
      const mail = history.items.find(x => x.requestId === input.requestId);
      assert.equal(history.total, kind === 'friends' ? 1 : 2);
      assert.deepEqual(mail.batches.map(x => x.requestId), reply.batchIds);
      assert.deepEqual(mail.message, input.blocks);
      assert.equal(mail.items.length, 205);
      assert.equal((await mailPage({ ...bot, limit: 1 })).items.length, 1);
      await sync(items.slice(1));
      assert.equal((await call('createDirectoryPush', input)).duplicate, true);
      const ids = [];
      for (const [i, requestId] of reply.batchIds.entries()) {
        const job = await call('getPush', { requestId });
        assert.equal(job.items.length, [100, 100, 5][i]);
        assert.ok(job.items.every((x) => x.target.scope === (kind === 'friends' ? 'user' : 'group')));
        ids.push(...job.items.map((x) => x.target.id));
        await call('cancelPush', { requestId, revision: job.revision, confirm: true });
      }
      assert.equal(new Set(ids).size, 205);
      const archived = (await mailPage(bot)).items.find(x => x.requestId === input.requestId);
      assert.deepEqual(archived.message, input.blocks);
      assert.equal(archived.state, 'cancelled');
      assert.equal(archived.items.length, 205);
    }
    await assert.rejects(call('previewDirectoryPush', { platform: 'discord', kind: 'groups' }));
  });
  await t.test('插件推送排队和读取记录期间撤权均阻止返回', async (t) => {
    const { config } = await import('../lib/app/config.js');
    const { pushCall } = await import('../lib/features/contacts/push.js');
    const caller = 'temporary-pusher';
    const apps = config().pushers;
    apps.push(caller);
    const pending = pushCall('listPushes', {}, caller);
    apps.pop();
    await assert.rejects(pending, /推送授权已失效/);
    const { campaigns } = await db.sql();
    const read = campaigns.findAndCountAll.bind(campaigns);
    t.mock.method(campaigns, 'findAndCountAll', async options => {
      const result = await read(options);
      apps.pop();
      return result;
    });
    apps.push(caller);
    await assert.rejects(pushCall('listPushes', {}, caller), /推送授权已失效/);
  });
  await t.test('推送批次、断点续发、权限隔离、自动重试和中断恢复', async (t) => {
    // A timer tick already in flight may have queried the old deadline.
    // Drain it, then poll again with the current clock and committed rows.
    const poll = async () => {
      await tickPushes();
      await tickPushes();
    };
    const call = (method, input, app = 'example-pusher') => withAppContext(app, () => client[method]({ ...a, ...input }));
    const base = {
      requestId: 'partial-1',
      targets: [{ scope: 'group', id: '17' }],
      blocks: [
        { type: 'text', text: 'A' },
        { type: 'text', text: 'B', newBubble: true }
      ],
      confirm: true
    };
    const capabilities = await call('getPushCapabilities', { scope: 'group' });
    assert.equal(capabilities.image, 'native');
    assert.equal(capabilities.buttons, 'none');
    assert.ok(capabilities.types.includes('mention'));
    await assert.rejects(
      call('createPush', {
        ...base,
        requestId: 'blocked-buttons',
        blocks: [{ type: 'buttons', items: [{ label: '执行', kind: 'command', value: 'help' }] }]
      })
    );
    await assert.rejects(call('getPush', { requestId: 'blocked-buttons' }));
    await assert.rejects(
      call('createPush', {
        ...base,
        requestId: 'blocked-inline',
        blocks: [{ type: 'markdown', items: [{ kind: 'button', text: '执行', value: 'help' }] }]
      })
    );
    const sent = [];
    const prepare = delivery.prepare;
    t.mock.method(delivery, 'prepare', async (j, to) => (await prepare(j, to)).map((_, k) => async () => sent.push(to.id + '-' + k) !== 2));
    let online = true;
    t.mock.method(delivery, 'online', async () => online);
    const partial = await call('createPush', base);
    assert.equal(partial.state, 'unconfirmed');
    assert.equal(partial.items[0].confirmed, 1);
    assert.equal(partial.items[0].total, 2);
    assert.equal((await call('createPush', base)).revision, partial.revision);
    await assert.rejects(call('createPush', { ...base, maxRetries: 1 }));
    await assert.rejects(call('getPush', base, 'other-pusher'));
    assert.equal((await call('listPushes', {}, 'other-pusher')).total, 0);
    const change = { ...base, revision: partial.revision, index: 0 };
    await assert.rejects(call('retryPush', change));
    await call('retryPush', { ...change, acceptDuplicateRisk: true });
    await poll();
    assert.equal((await call('getPush', base)).state, 'confirmed');
    assert.deepEqual(sent, ['17-0', '17-1', '17-1']);
    const batch = { ...base, requestId: 'batch-1', targets: [...base.targets, ...base.targets, { scope: 'user', id: '88' }] };
    assert.equal((await call('createPush', batch)).items.length, 2);
    await poll();
    await poll();
    assert.equal((await call('getPush', batch)).state, 'confirmed');
    assert.deepEqual(sent.slice(-4), ['17-0', '17-1', '88-0', '88-1']);
    online = false;
    const offline = { ...base, requestId: 'offline-1', maxRetries: 1 };
    const waiting = await call('createPush', offline);
    assert.equal(waiting.items[0].automatic, 1);
    const clock = t.mock.method(Date, 'now', () => waiting.items[0].nextAt + 1);
    try {
      await poll();
    } finally {
      clock.mock.restore();
    }
    const failed = await call('getPush', offline);
    assert.equal(failed.state, 'failed');
    await assert.rejects(call('retryPush', { ...offline, revision: waiting.revision }));
    online = true;
    await call('retryPush', { ...offline, revision: failed.revision });
    await poll();
    assert.equal((await call('getPush', offline)).state, 'confirmed');
    const isolated = { ...batch, requestId: 'single-recipient-retry', maxRetries: 0 };
    const original = delivery.prepare;
    const failOne = t.mock.method(delivery, 'prepare', async (job, target) => {
      if (target.id === '88') throw Error('模拟准备失败');
      return original(job, target);
    });
    try {
      await call('createPush', isolated);
      await poll();
      const mail = (await mailPage(a)).items.find(x => x.requestId === isolated.requestId);
      assert.deepEqual(mail.items.map(i => i.state), ['confirmed', 'failed']);
      const before = sent.length;
      failOne.mock.restore();
      await call('retryPush', { ...isolated, revision: mail.batches[0].revision, index: 1 });
      await poll();
      assert.deepEqual(sent.slice(before), ['88-0', '88-1']);
      const history = (await mailPage(a)).items.filter(x => x.requestId === isolated.requestId);
      assert.equal(history.length, 1);
      assert.equal(history[0].state, 'confirmed');
      assert.deepEqual(history[0].message, isolated.blocks);
    } finally {
      failOne.mock.restore();
    }
    const scheduled = { ...batch, requestId: 'future-1', scheduleAt: Date.now() + 3600000 };
    const future = await call('createPush', scheduled);
    assert.equal(future.state, 'scheduled');
    await stopPushes();
    const { campaigns } = await db.sql();
    const row = (await campaigns.findAll({ where: { state: 'waiting' } })).find(
      (r) => JSON.parse(r.get('payload')).requestId === scheduled.requestId
    );
    const job = JSON.parse(row.get('payload'));
    job.items[0].state = 'sending';
    await row.update({ state: 'sending', payload: JSON.stringify(job) });
    await startPushes();
    const current = await call('getPush', scheduled);
    assert.deepEqual(
      current.items.map((i) => i.state),
      ['unconfirmed', 'waiting']
    );
    assert.equal((await call('cancelPush', { ...scheduled, revision: current.revision })).state, 'cancelled');
    await row.reload();
    assert.equal(JSON.parse(row.get('payload')).blocks, undefined);
  });
}
