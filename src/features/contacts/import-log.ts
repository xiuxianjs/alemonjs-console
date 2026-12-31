import { randomUUID } from 'node:crypto';
import type { Transaction } from 'sequelize';
import { check } from 'alemonjs/panel';
import { sql, importCaller } from '../../infrastructure/sql.js';
import { account, hash, owner, validId } from '../../infrastructure/storage.js';
import type { ContactList, ListScope } from './audience.js';
import type { ManualBook } from './manual.js';
import type { ContactIssue } from './sheets.js';

export type ImportInfo = { fileName?: string; templateName?: string; format?: 'csv' | 'xlsx' | 'xls' | 'json' | 'ids' };
export type ContactImportRecord = Required<ImportInfo> & {
  id: string;
  createdAt: number;
  status: 'partial' | 'imported' | 'failed' | 'undone';
  undoneAt?: number;
  correctedFrom?: string;
  corrected?: number;
  count: number;
  added: number;
  created: number;
  links: number;
  failed: number;
  changed: boolean;
  actor: string;
};
export type ImportQuery = ListScope & { id: string };
export type ImportHistory = ListScope & { offset?: number; limit?: number };
export type FailureReport = ListScope & ImportInfo & { issues: ContactIssue[] };
export type UndoImport = ImportQuery & { confirm: boolean };
type Rows = ManualBook['friends'];
type Delta<T> = { id: string; before?: T; after: string };
export type Restore = { rows: Delta<Rows[number]>[]; lists: Delta<ContactList>[]; links: string };
export function directory(scope: ListScope) {
  check(scope.kind === 'friends' || scope.kind === 'groups', '请选择好友或群聊目录');
  return hash('contact-import', owner(account(scope)), scope.kind);
}
export const importScope = (q: ListScope, app?: string) => ({
  directory: directory(q),
  ...(app !== undefined ? { caller: importCaller(app) } : {})
});
function changes<T extends { id: string }>(before: T[], after: T[]) {
  const old = new Map(before.map((x) => [x.id, x]));
  return after.flatMap((x) => {
    const prior = old.get(x.id);
    if (prior === x || (prior && hash(prior) === hash(x))) return [];
    return [{ id: x.id, before: prior, after: hash(x) }];
  });
}
export function linkState(rows: Restore['rows'], lists: ContactList[]) {
  const ids = new Set(rows.filter((x) => !x.before).map((x) => x.id));
  return hash(lists.flatMap((x) => x.members.filter((id) => ids.has(id)).map((id) => [x.id, id])));
}
export function restorePoint(before: Rows, after: Rows, oldLists: ContactList[], lists: ContactList[]): Restore {
  const rows = changes(before, after);
  return { rows, lists: changes(oldLists, lists), links: linkState(rows, lists) };
}
export async function logImport(
  scope: ListScope,
  info: ImportInfo,
  actor: string | undefined,
  stats: { count: number; added: number; created?: number; links?: number },
  issues: ContactIssue[],
  undo?: Restore,
  transaction?: Transaction
) {
  const id = randomUUID(),
    createdAt = Date.now();
  const summary: ContactImportRecord = {
    id,
    createdAt,
    actor: actor ?? '控制台',
    status: issues.length ? (undo ? 'partial' : 'failed') : 'imported',
    changed: !!(undo?.rows.length || undo?.lists.length),
    count: stats.count,
    added: stats.added,
    created: stats.created || 0,
    links: stats.links || 0,
    failed: issues.length,
    format: ['csv', 'xlsx', 'xls', 'ids'].includes(info.format || '') ? info.format! : 'json',
    fileName: typeof info.fileName === 'string' ? info.fileName.slice(0, 256) : '',
    templateName: typeof info.templateName === 'string' ? info.templateName.slice(0, 80) : ''
  };
  await (
    await sql()
  ).contactImports.create(
    {
      id,
      directory: directory(scope),
      caller: importCaller(actor),
      createdAt,
      summary: JSON.stringify(summary),
      issues: JSON.stringify(issues),
      undo: summary.changed ? JSON.stringify(undo) : null
    },
    { transaction }
  );
  return summary;
}

export function normalizeIssues(input: ContactIssue[]) {
  check(Array.isArray(input) && input.length > 0 && input.length <= 100000, '请提供失败明细');
  return input.map((x) => {
    check(
      Number.isSafeInteger(x?.line) &&
        x.line >= 0 &&
        typeof x.id === 'string' &&
        x.id.length <= 256 &&
        typeof x.reason === 'string' &&
        x.reason.length > 0 &&
        x.reason.length <= 512,
      '无效的失败明细'
    );
    check(!x.source || (validId(x.source.platform) && validId(x.source.botId)), '失败行来源无效');
    check(x.kind === undefined || x.kind === 'friends' || x.kind === 'groups', '失败行目录无效');
    check(x.code === undefined || ['unsafe_id', 'source_mismatch', 'invalid_row'].includes(x.code), '失败行校验状态无效');
    const row = x.row;
    check(!row || [row.name, row.note, row.groups, row.tags, row.target].every((s) => typeof s === 'string'), '失败行字段无效');
    return {
      line: x.line,
      id: x.id,
      reason: x.reason,
      ...(x.source ? { source: account(x.source) } : {}),
      ...(x.kind ? { kind: x.kind } : {}),
      ...(x.code ? { code: x.code } : {}),
      ...(row ? { row: { name: row.name, note: row.note, groups: row.groups, tags: row.tags, target: row.target } } : {})
    };
  });
}
