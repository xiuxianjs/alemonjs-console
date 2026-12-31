import { inspectContactTable, contactIssueCode } from './sheets.js';
import { plan, commitPlan, type ContactTransfer } from './transfer.js';
import { account } from '../../infrastructure/storage.js';
import { randomUUID } from 'node:crypto';
import { check } from 'alemonjs/panel';
import { hash, validId } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { listManualContacts, persist } from './manual.js';
import { listKey, listContactLists, type ListScope } from './audience.js';
import { get, put } from './settings.js';
import {
  normalizeIssues,
  importScope,
  directory,
  linkState,
  logImport,
  type Restore,
  type ContactImportRecord,
  type FailureReport,
  type ImportQuery,
  type ImportHistory,
  type UndoImport
} from './import-log.js';
import type { ContactIssue, MappingPreset } from './sheets.js';
export type ContactTemplate = MappingPreset & { id: string; name: string };
export type ContactTemplates = { revision: number; items: ContactTemplate[] };
export type TemplateChange = ListScope & { revision: number } & (
    | { action: 'save'; name: string; id?: string; preset: MappingPreset }
    | { action: 'delete'; id: string; confirm: boolean }
  );
const key = (q: ListScope) => hash('contact-templates', directory(q));
export const listContactTemplates = (q: ListScope) => get<ContactTemplates>(key(q), { revision: 0, items: [] });
export function changeContactTemplate(q: TemplateChange, authorize: () => void) {
  return write(async () => {
    const book = await listContactTemplates(q);
    check(q.revision === book.revision, '模板已更新，请重新打开', 409);
    const item = book.items.find((x) => x.id === q.id);
    if (q.action === 'delete') {
      check(q.confirm === true && item, '请确认删除已有模板');
      book.items = book.items.filter((x) => x !== item);
    } else {
      check(q.action === 'save' && (!q.id || item) && validId(q.name) && q.name.length <= 64, '模板编号或名称无效');
      check(!book.items.some((x) => x !== item && x.name === q.name), '模板名重复');
      const { mapping, options, separator } = q.preset || {};
      check(mapping && options && ['csv', 'xls', 'xlsx'].includes(options.format) && mapping.id != null, '请保存有效的字段映射');
      const { headerRow = 1, encoding, delimiter, sheet, format } = options;
      check(
        Number.isInteger(headerRow) &&
          headerRow >= 1 &&
          headerRow <= 1000 &&
          (!encoding || ['utf-8', 'gb18030'].includes(encoding)) &&
          (!delimiter || [',', ';', '\t', '|'].includes(delimiter)) &&
          (sheet === undefined || validId(sheet)) &&
          (separator === undefined || (typeof separator === 'string' && separator.length <= 64)),
        '无效的解析参数'
      );
      const refs = new Set();
      for (const [k, v] of Object.entries(mapping)) {
        check(
          ['id', 'name', 'note', 'groups', 'tags', 'target'].includes(k) &&
            (v === null || validId(v) || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 512)),
          '字段映射无效'
        );
        if (v != null) {
          check(!refs.has(v), '列映射重复');
          refs.add(v);
        }
      }
      const value = {
        id: item?.id || randomUUID(),
        name: q.name,
        mapping,
        separator,
        options: { headerRow, format, encoding, delimiter, sheet }
      };
      if (item) Object.assign(item, value);
      else book.items.push(value);
    }
    book.revision++;
    authorize();
    await put(key(q), book);
    return book;
  });
}
export async function listContactImports(q: ImportHistory, app?: string) {
  const { offset = 0, limit = 20 } = q;
  check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 100, '分页参数无效');
  const { rows, count } = await (
    await sql()
  ).contactImports.findAndCountAll({
    where: importScope(q, app),
    attributes: ['summary'],
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC']
    ],
    offset,
    limit
  });
  return { total: count, items: rows.map((x) => JSON.parse(String(x.get('summary'))) as ContactImportRecord) };
}
async function find(q: ImportQuery, attributes: string[], app?: string) {
  check(validId(q.id), '无效的导入编号');
  const row = await (await sql()).contactImports.findOne({ where: { id: q.id, ...importScope(q, app) }, attributes });
  check(row, '找不到该导入记录', 404);
  return row;
}
export async function getContactFailures(q: ImportQuery, app?: string): Promise<ContactIssue[]> {
  return JSON.parse(String((await find(q, ['issues'], app)).get('issues')));
}
export function reportContactFailures(q: FailureReport, authorize: () => void, actor?: string) {
  return write(async () => {
    const issues = normalizeIssues(q.issues);
    authorize();
    return logImport(q, q, actor, { count: 0, added: 0 }, issues);
  });
}
function restore<T extends { id: string }>(current: T[], delta: { id: string; before?: T; after: string }[]) {
  const map = new Map(current.map((x) => [x.id, x]));
  for (const { id, after, before } of delta) {
    check(map.has(id) && hash(map.get(id)) === after, '导入后的联系人、分组或标签已修改，无法安全撤销', 409);
    if (before) map.set(id, before);
    else map.delete(id);
  }
  return [...map.values()];
}
export function undoContactImport(q: UndoImport, authorize: () => void, app?: string) {
  return write(async () => {
    check(q.confirm === true, '请确认撤销导入');
    const row = await find(q, ['id', 'summary', 'undo'], app);
    const info = JSON.parse(String(row.get('summary'))) as ContactImportRecord;
    check((info.status === 'imported' || info.status === 'partial') && row.get('undo'), '本次导入没有可撤销的更改', 409);
    const delta = JSON.parse(String(row.get('undo'))) as Restore;
    const book = await listManualContacts(q),
      lists = await listContactLists(q);
    check(delta.links === linkState(delta.rows, lists.lists), '新增联系人已用于其他分组或标签，无法安全撤销', 409);
    book[q.kind] = restore(book[q.kind], delta.rows);
    lists.lists = restore(lists.lists, delta.lists);
    book.updatedAt = Date.now();
    book.revision++;
    lists.revision++;
    info.status = 'undone';
    info.undoneAt = Date.now();
    authorize();
    await persist(q, book, async (transaction) => {
      await put(listKey(q), lists, transaction);
      if (info.correctedFrom) {
        const original = await (
          await sql()
        ).contactImports.findOne({ where: { directory: directory(q), id: info.correctedFrom }, transaction });
        check(original, '找不到原失败记录', 409);
        const errors: ContactIssue[] = JSON.parse(String(original.get('issues')));
        for (const x of errors) if (x.resolvedBy === q.id) delete x.resolvedBy;
        await markCorrections(original, errors, transaction);
      }
      await row.update({ summary: JSON.stringify(info), undo: null }, { transaction });
      authorize();
    });
    return info;
  });
}

export type ContactCorrection = { index: number; id: string } & Partial<NonNullable<ContactIssue['row']>>;
export type CorrectionQuery = ImportQuery & { changes: ContactCorrection[]; overwrite?: boolean };
export type CorrectionCommit = CorrectionQuery & { digest: string; confirm: boolean };
async function markCorrections(original: import('sequelize').Model, errors: ContactIssue[], transaction: import('sequelize').Transaction) {
  const summary = JSON.parse(String(original.get('summary'))) as ContactImportRecord;
  summary.corrected = errors.filter((x) => x.resolvedBy).length;
  await original.update({ summary: JSON.stringify(summary), issues: JSON.stringify(errors) }, { transaction });
}
async function prepareCorrections(q: CorrectionQuery, app?: string) {
  check(Array.isArray(q.changes) && q.changes.length > 0 && q.changes.length <= 100000, '请选择待修正的行');
  const source = await find(q, ['id', 'summary', 'issues'], app);
  const original = JSON.parse(String(source.get('summary'))) as ContactImportRecord;
  const errors = JSON.parse(String(source.get('issues'))) as ContactIssue[];
  let origin: ReturnType<typeof account> | undefined;
  const selected = new Set<number>();
  const rows = q.changes.map((c) => {
    check(Number.isSafeInteger(c?.index) && c.index >= 0 && !selected.has(c.index), '失败行索引无效或重复');
    const old = errors[c.index];
    check(old && old.line > 0 && !old.resolvedBy, '失败行不存在、已修正或属于文件级错误', 409);
    const code = contactIssueCode(old);
    check(code !== 'source_mismatch' && (!old.kind || old.kind === q.kind), '来源不匹配，请从原始名单重新导入');
    check(code !== 'unsafe_id' || c.id !== old.id.trim(), '原 ID 精度不可靠，请从原始数据重新填写文本 ID');
    const target = c.target ?? old.row?.target ?? '';
    if (['服务器', 'server'].includes(String(target).trim())) check(old.source, '缺少服务器来源，请从原始名单重新导入');
    const current = old.source ?? account(q);
    check(!origin || (origin.platform === current.platform && origin.botId === current.botId), '请按来源账号分批修正');
    origin = current;
    selected.add(c.index);
    const values = [
      c.id,
      c.name ?? old.row?.name ?? '',
      c.note ?? old.row?.note ?? '',
      c.groups ?? old.row?.groups ?? '',
      c.tags ?? old.row?.tags ?? '',
      c.target ?? old.row?.target ?? ''
    ];
    check(values.every((x) => typeof x === 'string') && validId(c.id), '第 ' + old.line + ' 行需要有效的 ID 和文本字段');
    return values;
  });
  const mapped = inspectContactTable(
    {
      headers: ['ID', '名称', '备注', '分组', '标签', '目标类型'],
      rows,
      headerRow: 1,
      format: 'xlsx',
      sheet: '',
      sheets: [],
      unsafeIds: new Set(),
      mapping: { id: 0, name: 1, note: 2, groups: 3, tags: 4, target: 5 }
    },
    { kind: q.kind, source: origin }
  );
  if (!mapped.bundle) {
    const error = mapped.issues[0],
      index = q.changes[error.line - 2]?.index;
    throw Error('原表第 ' + (errors[index]?.line ?? '?') + ' 行 · ' + error.reason.replace(/^第 \d+ 行/, ''));
  }
  check(mapped.bundle.contacts.length === rows.length, '修正后的 ID 重复，请合并或分开处理');
  const input: ContactTransfer = {
    ...account(q),
    kind: q.kind,
    bundle: mapped.bundle,
    overwrite: q.overwrite,
    lines: q.changes.map((x) => errors[x.index].line)
  };
  const prepared = await plan(input);
  const digest = hash(q.id, q.changes, prepared.summary.digest);
  return { source, errors, selected, original, input, prepared, digest };
}
export const previewContactCorrections = (q: CorrectionQuery, app?: string) =>
  write(async () => {
    const { prepared, digest } = await prepareCorrections(q, app);
    return { ...prepared.summary, digest };
  });
export const importContactCorrections = (q: CorrectionCommit, authorize: () => void, actor?: string) =>
  write(async () => {
    check(q.confirm === true, '请确认重新导入');
    const { source, errors, selected, original, input, prepared, digest } = await prepareCorrections(q, actor);
    check(q.digest === digest, '修正内容或名单已变化，请重新预览', 409);
    return commitPlan(
      {
        ...input,
        digest: prepared.summary.digest,
        confirm: true,
        fileName: '修正 · ' + (original.fileName || original.format),
        format: original.format,
        templateName: original.templateName
      },
      prepared,
      authorize,
      actor,
      async (transaction, id) => {
        for (const i of selected) errors[i].resolvedBy = id;
        await markCorrections(source, errors, transaction);
        const record = await (await sql()).contactImports.findByPk(id, { transaction });
        check(record, '修正记录未保存');
        await record.update(
          { summary: JSON.stringify({ ...JSON.parse(String(record.get('summary'))), correctedFrom: q.id }) },
          { transaction }
        );
      }
    );
  });
