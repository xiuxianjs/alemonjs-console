// Shared by the browser and plugin client. Only mapped contacts go to the console.
import type { ContactBundle } from './transfer.js';

export const columns = { id: 'ID', name: '名称', note: '备注', groups: '分组', tags: '标签', target: '目标类型' };
type Field = keyof typeof columns;
const fields = Object.keys(columns) as Field[];
export type ContactMapping = Partial<Record<Field, string | number | null>>;
export type TableReadOptions = {
  format: 'csv' | 'xlsx' | 'xls';
  sheet?: string;
  headerRow?: number;
  encoding?: 'utf-8' | 'gb18030';
  delimiter?: ',' | ';' | '\t' | '|';
};
export type TableMapOptions = {
  kind: ContactBundle['kind'];
  skipInvalid?: boolean;
  mapping?: ContactMapping;
  separator?: string;
  source?: ContactBundle['source'];
};
export type TableWriteOptions = { format: 'csv' | 'xlsx'; headers?: Partial<Record<Field, string>> };
export type ContactTable = {
  headers: string[];
  rows: string[][];
  sheets: string[];
  sheet: string;
  headerRow: number;
  mapping: ContactMapping;
  unsafeIds: Set<string>;
  format: TableReadOptions['format'];
};
const aliases: Record<Field, string[]> = {
  id: ['id', '编号', '用户id', '好友id', '群id', '群聊id', '账号', '群号', 'qq', 'qq号', 'openid', 'groupopenid', 'userid', 'groupid', 'uid', '联系人id'],
  name: ['名称', '名字', '昵称', '群名', '群名称', '好友名称', '群聊名称', '姓名', 'name', 'nickname', 'username', 'groupname'],
  note: ['备注', '备注名', '说明', 'note', 'notes', 'remark', 'memo', 'comment', 'remarks'],
  groups: ['分组', '所属分组', '组别', '分类', 'groups', 'group', 'category'],
  tags: ['标签', '标记', 'tags', 'tag', 'labels'],
  target: ['目标类型', 'target', 'targettype']
};
const metadata = ['ALemon目录', 'ALemon平台', 'ALemon机器人'];
export function qqExportKind(headers: string[]): ContactBundle['kind'] | undefined {
  const names = new Set(headers.map((name) => name.trim().toLowerCase()));
  const friends = ['openid', 'union_openid', 'add_time'].every((name) => names.has(name));
  const groups = ['group_openid', 'union_group_openid', 'join_time'].every((name) => names.has(name));
  if (friends === groups) return undefined;
  return friends ? 'friends' : 'groups';
}

function suggest(headers: string[]) {
  const mapping: ContactMapping = {};
  for (const field of fields) {
    const idx = headers.findIndex((h) => aliases[field].includes(h.toLowerCase().replace(/[ _-]/g, '')));
    mapping[field] = idx < 0 ? null : idx;
  }
  const kind = qqExportKind(headers);
  if (kind) {
    const primary = kind === 'groups' ? 'group_openid' : 'openid';
    mapping.id = headers.findIndex((name) => name.toLowerCase() === primary);
  }
  return mapping;
}
function csvDelimiter(text: string, headerRow: number) {
  const line = (text.split(/\r?\n/, headerRow)[headerRow - 1] || '').replace(/"(?:[^"]|"")*"/g, '');
  return [',', ';', '\t', '|'].sort((a, b) => line.split(b).length - line.split(a).length)[0];
}
const MAX_ROWS = 100000,
  MAX_COLS = 512;
export async function readContactTable(data: Uint8Array, options: TableReadOptions): Promise<ContactTable> {
  const { format, headerRow = 1 } = options;
  if (!Number.isInteger(headerRow) || headerRow < 1 || headerRow > 1000) throw Error('表头行应为 1 至 1000');
  if (!data.length || data.byteLength > 16 * 1024 * 1024) throw Error('请提供 16 MB 以内的非空文件');
  let sheets: string[] = [],
    sheet = '',
    rows: string[][] = [];
  const unsafeIds = new Set<string>();
  if (format === 'csv') {
    const { parse } = await import('csv-parse/browser/esm/sync');
    const text = new TextDecoder(options.encoding || 'utf-8', { fatal: true }).decode(data);
    const delimiter = options.delimiter || csvDelimiter(text, headerRow);
    rows = parse(text, {
      delimiter,
      bom: true,
      relax_column_count: true,
      from: headerRow,
      to: headerRow + MAX_ROWS + 1,
      max_record_size: 1048576
    });
  } else {
    if (!['xlsx', 'xls'].includes(format) || !((data[0] === 80 && data[1] === 75) || (data[0] === 208 && data[1] === 207)))
      throw Error('请使用有效的 XLSX、XLS 或 CSV 文件');
    const XLSX = await import('xlsx');
    const wb = XLSX.read(data, {
      type: 'array',
      cellHTML: false,
      cellNF: true,
      cellFormula: true,
      sheetRows: MAX_ROWS + headerRow + 1,
      sheets: options.sheet || [0]
    });
    sheets = wb.SheetNames;
    sheet = options.sheet || sheets[0];
    const ws = wb.Sheets[sheet];
    if (!ws) throw Error('未找到工作表');
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    if (range.e.c >= MAX_COLS || range.e.r >= MAX_ROWS + headerRow || (range.e.r + 1) * (range.e.c + 1) > 3000000)
      throw Error('表格范围过大，请移除无关列或拆分文件');
    for (let r = headerRow - 1; r <= range.e.r; r++) {
      const row: string[] = [];
      for (let c = 0; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (!cell) {
          row.push('');
          continue;
        }
        if (
          cell.f ||
          cell.t === 'e' ||
          (cell.t === 'n' && (!Number.isSafeInteger(cell.v) || Math.abs(cell.v) >= 1e15 || XLSX.SSF.is_date(cell.z || '')))
        )
          unsafeIds.add(r + 1 + ':' + c);
        row.push(cell.t === 'n' && /^0\d+$/.test(cell.w || '') ? cell.w : String(cell.v ?? ''));
      }
      rows.push(row);
    }
  }
  if (rows.length > MAX_ROWS + 1 || rows.some((r) => r.length > MAX_COLS)) throw Error('表格超过 10 万行或 512 列，请拆分文件');
  const headers = (rows.shift() || []).map((x) => x.trim());
  if (!headers.length || !headers.some(Boolean)) headers.length = 0;
  return { format, headers, rows, sheets, sheet, headerRow, mapping: suggest(headers), unsafeIds };
}
function memberships(text: string, separator?: string): string[] {
  if (!text.trim()) return [];
  if (text.trim().startsWith('[')) {
    try {
      const a = JSON.parse(text);
      if (Array.isArray(a) && a.every((x) => typeof x === 'string')) return a;
    } catch {}
  }
  return text
    .split(separator || /[,，;；、|\r\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}
const risky = /^(?:[\s\u0000-\u001f]*[=+@\-＝＋＠－]|['\t\r\n]|0\d|\d{15,})/u;
function unquote(s: string) {
  return s.startsWith("'") && risky.test(s.slice(1)) ? s.slice(1) : s;
}
export const scientificId = (id: string) => /^[+-]?\d+(?:\.\d+)?[Ee][+-]?\d+$/.test(id);
export type ContactIssue = {
  source?: ContactBundle['source'];
  kind?: ContactBundle['kind'];
  code?: 'unsafe_id' | 'source_mismatch' | 'invalid_row';
  resolvedBy?: string;
  line: number;
  id: string;
  reason: string;
  row?: { name: string; note: string; groups: string; tags: string; target: string };
};
// Records from older versions only have the human readable validation error.
export function contactIssueCode(x: ContactIssue): NonNullable<ContactIssue['code']> {
  if (
    (!x.source && ['服务器', 'server'].includes(x.row?.target?.trim() || '')) ||
    x.code === 'source_mismatch' ||
    /频道服务器仅可迁移|多个来源账号|与文件一致的好友或群聊目录/.test(x.reason)
  )
    return 'source_mismatch';
  if (x.code === 'unsafe_id' || scientificId(x.id) || /数值精度不可靠|行 ID 无效/.test(x.reason)) return 'unsafe_id';
  return 'invalid_row';
}
export function contactCorrectionDraft(issues: ContactIssue[], index: number) {
  const item = issues[index];
  if (!item || !Number.isSafeInteger(index) || item.line <= 0 || item.resolvedBy) return;
  const code = contactIssueCode(item);
  if (code === 'source_mismatch') return;
  return { ...item.row, index, id: code === 'unsafe_id' ? '' : item.id };
}
export type MappingPreset = { options: TableReadOptions; mapping: ContactMapping; separator?: string };
export function createMappingPreset(
  table: ContactTable,
  options: TableReadOptions,
  mapping: ContactMapping,
  separator = ''
): MappingPreset {
  const refs: ContactMapping = {};
  for (const k of fields) {
    const ref = mapping[k];
    if (ref == null) {
      refs[k] = null;
      continue;
    }
    const title = typeof ref === 'string' ? ref : table.headers[ref];
    if (!title || table.headers.filter((h) => h === title).length !== 1) throw Error('保存模板需要唯一且非空的表头 · ' + columns[k]);
    refs[k] = title;
  }
  return { mapping: refs, options: { ...options, headerRow: table.headerRow, sheet: table.sheet || undefined }, separator };
}
export function applyMappingPreset(table: ContactTable, preset: MappingPreset): ContactMapping {
  const refs: ContactMapping = {};
  for (const k of fields) {
    const ref = preset.mapping[k];
    if (ref == null) {
      refs[k] = null;
      continue;
    }
    const i = typeof ref === 'number' ? ref : table.headers.indexOf(ref);
    if (i < 0 || i >= table.headers.length || (typeof ref === 'string' && table.headers.lastIndexOf(ref) !== i))
      throw Error('模板缺少对应的唯一列 · ' + ref);
    refs[k] = i;
  }
  return refs;
}
export function mapContactTable(table: ContactTable, options: TableMapOptions): ContactBundle {
  const result = inspectContactTable(table, options);
  if (!result.bundle) throw Error(result.issues[0].reason);
  return result.bundle;
}
export function inspectContactTable(
  table: ContactTable,
  options: TableMapOptions
): { bundle?: ContactBundle; issues: ContactIssue[]; lines: number[] } {
  const issues: ContactIssue[] = [],
    lines: number[] = [];
  try {
    const bundle = convert(table, options, issues, lines);
    return issues.length && !options.skipInvalid ? { issues, lines } : { bundle, issues, lines };
  } catch (e) {
    if (!issues.length) issues.push({ line: 0, id: '', reason: String(e instanceof Error ? e.message : e).slice(0, 512) });
    return { issues, lines };
  }
}
function convert(table: ContactTable, options: TableMapOptions, issues: ContactIssue[], lines: number[]): ContactBundle {
  const { headers, rows, headerRow } = table;
  const qqKind = qqExportKind(headers);
  if (qqKind && qqKind !== options.kind) throw Error(qqKind === 'friends' ? '请在好友列表导入这份 QQ 好友名单' : '请在群列表导入这份 QQ 群名单');
  const index = { ...table.mapping, ...options.mapping };
  const assigned = new Set<number>();
  for (const field of fields) {
    const ref = index[field];
    if (ref == null) continue;
    const i = typeof ref === 'number' ? ref : headers.indexOf(ref);
    if (
      !Number.isInteger(i) ||
      i < 0 ||
      i >= headers.length ||
      assigned.has(i) ||
      (typeof ref === 'string' && headers.lastIndexOf(ref) !== i)
    )
      throw Error(columns[field] + ' 列不存在或重复，请重新映射');
    index[field] = i;
    assigned.add(i);
  }
  if (index.id == null) throw Error('请映射 ID 列');
  const meta = metadata.map((h) => headers.indexOf(h));
  const own = meta.every((i) => i >= 0);
  const retry = headers.includes('原表行号') && headers.includes('失败原因');
  if (headers.includes('ALemon审计记录')) throw Error('审计记录不能重新导入，请使用未解决的失败明细');
  const lists = new Map<string, Set<string>>(),
    contacts = new Map<string, ContactBundle['contacts'][number]>();
  const fallback = options.source || { platform: 'external', botId: 'unknown' };
  let source: ContactBundle['source'] | undefined;
  rows.forEach((row, i) => {
    const line = headerRow + i + 1;
    const read = (col: number) => ((own || retry) && table.format === 'csv' ? unquote(row[col] || '') : row[col] || '');
    const field = (key: Field) => (index[key] == null ? '' : read(index[key] as number));
    const [kind, platform, botId] = meta.map(read);
    const origin = own ? { platform, botId } : fallback;
    const id = field('id').trim();
    const previous = retry ? read(headers.indexOf('校验状态')) : '';
    const lost = retry ? read(headers.indexOf('失真值（请勿使用）')).trim() : '';
    const unsafe =
      (previous === 'unsafe_id' && (!id || id === lost)) ||
      table.unsafeIds.has(line + ':' + index.id) ||
      scientificId(id) ||
      id.length > 256 ||
      id.includes('\0');
    const blocked =
      previous === 'source_mismatch' ||
      (own && (kind !== options.kind || !platform || !botId || (!!source && (source.platform !== platform || source.botId !== botId))));
    if (!retry && !unsafe && !(qqKind ? row.some((cell) => cell.trim()) : [...assigned].some((c) => read(c).trim()))) return;
    try {
      if (previous === 'source_mismatch' || (own && (!platform || !botId))) throw Error('来源不匹配，请从原始名单重新导入');
      if (own) {
        if (kind !== options.kind) throw Error('请选择与文件一致的好友或群聊目录');
        if (source && (source.platform !== platform || source.botId !== botId)) throw Error('文件包含多个来源账号');
        source = { platform, botId };
      }
      const target = field('target').trim();
      if (unsafe) throw Error('第 ' + line + ' 行 ID 无效、为公式、科学计数法或数值精度不可靠，请从原始数据重新导出文本 ID');
      const empty = own && target === '空名单',
        dormant = own && target === '未匹配';
      if (!id && !empty) throw Error('第 ' + line + ' 行缺少 ID');
      const pending: string[] = [];
      for (const key of ['groups', 'tags'] as const)
        for (const name of memberships(field(key), options.separator)) {
          if (!name.trim() || name.trim() !== name || name.length > 48 || /[\x00-\x1f]/.test(name))
            throw Error('第 ' + line + ' 行分组或标签名称无效');
          pending.push(key + ':' + name);
        }
      if (!empty && !dormant) {
        if (!['', '好友', '群聊', '普通群', '服务器', 'user', 'group', 'server'].includes(target))
          throw Error('第 ' + line + ' 行目标类型无效');
        if (target && ['好友', 'user'].includes(target) !== (options.kind === 'friends'))
          throw Error('第 ' + line + ' 行目标与目录类型不符');
        const server = ['服务器', 'server'].includes(target);
        const x = { id, name: field('name').trim() || id, note: field('note'), ...(server ? { server: true } : {}) };
        const prior = contacts.get(id);
        if (prior && (prior.name !== x.name || prior.note !== x.note || prior.server !== x.server))
          throw Error('第 ' + line + ' 行 ID 重复且资料冲突');
        if (!prior) lines.push(line);
        contacts.set(id, x);
      }
      for (const k of pending) {
        if (!lists.has(k)) lists.set(k, new Set());
        if (!empty) lists.get(k)!.add(id);
      }
    } catch (e) {
      issues.push({
        line,
        id: id.length > 256 || id.includes('\0') ? '' : id || lost.slice(0, 256),
        code: blocked ? 'source_mismatch' : unsafe ? 'unsafe_id' : 'invalid_row',
        source: origin.platform && origin.botId ? origin : undefined,
        kind: options.kind,
        row: {
          name: field('name'),
          note: field('note'),
          groups: joinNames(memberships(field('groups'), options.separator)),
          tags: joinNames(memberships(field('tags'), options.separator)),
          target: field('target')
        },
        reason: String(e instanceof Error ? e.message : e).slice(0, 512)
      });
    }
  });
  if (!contacts.size && !lists.size) throw Error('表中没有可导入的记录');
  return {
    format: 'alemonjs-console.contacts',
    version: 1,
    kind: options.kind,
    source: source || fallback,
    contacts: [...contacts.values()],
    lists: [...lists].map(([key, members]) => ({
      type: key.startsWith('groups:') ? 'group' : 'tag',
      name: key.slice(key.indexOf(':') + 1),
      members: [...members]
    }))
  };
}
function joinNames(names: string[]) {
  return names.some((x) => /[,，;；、|\r\n\[]/.test(x)) ? JSON.stringify(names) : names.join(';');
}
export async function writeContactTable(bundle: ContactBundle, options: TableWriteOptions): Promise<Uint8Array> {
  const headers = [...fields.map((k) => options.headers?.[k]?.trim() || columns[k]), ...metadata];
  if (new Set(headers).size !== headers.length || headers.some((h) => risky.test(h))) throw Error('导出表头不能重复或包含危险前缀');
  const rows = [headers];
  const byId = new Map<string, [string[], string[]]>();
  const add = (id: string, name: string, note: string, target: string, groups: string[], tags: string[]) =>
    rows.push([id, name, note, joinNames(groups), joinNames(tags), target, bundle.kind, bundle.source.platform, bundle.source.botId]);
  for (const list of bundle.lists) {
    const group = list.type === 'group';
    if (!list.members.length) add('', '', '', '空名单', group ? [list.name] : [], group ? [] : [list.name]);
    for (const id of list.members) {
      if (!byId.has(id)) byId.set(id, [[], []]);
      byId.get(id)![group ? 0 : 1].push(list.name);
    }
  }
  for (const x of bundle.contacts) {
    const [groups, tags] = byId.get(x.id) || [[], []];
    add(x.id, x.name, x.note, x.server ? '服务器' : bundle.kind === 'groups' ? '群聊' : '好友', groups, tags);
    byId.delete(x.id);
  }
  for (const [id, [groups, tags]] of byId) add(id, '', '', '未匹配', groups, tags);
  if (rows.length > MAX_ROWS + 1) throw Error('表格超过 10 万行，请使用 JSON');
  return writeRows(rows, options, bundle.kind === 'friends' ? '好友' : '群聊');
}
export type FailureExportMode = 'pending' | 'audit';
export function writeContactFailures(
  issues: ContactIssue[],
  format: TableWriteOptions['format'] = 'csv',
  mode: FailureExportMode = 'pending'
) {
  const audit = mode === 'audit';
  const items = issues.filter((x) => audit || !x.resolvedBy);
  const origin = items.some((x) => x.source && x.kind);
  return writeRows(
    [
      [
        '原表行号',
        'ID',
        '失败原因',
        '名称',
        '备注',
        '分组',
        '标签',
        '目标类型',
        ...(origin ? metadata : []),
        '校验状态',
        '失真值（请勿使用）',
        ...(audit ? ['ALemon审计记录', '修正记录编号'] : [])
      ],
      ...items.map((x) => {
        const code = contactIssueCode(x);
        const unsafe = code === 'unsafe_id';
        return [
          x.line ? String(x.line) : '文件',
          !audit && (unsafe || code === 'source_mismatch') ? '' : x.id,
          x.reason,
          x.row?.name || '',
          x.row?.note || '',
          x.row?.groups || '',
          x.row?.tags || '',
          x.row?.target || '',
          ...(origin ? [x.kind || '', x.source?.platform || '', x.source?.botId || ''] : []),
          code,
          unsafe ? x.id : '',
          ...(audit ? [x.resolvedBy ? '已修正' : '未解决', x.resolvedBy || ''] : [])
        ];
      })
    ],
    { format },
    audit ? '审计记录' : '失败明细'
  );
}
async function writeRows(rows: string[][], options: TableWriteOptions, title: string) {
  let bytes: Uint8Array;
  if (options.format === 'csv') {
    const quote = (s: string) => '"' + (risky.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"';
    bytes = new TextEncoder().encode('\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n'));
  } else {
    if (options.format !== 'xlsx') throw Error('请选择 XLSX 或 CSV');
    if (rows.some((row) => row.some((s) => s.length > 32767))) throw Error('内容超出 Excel 单元格限制，请使用 JSON');
    const X = await import('xlsx'),
      wb = X.utils.book_new(),
      sheet = X.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [28, 24, 40, 28, 28, 14, 14, 18, 24].map((wch) => ({ wch }));
    sheet['!autofilter'] = { ref: sheet['!ref']! };
    X.utils.book_append_sheet(wb, sheet, title);
    bytes = new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx', compression: true }));
  }
  if (bytes.byteLength > 16 * 1024 * 1024) throw Error('表格超过 16 MB，请使用 JSON');
  return bytes;
}

type ReportCell = string | number | null;
export type ReportTable = { name: string; columns: string[]; rows: ReportCell[][] };
export async function writeReportTables(tables: ReportTable[], format: 'csv' | 'xlsx') {
  const ratio = (label: string) => /成功率$|占比$/.test(label);
  if (format === 'csv') {
    const headers = [...new Set(tables.flatMap((t) => t.columns))];
    function quote(x: ReportCell) {
      const v = String(x ?? '');
      return '"' + (risky.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"';
    }
    const lines = [['报表', ...headers].map(quote).join(',')];
    for (const t of tables)
      for (const row of t.rows) {
        const fields = new Map(t.columns.map((h, i) => [h, row[i]]));
        lines.push([t.name, ...headers.map((h) => fields.get(h) ?? '')].map(quote).join(','));
      }
    return new TextEncoder().encode('\uFEFF' + lines.join('\r\n') + '\r\n');
  }
  if (format !== 'xlsx') throw Error('报表格式请选择 xlsx 或 csv');
  const X = await import('xlsx'),
    wb = X.utils.book_new();
  for (const t of tables) {
    const sheet = X.utils.aoa_to_sheet([t.columns, ...t.rows]);
    sheet['!cols'] = t.columns.map((h, i) => ({
      wch: Math.min(
        58,
        t.rows.reduce((w, r) => Math.max(w, String(r[i] ?? '').replace(/[^\x00-\x7f]/g, 'xx').length + 3), Math.max(13, h.length * 2 + 3))
      )
    }));
    if (t.rows.length) sheet['!autofilter'] = { ref: sheet['!ref']! };
    for (const [r, row] of t.rows.entries()) {
      for (const [c, h] of t.columns.entries()) {
        if (typeof row[c] === 'number' && (ratio(h) || (h === '数值' && ratio(String(row[0])))))
          sheet[X.utils.encode_cell({ r: r + 1, c })].z = '0.00%';
      }
    }
    X.utils.book_append_sheet(wb, sheet, t.name);
  }
  return new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx', compression: true }));
}
