import assert from 'node:assert/strict';
import test from 'node:test';
import { readContactTable, writeContactTable, mapContactTable } from 'alemonjs-console/client';
import { utils, write } from 'xlsx';
const csv = async (s, o = {}) => readContactTable(new TextEncoder().encode(s), { format: 'csv', ...o });
const source = { platform: 'qq-bot', botId: '001' };
for (const format of ['xlsx', 'csv'])
  test(format + ' 名单完整往返、空分组、未匹配、公式防护', async () => {
    const bundle = {
      format: 'alemonjs-console.contacts',
      version: 1,
      kind: 'groups',
      source,
      contacts: [
        { id: '001', name: '=1+2', note: '@备注,"引号"\n第二行', server: true },
        { id: '981234567890123456789', name: '群二', note: "'原文" },
        { id: '-123', name: '+测试', note: '保留空格 ' }
      ],
      lists: [
        { type: 'group', name: '北京,上海', members: ['001', '丢失'] },
        { type: 'group', name: '空', members: [] },
        { type: 'tag', name: 'a|b', members: ['001', '-123'] }
      ]
    };
    const bytes = await writeContactTable(bundle, { format, headers: { id: '迁移序号' } });
    if (format === 'csv') assert.ok(new TextDecoder().decode(bytes).includes("'=1+2"));
    const table = await readContactTable(bytes, { format });
    const out = mapContactTable(table, { kind: 'groups', mapping: { id: '迁移序号' } });
    assert.deepEqual(out.contacts, bundle.contacts);
    assert.deepEqual(out.source, source);
    assert.deepEqual(
      out.lists.sort((a, b) => a.name.localeCompare(b.name)),
      bundle.lists.sort((a, b) => a.name.localeCompare(b.name))
    );
    assert.throws(() => mapContactTable(table, { kind: 'friends', mapping: { id: 0 } }));
  });
test('外部 CSV 非首行表头、字段映射、分隔符与重复 ID', async () => {
  const table = await csv('说明\n外部号;对象;归属;标记;其它\n001;李;甲/乙;A;忽略\n001;李;乙;B;忽略', { headerRow: 2 });
  const mapping = { id: '外部号', name: 1, groups: '归属', tags: '标记' };
  const b = mapContactTable(table, { kind: 'friends', mapping, separator: '/' });
  assert.equal(b.contacts.length, 1);
  assert.deepEqual(
    b.lists.map((x) => x.name),
    ['甲', '乙', 'A', 'B']
  );
  assert.throws(() => mapContactTable(table, { kind: 'friends', mapping: { ...mapping, note: 1 } }));
  const bad = await csv('ID,名称\n01,A\n01,B');
  assert.throws(() => mapContactTable(bad, { kind: 'friends' }), /冲突/);
  const gb = await readContactTable(Uint8Array.from([73, 68, 44, 195, 251, 179, 198, 10, 49, 44, 214, 208]), {
    format: 'csv',
    encoding: 'gb18030'
  });
  assert.equal(mapContactTable(gb, { kind: 'friends' }).contacts[0].name, '中');
});
for (const format of ['xls', 'xlsx'])
  test(format + ' 工作表切换、数值格式与超长数值拒绝', async () => {
    const wb = utils.book_new();
    utils.book_append_sheet(wb, utils.aoa_to_sheet([['说明']]), '首页');
    const sheet = utils.aoa_to_sheet([
      ['QQ', '备注'],
      [123, '中文']
    ]);
    sheet.A2.z = '000000';
    utils.book_append_sheet(wb, sheet, '名单');
    utils.book_append_sheet(wb, utils.aoa_to_sheet([['ID'], [1234567890123456]]), '错误');
    const data = write(wb, { bookType: format, type: 'buffer' });
    const table = await readContactTable(data, { format, sheet: '名单' });
    assert.equal(table.sheets.length, 3);
    assert.equal(mapContactTable(table, { kind: 'friends' }).contacts[0].id, '000123');
    const bad = await readContactTable(data, { format, sheet: '错误' });
    assert.throws(() => mapContactTable(bad, { kind: 'friends' }), /精度/);
  });
test('模板按表头重排，收集所有错误并导出行号', async () => {
  const { createMappingPreset, applyMappingPreset, inspectContactTable, writeContactFailures } = await import('alemonjs-console/client');
  const input = await csv('外部号,昵称\n001,甲');
  const preset = createMappingPreset(input, { format: 'csv' }, { id: 0, name: 1 });
  const reordered = await csv('昵称,外部号\n甲,001');
  const mapping = applyMappingPreset(reordered, preset);
  assert.equal(mapping.id, 1);
  assert.throws(() => applyMappingPreset({ ...reordered, headers: ['昵称', '未知'] }, preset));
  const data = await csv('昵称,外部号\n甲,\n乙,1.23E+18\n丙,1');
  const report = inspectContactTable(data, { kind: 'friends', mapping });
  assert.equal(report.bundle, undefined);
  assert.deepEqual(
    report.issues.map((x) => x.line),
    [2, 3]
  );
  for (const format of ['xlsx', 'csv']) {
    const out = await readContactTable(await writeContactFailures(report.issues, format), { format });
    assert.equal(out.rows.length, 2);
    assert.equal(out.rows[1][0], '3');
  }
});

test('失真 ID 不回填，待修正文件保留来源，审计文件禁止导入', async () => {
  const { inspectContactTable, writeContactFailures, contactCorrectionDraft } = await import('alemonjs-console/client');
  const wb = utils.book_new();
  const sheet = utils.aoa_to_sheet([
    ['ID', '名称'],
    [Number('9876543210123456789'), '数值'],
    [123, '公式'],
    ['a'.repeat(257), '超长']
  ]);
  sheet.A3.f = '100+23';
  utils.book_append_sheet(wb, sheet, '名单');
  const { issues } = inspectContactTable(await readContactTable(write(wb, { type: 'buffer', bookType: 'xlsx' }), { format: 'xlsx' }), {
    kind: 'friends',
    source
  });
  assert.deepEqual(
    issues.map((x) => x.code),
    Array(3).fill('unsafe_id')
  );
  assert.equal(issues[2].id, '');
  assert.equal(contactCorrectionDraft(issues, 0).id, '');
  assert.equal(contactCorrectionDraft([{ ...issues[0], resolvedBy: 'done' }], 0), undefined);
  assert.equal(contactCorrectionDraft([{ ...issues[0], code: 'source_mismatch' }], 0), undefined);
  for (const format of ['xlsx', 'csv']) {
    const output = await readContactTable(await writeContactFailures(issues, format), { format });
    assert.ok(output.rows.every((x) => !x[1]));
    const inspect = () => inspectContactTable(output, { kind: 'friends', skipInvalid: true });
    assert.equal(inspect().bundle, undefined);
    output.rows[0][1] = issues[0].id;
    assert.equal(inspect().bundle, undefined);
    output.rows[0][1] = '9876543210123456789';
    assert.equal(inspect().bundle.contacts[0].id, '9876543210123456789');
    assert.deepEqual(inspect().bundle.source, source);
    const audit = await readContactTable(await writeContactFailures(issues, format, 'audit'), { format });
    assert.throws(() => mapContactTable(audit, { kind: 'friends' }), /审计/);
  }
});

for (const [kind, primary, union, time] of [
  ['friends', 'openid', 'union_openid', 'add_time'],
  ['groups', 'group_openid', 'union_group_openid', 'join_time']
]) {
  test('QQ CSV 自动映射主 ID 并拒绝跨目录导入 ' + kind, async () => {
    const id = '00112233445566778899AABBCCDDEEFF';
    const table = await csv(`\uFEFF${primary},${union},${time}\r\n${id},other,1700000000\r\n`);
    assert.equal(table.mapping.id, 0);
    assert.deepEqual(mapContactTable(table, { kind, source }).contacts, [{ id, name: id, note: '' }]);
    assert.throws(() => mapContactTable(table, { kind: kind === 'friends' ? 'groups' : 'friends', skipInvalid: true }), /列表导入/);
    const reordered = await csv(`id,${time},${union},${primary}\n1,1700000000,other,${id}`);
    assert.equal(reordered.mapping.id, 3);
    assert.equal(mapContactTable(reordered, { kind }).contacts[0].id, id);
    const missing = await csv(`${primary},${union},${time}\n,other,1700000000`);
    assert.throws(() => mapContactTable(missing, { kind }), /缺少 ID/);
  });
}
