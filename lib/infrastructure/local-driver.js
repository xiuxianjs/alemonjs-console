import { DatabaseSync } from "node:sqlite";

// src/infrastructure/local-driver.ts
const OPEN_CREATE = 4;
const OPEN_READWRITE = 2;
var Database = class {
	filename;
	db;
	constructor(filename, _flags, done) {
		this.filename = filename;
		this.db = new DatabaseSync(filename);
		this.db.exec("PRAGMA busy_timeout = 2000");
		queueMicrotask(() => done(null));
	}
	serialize(run) {
		run();
	}
	close(done) {
		this.db.close();
		done?.(null);
	}
	all(sql, args, done) {
		const cb = typeof args === "function" ? args : done;
		try {
			const statement = this.db.prepare(sql);
			cb(null, (typeof args === "function" ? statement.all() : Array.isArray(args) ? statement.all(...args) : statement.all(args)).map((row) => ({ ...row })));
		} catch (error) {
			cb(error);
		}
	}
	run(sql, args = [], done) {
		try {
			const statement = this.db.prepare(sql);
			const bind = (value) => typeof value === "boolean" ? Number(value) : value;
			const result = Array.isArray(args) ? statement.run(...args.map(bind)) : statement.run(Object.fromEntries(Object.entries(args).map(([k, v]) => [k, bind(v)])));
			done?.call({
				changes: Number(result.changes),
				lastID: Number(result.lastInsertRowid)
			}, null);
		} catch (error) {
			if (!done) throw error;
			done(error);
		}
	}
};

export { Database, OPEN_CREATE, OPEN_READWRITE };