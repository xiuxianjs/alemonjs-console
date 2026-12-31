// The application market installs packages with --ignore-scripts, so the
// sqlite3 native addon may not be built. Adapt Node's built-in SQLite only
// for the Sequelize 6 calls used by this plugin.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
type Params = SQLInputValue[] | Record<string, SQLInputValue>;
type Callback = (error: unknown, rows?: unknown[]) => void;
export const OPEN_CREATE = 4,
  OPEN_READWRITE = 2;
export class Database {
  private db: DatabaseSync;
  constructor(readonly filename: string, _flags: number, done: Callback) {
    this.db = new DatabaseSync(filename);
    this.db.exec('PRAGMA busy_timeout = 2000');
    queueMicrotask(() => done(null));
  }
  serialize(run: () => void) {
    run();
  }
  close(done?: Callback) {
    this.db.close();
    done?.(null);
  }
  all(sql: string, args: Params | Callback, done?: Callback) {
    const cb = typeof args === 'function' ? args : done!;
    try {
      const statement = this.db.prepare(sql);
      const rows = typeof args === 'function' ? statement.all() : Array.isArray(args) ? statement.all(...args) : statement.all(args);
      cb(
        null,
        rows.map((row) => ({ ...row }))
      );
    } catch (error) {
      cb(error);
    }
  }
  run(sql: string, args: Params = [], done?: Callback) {
    try {
      const statement = this.db.prepare(sql);
      const bind = (value: unknown) => (typeof value === 'boolean' ? Number(value) : (value as SQLInputValue));
      const result = Array.isArray(args)
        ? statement.run(...args.map(bind))
        : statement.run(Object.fromEntries(Object.entries(args).map(([k, v]) => [k, bind(v)])));
      done?.call({ changes: Number(result.changes), lastID: Number(result.lastInsertRowid) }, null);
    } catch (error) {
      if (!done) throw error;
      done(error);
    }
  }
}
