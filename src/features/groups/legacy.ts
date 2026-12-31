import { readFile, lstat, realpath, readdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { parse } from 'yaml';
import { config } from '../../app/config.js';
import { hash, key, owner, validId } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';
import { settings, directory, group, cacheImported, validate, type Group } from './rules.js';

const counts = { muted: 0, kicked: 0, recalled: 0, approved: 0, rejected: 0, verified: 0 };
type Counts = typeof counts;
const integer = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0;
const dict = (x: any) => x && typeof x === 'object' && !Array.isArray(x);
const idOK = (s: string) => validId(s) && /^[\w-]+$/.test(s);
async function root() {
  const configured = config().legacyRoot;
  const paths = configured ? [configured] : ['node_modules/qq-group-admin', 'apps/qq-group-admin', 'plugins/qq-group-admin'];
  for (const path of paths) {
    try {
      return await realpath(resolve(path));
    } catch (e: any) {
      if (e.code !== 'ENOENT') throw Error('旧插件目录不可读');
    }
  }
  if (configured) throw Error('请在宿主配置 alemonjs-console.legacyRoot 指向旧插件根目录');
}
async function source(base: string, path: string, folder = false) {
  try {
    const file = resolve(base, path),
      actual = await realpath(file);
    if (actual !== file || !actual.startsWith(base + sep)) throw Error('不允许通过链接读取旧数据');
    const st = await lstat(file);
    if (folder && st.isDirectory()) return actual;
    if (!st.isFile() || st.size > 64 * 1024 * 1024) throw Error('旧文件类型或大小不符合要求');
    const body = await readFile(file, 'utf8');
    const data = path.endsWith('.yaml') ? parse(body, { maxAliasCount: 20 }) : JSON.parse(body);
    if (!dict(data)) throw Error();
    return data;
  } catch (e: any) {
    if (e.code === 'ENOENT') return;
    throw Error('无法解析旧文件 ' + path + '，请检查格式、权限及路径');
  }
}
async function files(base: string) {
  const [speech, names, roles, folder, custom] = await Promise.all(
    ['data/speak.json', 'data/nickname.json', 'data/roles.json', 'data/groups', 'config/config.yaml'].map((p) =>
      source(base, p, p === 'data/groups')
    )
  );
  const cfg = custom ?? (await source(base, 'config/default_config/config.yaml')) ?? {};
  if (speech && !dict(speech.guilds)) throw Error('发言统计缺少有效的群数据');
  const ids = new Set<string>(Object.keys(speech?.guilds ?? {}));
  for (const key of Object.keys(names ?? {})) if (key.includes(':')) ids.add(key.split(':')[0]);
  if (folder) for (const f of await readdir(folder)) if (f.endsWith('.json')) ids.add(f.slice(0, -5));
  if (Array.isArray(cfg.verify?.openGroups)) for (const x of cfg.verify.openGroups) ids.add(String(x));
  return { base, cfg, names: names ?? {}, roles: roles ?? {}, speech, ids: [...ids].filter(idOK).sort() };
}
export async function listLegacyGroups(input: { platform: string; botId: string }) {
  const a = group({ ...input, groupId: 'legacy' });
  const base = await root();
  if (!base) return { items: [] };
  const { ids } = await files(base);
  const imported = await (await sql()).imports.findAll({ where: { platform: a.platform, botId: a.botId }, attributes: ['groupId'] });
  const done = new Set(imported.map((x) => String(x.get('groupId'))));
  return { items: ids.map((groupId) => ({ groupId, imported: done.has(groupId) })) };
}
function convert(c: any, s: any, g: Group) {
  const auto = { ...c.auto, ...s.auto },
    v = c.verify ?? {},
    approved = c.joinRequest ?? {};
  const timeout = Number(v.timeout ?? 300);
  const maxMute = integer(c.maxMuteSeconds) ? Math.min(c.maxMuteSeconds, 2592000) : 2592000;
  const rules = validate({
    guard: auto.enabled ?? false,
    words: auto.words ?? [],
    wordMute: Math.min(maxMute, auto.bannedMuteSeconds ?? 600),
    floodMute: Math.min(maxMute, auto.floodMuteSeconds ?? 600),
    floodCount: auto.floodCount ?? 8,
    floodSeconds: auto.floodSeconds ?? 10,
    notify: approved.notify ?? true,
    requestButtons: approved.buttons ?? true,
    requestTemplate: Array.isArray(approved.template)
      ? approved.template.filter((line: unknown) => typeof line === 'string').join('\n')
      : approved.template ?? '',
    ownerApproval: approved.approval === 'owner',
    welcomeMention: c.welcome?.enabled !== false && c.welcome?.mention !== false,
    welcome: c.welcome?.enabled === false ? '' : c.welcome?.text ?? '欢迎 {user} 加入本群，可以发 /柠檬管理帮助 查看群管功能',
    leave: c.leave?.enabled ? c.leave.text ?? '{user} 退出了群聊' : '',
    verify: s.verify?.enabled ?? (v.enabled === true || v.openGroups?.map(String).includes(g.groupId) === true),
    timeout,
    attempts: v.times ?? 5,
    choiceCount: v.choiceCount ?? 9,
    choiceTargets: v.choiceTargets ?? 2,
    choiceSets: v.choiceSets?.length ? v.choiceSets : ['lower', 'upper', 'digit', 'cn'],
    delaySeconds: v.delaySeconds ?? 3,
    choicePrompt: v.choicePrompt ?? '',
    successText: v.successText ?? '',
    timeoutText: v.timeoutText ?? '',
    failKickText: v.failKickText ?? '',
    remindText: v.remindText ?? '',
    reminder: Math.min(v.remindSeconds ?? 60, timeout - 1),
    penalty: 'review'
  });
  return rules;
}
async function inspect(g: Group) {
  const base = await root();
  if (!base) throw Error('请在宿主配置 alemonjs-console.legacyRoot 指向旧插件根目录');
  const { cfg, names, roles, speech, ids } = await files(base);
  if (!idOK(g.groupId) || !ids.includes(g.groupId)) throw Error('未找到与当前群 ID 匹配的旧数据');
  const saved = (await source(base, 'data/groups/' + g.groupId + '.json')) ?? {};
  const rules = convert(cfg, saved, g),
    stats = { ...counts };
  for (const k of Object.keys(counts) as (keyof Counts)[]) {
    const n = saved.stats?.[k] ?? 0;
    if (!integer(n)) throw Error('旧群统计无效');
    stats[k] = n;
  }
  const prefix = g.groupId + ':',
    speaking = speech?.guilds?.[g.groupId] ?? {};
  if (!dict(speaking)) throw Error('旧发言列表无效');
  const users = new Map<string, { userId: string; name: string; lastSeen: number; messages: number }>();
  for (const [u, v] of Object.entries(speaking)) {
    if (!validId(u) || !Array.isArray(v) || !integer(v[0]) || !integer(v[1]) || v[0] > Date.now() || v[0] === 0 || v[1] === 0)
      throw Error('旧发言明细无效，未写入');
    if (u !== g.botId) users.set(u, { userId: u, lastSeen: v[0], messages: v[1], name: '' });
  }
  for (const [k, v] of Object.entries(names)) {
    if (!k.startsWith(prefix)) continue;
    const userId = k.slice(prefix.length),
      name = typeof v === 'string' ? v : (v as any)?.name;
    if (!name || userId === g.botId) continue;
    if (!validId(userId) || typeof name !== 'string' || name.length > 256) throw Error('旧昵称数据无效');
    users.set(userId, { ...(users.get(userId) ?? { userId, lastSeen: 0, messages: 0 }), name });
  }
  const rows = [...users.values()];
  const ignoredRoles = Object.keys(roles).filter((k) => k.startsWith(prefix)).length;
  const revision = settings(g).revision;
  const fingerprint = hash(directory(g), revision, rules, stats, rows, ignoredRoles);
  return { rows, rules, stats, ignoredRoles, fingerprint, revision };
}
function savedReport(value: unknown, actor: unknown, expected?: string): Report {
  const report = JSON.parse(String(value));
  if (expected !== undefined && expected !== report.fingerprint) throw Error('本群已按其他预览导入，请重新查看导入记录');
  return { ...report, actor: String(actor ?? ''), imported: true, rules: { welcomeMention: false, requestTemplate: '', ...report.rules } };
}
export async function previewLegacyGroup(input: Group) {
  const g = group(input),
    id = directory(g);
  const { imports, speakers } = await sql();
  const prior = await imports.findByPk(id);
  if (prior) return savedReport(prior.get('report'), prior.get('actor'));
  const { rows, rules, stats, ignoredRoles, fingerprint, revision } = await inspect(g);
  const existing = new Set(
    (await speakers.findAll({ where: { directory: id }, attributes: ['userId'] })).map((x) => String(x.get('userId')))
  );
  return {
    fingerprint,
    actor: '',
    imported: false,
    at: 0,
    preserveRules: revision > 0,
    stats,
    rules,
    ignoredRoles,
    conflicts: rows.filter((x) => existing.has(x.userId)).length,
    speakers: rows.filter((x) => x.messages).length,
    names: rows.filter((x) => x.name).length
  };
}
type Report = {
  actor: string;
  fingerprint: string;
  imported: boolean;
  at: number;
  preserveRules: boolean;
  stats: Counts;
  rules: ReturnType<typeof validate>;
  ignoredRoles: number;
  conflicts: number;
  speakers: number;
  names: number;
};
export async function importLegacyGroup(input: Group & { fingerprint: string; confirm: boolean }, actor: string, authorize: () => void = () => {}): Promise<Report> {
  if (input.confirm !== true || !validId(input.fingerprint)) throw Error('请先预览并确认导入');
  const g = group(input),
    id = directory(g),
    groupKey = key(g, 'members', g.groupId);
  const pool = await sql();
  return write(async () => {
    authorize();
    const prior = await pool.imports.findByPk(id);
    if (prior) return savedReport(prior.get('report'), prior.get('actor'), input.fingerprint);
    const data = await inspect(g);
    authorize();
    if (input.fingerprint !== data.fingerprint) throw Error('旧数据或本群规则已变更，请重新预览');
    const { revision, rows, stats, rules, ignoredRoles, fingerprint } = data;
    if (settings(g).revision !== revision) throw Error('分群配置已改变，请重新预览');
    const at = Date.now();
    const report: Report = {
      fingerprint,
      actor,
      imported: true,
      at,
      preserveRules: !!revision,
      stats,
      rules,
      ignoredRoles,
      conflicts: 0,
      speakers: rows.filter((x) => x.messages).length,
      names: rows.filter((x) => x.name).length
    };
    await pool.db.transaction(async (transaction) => {
      if (!revision) await pool.rules.create({ ...g, id, revision: 1, body: JSON.stringify(rules) }, { transaction });
      for (let i = 0; i < rows.length; i += 150) {
        authorize();
        const part = rows.slice(i, i + 150);
        const old = new Map(
          (await pool.speakers.findAll({ where: { id: part.map((x) => hash(id, x.userId)) }, transaction })).map((x) => [
            String(x.get('userId')),
            x.get() as any
          ])
        );
        const activity = new Map(
          (await pool.activity.findAll({ where: { id: part.map((x) => hash(groupKey, x.userId)) }, transaction })).map((x) => [
            String(x.get('userId')),
            Number(x.get('lastSeen'))
          ])
        );
        const seen = [];
        const merged = part.map((x) => {
          const prev = old.get(x.userId);
          if (prev) report.conflicts++;
          const name = prev?.name || x.name,
            history = JSON.parse(prev?.history || '[]');
          if (x.name && !history.some((n: any) => n.name === x.name)) history.push({ name: x.name, at: 0 });
          const lastSeen = Math.max(Number(prev?.lastSeen || 0), x.lastSeen);
          return {
            id: hash(id, x.userId),
            directory: id,
            userId: x.userId,
            name,
            history: JSON.stringify(history.slice(0, 50)),
            seen: prev?.seen || '[]',
            lastSeen,
            messages: Math.max(Number(prev?.messages || 0), x.messages)
          };
        });
        for (const x of merged)
          if (x.lastSeen > (activity.get(x.userId) ?? 0))
            seen.push({ id: hash(groupKey, x.userId), owner: owner(g), groupKey, userId: x.userId, name: x.name, lastSeen: x.lastSeen });
        await pool.speakers.bulkCreate(merged, { transaction, updateOnDuplicate: ['history', 'name', 'lastSeen', 'messages'] });
        if (seen.length) await pool.activity.bulkCreate(seen, { transaction, updateOnDuplicate: ['lastSeen', 'name'] });
      }
      authorize();
      await pool.imports.create({ id, ...g, actor, at, stats: JSON.stringify(stats), report: JSON.stringify(report) }, { transaction });
      authorize();
    });
    if (!revision) cacheImported(g, rules);
    return report;
  });
}
export async function groupStats(input: Group) {
  const g = group(input),
    id = directory(g),
    db = await sql();
  const prior = await db.imports.findByPk(id);
  const stats: Counts = prior ? JSON.parse(String(prior.get('stats'))) : { ...counts };
  for (const k of Object.keys(stats) as (keyof Counts)[]) {
    if (k === 'approved' || k === 'rejected') stats[k] += await db.requests.count({ where: { directory: id, state: k } });
    else if (k === 'verified') stats[k] += await db.challenges.count({ where: { directory: id, state: 'passed' } });
    else {
      const op = k === 'muted' ? 'mute' : k === 'kicked' ? 'kick' : 'recall';
      stats[k] += await db.logs.count({ where: { directory: id, state: 'confirmed', action: op === 'kick' ? ['kick', 'ban'] : op } });
      if (op !== 'recall')
        stats[k] += await db.events.count({ where: { owner: owner(g), groupId: g.groupId, state: 'confirmed', operation: op } });
    }
  }
  return stats;
}
