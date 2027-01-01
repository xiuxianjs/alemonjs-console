import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { check, hash, home } from 'alemonjs/panel';
import type { Workflow } from './types.js';

const file = () => join(home(), 'operations', 'timer-claims.sqlite');
const live = "('claimed','running','waiting','sending','calling')";
const lease = 120000;
type Row = {
  destination: string;
  id: string;
  job: string;
  minute: number;
  attempt: number;
  status: string;
  digest: string;
  issued: number;
  confirmed: number;
  calls: number;
  updated: number;
  reviewed: number | null;
};
function transaction<T>(path: string, fn: (db: DatabaseSync) => T) {
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=50; PRAGMA synchronous=FULL; BEGIN IMMEDIATE');
    db.exec(`CREATE TABLE IF NOT EXISTS claims (job TEXT NOT NULL, minute INTEGER NOT NULL, PRIMARY KEY(minute,job)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, job TEXT NOT NULL, minute INTEGER NOT NULL, attempt INTEGER NOT NULL,
        digest TEXT NOT NULL, name TEXT NOT NULL, destination TEXT NOT NULL, actor TEXT NOT NULL,
        status TEXT NOT NULL, started INTEGER NOT NULL, updated INTEGER NOT NULL, expires INTEGER NOT NULL,
        step INTEGER DEFAULT 0, kind TEXT DEFAULT '', issued INTEGER DEFAULT 0, confirmed INTEGER DEFAULT 0,
        calls INTEGER DEFAULT 0, code INTEGER, reviewed INTEGER, reviewer TEXT, UNIQUE(minute,job,attempt)
      );
      CREATE TABLE IF NOT EXISTS progress (
        run TEXT NOT NULL, step INTEGER NOT NULL, bubble INTEGER NOT NULL, kind TEXT NOT NULL,
        state TEXT NOT NULL, total INTEGER DEFAULT 0, code INTEGER, updated INTEGER NOT NULL,
        PRIMARY KEY(run,step,bubble), FOREIGN KEY(run) REFERENCES runs(id) ON DELETE CASCADE
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS runs_updated ON runs(updated DESC);
      CREATE INDEX IF NOT EXISTS runs_expiry ON runs(expires);`);
    const now = Date.now();
    db.prepare(
      `UPDATE runs SET status=CASE WHEN issued>confirmed OR calls>0 THEN 'unknown' ELSE 'interrupted' END,
      updated=?, expires=0 WHERE expires>0 AND expires<=? AND status IN ${live}`
    ).run(now, now);
    db.prepare("UPDATE runs SET status='interrupted',kind='queue-timeout',updated=?,expires=0 WHERE status='queued' AND expires<=?").run(now, now);
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } finally {
    db.close();
  }
}

function insert(db: DatabaseSync, w: Workflow, minute: number, attempt: number, actor: string) {
  const now = Date.now(),
    id = randomUUID(),
    t = w.trigger.target;
  db.prepare(
    `INSERT INTO runs(id,job,minute,attempt,digest,name,destination,actor,status,started,updated,expires)
    VALUES(?,?,?,?,?,?,?,?,'claimed',?,?,?)`
  ).run(id, w.id, minute, attempt, hash(JSON.stringify(w)), w.name, JSON.stringify([t.platform, t.botId, t.scope, t.targetId]), actor, now, now, now + lease);
  return id;
}

type Detail = { step: number; bubble: number; kind: string; state: string; total: number; code: number | null; updated: number };
function details(db: DatabaseSync, id: string) {
  return db.prepare('SELECT step,bubble,kind,state,total,code,updated FROM progress WHERE run=? ORDER BY step,bubble').all(id) as unknown as Detail[];
}
function tracker(path: string, id: string, prior: Detail[] = []) {
  let step = 0,
    bubble = 0;
  function update(db: DatabaseSync, set: string, ...args: (string | number | null)[]) {
    const result = db.prepare(`UPDATE runs SET updated=?, ${set} WHERE id=? AND status IN ${live}`).run(Date.now(), ...args, id);
    check(result.changes === 1, '执行权已失效，已停止任务', 409);
  }
  return {
    id,
    step(n: number, kind: string, wait = 0) {
      step = n;
      bubble = 0;
      const complete = prior.some(d => d.step === n && !d.bubble && d.state === 'done');
      if (complete) return true;
      transaction(path, db => {
        update(db, 'step=?,kind=?,status=?,expires=?', n, kind, wait ? 'waiting' : 'running', Date.now() + lease + wait * 1000);
        db.prepare("INSERT INTO progress(run,step,bubble,kind,state,updated) VALUES(?,?,0,?,'started',?)").run(id, n, kind, Date.now());
      });
      return false;
    },
    done() {
      transaction(path, db => {
        update(db, "status='running',expires=?", Date.now() + lease);
        db.prepare("UPDATE progress SET state='done',updated=? WHERE run=? AND step=? AND bubble=0").run(Date.now(), id, step);
      });
    },
    effect(kind: 'send' | 'call', index = 1, total = 1) {
      bubble = index;
      const saved = prior.filter(d => d.step === step && d.bubble > 0);
      check(
        saved.every(d => d.total === total),
        '气泡拆分方式已变化，停止恢复',
        409
      );
      if (saved.some(d => d.bubble === index)) return false;
      transaction(path, db => {
        update(db, kind === 'send' ? "status='sending',issued=issued+1,code=NULL,expires=?" : "status='calling',calls=calls+1,expires=?", Date.now() + lease);
        if (kind === 'send')
          db.prepare("INSERT INTO progress(run,step,bubble,kind,state,total,updated) VALUES(?,?,?,'send','pending',?,?)").run(
            id,
            step,
            index,
            total,
            Date.now()
          );
      });
      return true;
    },
    receipt(code: number | undefined, ok: boolean) {
      transaction(path, db => {
        const changed = db
          .prepare("UPDATE progress SET code=?,state=?,updated=? WHERE run=? AND step=? AND bubble=? AND state='pending'")
          .run(code ?? null, ok ? 'confirmed' : 'unknown', Date.now(), id, step, bubble);
        if (!changed.changes) return;
        // Late evidence can close an uncertain send, never renew an expired execution right.
        db.prepare(
          `UPDATE runs SET code=?,confirmed=confirmed+?,updated=?,
      status=CASE WHEN status='sending' THEN 'running' WHEN status='unknown' AND ? AND calls=0 AND issued=confirmed+1 THEN 'interrupted' ELSE status END
      WHERE id=?`
        ).run(code ?? null, ok ? 1 : 0, Date.now(), ok ? 1 : 0, id);
      });
    },
    finish(status: 'success' | 'failed' | 'interrupted', reason = '') {
      transaction(path, db => {
        update(db, "status=CASE WHEN issued>confirmed OR (calls>0 AND ?!='success') THEN 'unknown' ELSE ? END, expires=0", status, status);
        if (reason) db.prepare("INSERT INTO progress(run,step,bubble,kind,state,updated) VALUES(?,-1,0,?,'failed',?)").run(id, reason, Date.now());
        db.prepare("UPDATE progress SET state=?,updated=? WHERE run=? AND bubble=0 AND state='started'").run(
          status === 'success' ? 'done' : status,
          Date.now(),
          id
        );
      });
    }
  };
}
export type Tracker = ReturnType<typeof tracker>;

// Register the entire due batch before competing for execution slots.
export function enqueueTimers(jobs: Workflow[], minute: number, ttl: number) {
  const path = file();
  mkdirSync(join(home(), 'operations'), { recursive: true, mode: 0o700 });
  transaction(path, db => {
    const newest = db.prepare('SELECT MAX(minute) AS latest FROM claims').get()?.latest;
    if (typeof newest === 'number' && minute < newest - 8 * 1440) throw Error('定时调度时间早于去重记录保留范围');
    if (typeof newest === 'number' && newest < minute) {
      db.prepare('DELETE FROM claims WHERE minute<?').run(minute - 8 * 1440);
      db.prepare('DELETE FROM runs WHERE updated<? AND expires=0 AND minute<?').run(Date.now() - 90 * 86400000, minute - 8 * 1440);
    }

    for (const job of jobs) {
      const changed = db.prepare('INSERT INTO claims(minute,job) VALUES(?,?) ON CONFLICT DO NOTHING').run(minute, job.id);
      if (!changed.changes) continue;
      const id = insert(db, job, minute, 0, 'scheduler');
      db.prepare("UPDATE runs SET status='queued',kind='queue',expires=? WHERE id=?").run(Date.now() + Math.max(1, Math.ceil(ttl)), id);
    }
  });
}
export function claimTimer(job: Workflow, minute: number, queued = false) {
  if (!queued) enqueueTimers([job], minute, lease);
  const path = file();
  const id = transaction(
    path,
    db =>
      db
        .prepare(
          "UPDATE runs SET status='claimed',kind='',updated=?,expires=? WHERE minute=? AND job=? AND attempt=0 AND digest=? AND status='queued' RETURNING id"
        )
        .get(Date.now(), Date.now() + lease, minute, job.id, hash(JSON.stringify(job)))?.id
  );
  return typeof id === 'string' ? tracker(path, id) : undefined;
}

function recovery(row: Row, job: Workflow | undefined, items: Detail[]) {
  if (
    row.reviewed ||
    !['failed', 'interrupted'].includes(row.status) ||
    row.issued !== row.confirmed ||
    row.calls ||
    !job?.enabled ||
    row.digest !== hash(JSON.stringify(job))
  )
    return;
  const confirmed = items.filter(d => d.state === 'confirmed');
  if (confirmed.length !== row.confirmed || items.some(d => d.bubble > 0 && d.state !== 'confirmed')) return;
  const linear = job.steps.every(o => o.kind === 'send' || o.kind === 'delay');
  if (!linear && confirmed.length) return;
  const prior = linear ? items.filter(d => d.state === 'confirmed' || (d.state === 'done' && d.step > 0)) : [];
  const pending: number[] = [];
  let messages = 0,
    estimated = false;
  for (const [i, o] of job.steps.entries()) {
    const step = i + 1;
    if (prior.some(d => d.step === step && !d.bubble)) continue;
    if (o.kind === 'send') {
      const sent = confirmed.filter(d => d.step === step);
      const count = sent[0]?.total ?? (o.blocks ? 1 + o.blocks.slice(1).filter(b => b.newBubble).length : 1);
      if (sent.length === count) continue;
      // A platform-dependent split cannot safely be reconstructed from an ordinal alone.
      if (sent.length && o.blocks?.some(b => b.type !== 'text')) return;
      messages += count - sent.length;
      if (o.blocks?.some(b => b.type !== 'text')) estimated = true;
    }
    if (o.kind === 'if') estimated = true;
    pending.push(step);
  }
  if (!pending.length || (linear && !messages)) return;
  return { prior, preview: { pending, messages, estimated, skipped: confirmed.length } };
}

export function ledger(jobs: Workflow[], page: number, exceptions: boolean, account?: string) {
  check(Number.isSafeInteger(page) && page >= 1 && page <= 1000000, '无效页码');
  const path = file();
  if (!existsSync(path)) return { rows: [], more: false };
  return transaction(path, db => {
    // Old claims carry no receipts. They are never eligible for replay.
    db.exec(`INSERT OR IGNORE INTO runs(id,job,minute,attempt,digest,name,destination,actor,status,started,updated,expires)
      SELECT lower(hex(randomblob(16))),job,minute,0,'',job,'[]','legacy','unknown',minute*60000,minute*60000,0
      FROM claims c WHERE NOT EXISTS(SELECT 1 FROM runs r WHERE r.minute=c.minute AND r.job=c.job AND r.attempt=0)`);
    const conditions = [];
    if (exceptions) conditions.push("status IN ('failed','interrupted','unknown') AND reviewed IS NULL");
    if (account) conditions.push("json_array(json_extract(destination,'$[0]'), json_extract(destination,'$[1]')) = ?");
    const rows = db
      .prepare(
        `SELECT * FROM runs ${conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''}
      ORDER BY updated DESC,id LIMIT 21 OFFSET ?`
      )
      .all(...(account ? [account] : []), (page - 1) * 20) as unknown as Row[];
    return {
      more: rows.length > 20,
      rows: rows.slice(0, 20).map(row => {
        const job = jobs.find(w => w.id === row.job);
        const { digest, ...visible } = row;
        const items = details(db, row.id).map(d =>
          d.state === 'started' && ['interrupted', 'unknown'].includes(row.status) ? { ...d, state: row.status } : d
        );
        const plan = recovery(row, job, items);
        return { ...visible, items, preview: plan?.preview, eligible: !!plan, changed: !job || digest !== hash(JSON.stringify(job)) };
      })
    };
  });
}

export function decide(input: { id: string; updated: number; confirm: boolean; decision: string; account?: string }, jobs: Workflow[], actor: string) {
  check(
    input.confirm === true && typeof input.id === 'string' && Number.isSafeInteger(input.updated) && ['review', 'retry'].includes(input.decision),
    '请明确确认操作'
  );
  const path = file();
  check(existsSync(path), '执行记录不存在', 409);
  const result = transaction(path, db => {
    const row = db.prepare('SELECT * FROM runs WHERE id=?').get(input.id) as unknown as Row | undefined;
    check(row && row.updated === input.updated && !row.reviewed && ['failed', 'interrupted', 'unknown'].includes(row.status), '记录已变化，请刷新', 409);
    if (input.account) check(JSON.stringify(JSON.parse(row.destination).slice(0,2)) === input.account, '该记录属于其他机器人', 409);
    const job = jobs.find(j => j.id === row.job);
    const by = hash(actor).slice(0, 16);
    db.prepare('UPDATE runs SET reviewer=?,reviewed=? WHERE id=?').run(by, Date.now(), row.id);
    if (input.decision === 'review') return;
    const plan = recovery(row, job, details(db, row.id));
    check(job && plan, '任务已变化、曾调用外部动作或可能已发送，禁止补执行', 409);
    const id = insert(db, job, row.minute, row.attempt + 1, by);
    for (const d of plan.prior) {
      db.prepare('INSERT INTO progress(run,step,bubble,kind,state,total,code,updated) VALUES(?,?,?,?,?,?,?,?)').run(
        id,
        d.step,
        d.bubble,
        d.kind,
        d.state,
        d.total,
        d.code,
        d.updated
      );
    }
    db.prepare('UPDATE runs SET issued=?,confirmed=? WHERE id=?').run(row.confirmed, row.confirmed, id);
    return { job, minute: row.minute, id, prior: plan.prior };
  });
  if (result) return { ...result, tracker: tracker(path, result.id, result.prior) };
}
