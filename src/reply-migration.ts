import { validateEventReply, eventReplies } from './engine/event-replies.js';
import { content, validateRules } from './engine/storage.js';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, ConsoleError, hash, home } from 'alemonjs/panel';

type Kind = 'commands' | 'events';
type RecordInfo = { id: string; count: number; time: number; removed: boolean };

function paths(kind: Kind) {
  check(kind === 'commands' || kind === 'events', '请选择指令或事件');
  const name = kind === 'commands' ? 'rules.json' : 'event-replies.json';
  const root = join(home(), 'operations');
  const dir = join(root, kind);
  for (const folder of [root, dir]) {
    if (existsSync(folder)) check(lstatSync(folder).isDirectory(), '运营存储目录异常', 409);
  }
  return {
    root,
    dir,
    name,
    target: join(dir, name),
    archive: join(home(), name),
    log: join(dir, 'migration.json')
  };
}

function read(file: string) {
  const stat = lstatSync(file);
  check(stat.isFile() && stat.size <= 32 * 1024 * 1024, '气泡文件不是普通文件或超过 32 MiB', 409);
  return readFileSync(file);
}

function migrationRecord(kind: Kind, file: string) {
  try {
    const record = JSON.parse(read(file).toString('utf8'));
    if (
      /^[a-f0-9]{64}$/.test(record.digest) &&
      record.id === hash(kind + ':' + record.digest) &&
      Number.isSafeInteger(record.count) &&
      record.count >= 0 &&
      Number.isSafeInteger(record.time)
    )
      return record;
  } catch {
    // Never allow deleting an original when its migration record cannot be verified.
  }
  throw new ConsoleError('迁移记录异常，请检查备份', 409);
}

export function migrationState(kind: Kind) {
  const p = paths(kind);
  // Before the administrator clicks, check only presence, never parse old content.
  if (existsSync(p.target)) check(lstatSync(p.target).isFile(), '运营文件异常', 409);
  const pending = existsSync(p.archive) && !existsSync(p.target);
  if (pending && existsSync(p.dir)) check(!readdirSync(p.dir).length, '运营目录已有数据但缺少规则文件，请先核对备份', 409);
  let record: RecordInfo | undefined;
  if (existsSync(p.log)) {
    check(existsSync(p.target), '已迁移的运营文件缺失，请从备份恢复，已禁止覆盖', 409);
    const { id, count, time } = migrationRecord(kind, p.log);
    record = { id, count, time, removed: !existsSync(p.archive) };
  }
  return { pending, record };
}

export function migrateReplies(kind: Kind) {
  const p = paths(kind);
  check(migrationState(kind).pending, '没有可迁移的历史数据，已有数据不会被覆盖', 409);
  const raw = read(p.archive);
  let stored;
  try {
    stored = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new ConsoleError('历史文件无法解析，旧数据已保留', 409);
  }
  check(stored?.version === 1 && Array.isArray(stored.rules), '历史数据格式不支持', 409);
  if (kind === 'commands') validateRules(stored.rules);
  else {
    const events = stored.rules.map((item: unknown) => validateEventReply(item).event);
    check(new Set(events).size === events.length, '历史事件重复', 409);
  }
  const digest = hash(raw);
  const record = { id: hash(kind + ':' + digest), digest, count: stored.rules.length, time: Date.now() };
  mkdirSync(p.root, { recursive: true, mode: 0o700 });
  const tmp = mkdtempSync(join(p.root, '.migrate-'));
  try {
    const options = { mode: 0o600, flag: 'wx' };
    writeFileSync(join(tmp, p.name), raw, options);

    writeFileSync(join(tmp, 'migration.json'), JSON.stringify(record), options);
    check(read(p.archive).equals(raw), '历史数据或目标已变化，请刷新', 409);
    if (existsSync(p.dir)) {
      // Remove only a still-empty directory. Never replace another writer's files.
      try {
        rmdirSync(p.dir);
      } catch {
        throw new ConsoleError('迁移目标已变化，请刷新', 409);
      }
    }
    renameSync(tmp, p.dir);
    if (kind === 'commands') content(true);
    else eventReplies(true);
  } finally {
    if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
  }
}

export function removeLegacy(kind: Kind, id: unknown) {
  const p = paths(kind);
  const state = migrationState(kind);
  check(!state.pending && existsSync(p.target) && state.record && !state.record.removed && state.record.id === id, '迁移记录已变化', 409);
  const record = migrationRecord(kind, p.log);
  check(hash(kind + ':' + record.digest) === id && hash(read(p.archive)) === record.digest, '旧副本已变化，拒绝删除', 409);
  unlinkSync(p.archive);
}
