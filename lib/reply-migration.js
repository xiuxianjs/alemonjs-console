import { eventReplies, validateEventReply } from "./engine/event-replies.js";
import { content, validateRules } from "./engine/storage.js";
import { ConsoleError, check, hash, home } from "alemonjs/panel";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// src/reply-migration.ts
function paths(kind) {
	check(kind === "commands" || kind === "events", "请选择指令或事件");
	const name = kind === "commands" ? "rules.json" : "event-replies.json";
	const root = join(home(), "operations");
	const dir = join(root, kind);
	for (const folder of [root, dir]) if (existsSync(folder)) check(lstatSync(folder).isDirectory(), "运营存储目录异常", 409);
	return {
		root,
		dir,
		name,
		target: join(dir, name),
		archive: join(home(), name),
		log: join(dir, "migration.json")
	};
}
function read(file) {
	const stat = lstatSync(file);
	check(stat.isFile() && stat.size <= 33554432, "气泡文件不是普通文件或超过 32 MiB", 409);
	return readFileSync(file);
}
function migrationRecord(kind, file) {
	try {
		const record = JSON.parse(read(file).toString("utf8"));
		if (/^[a-f0-9]{64}$/.test(record.digest) && record.id === hash(kind + ":" + record.digest) && Number.isSafeInteger(record.count) && record.count >= 0 && Number.isSafeInteger(record.time)) return record;
	} catch {}
	throw new ConsoleError("迁移记录异常，请检查备份", 409);
}
function migrationState(kind) {
	const p = paths(kind);
	if (existsSync(p.target)) check(lstatSync(p.target).isFile(), "运营文件异常", 409);
	const pending = existsSync(p.archive) && !existsSync(p.target);
	if (pending && existsSync(p.dir)) check(!readdirSync(p.dir).length, "运营目录已有数据但缺少规则文件，请先核对备份", 409);
	let record;
	if (existsSync(p.log)) {
		check(existsSync(p.target), "已迁移的运营文件缺失，请从备份恢复，已禁止覆盖", 409);
		const { id, count, time } = migrationRecord(kind, p.log);
		record = {
			id,
			count,
			time,
			removed: !existsSync(p.archive)
		};
	}
	return {
		pending,
		record
	};
}
function migrateReplies(kind) {
	const p = paths(kind);
	check(migrationState(kind).pending, "没有可迁移的历史数据，已有数据不会被覆盖", 409);
	const raw = read(p.archive);
	let stored;
	try {
		stored = JSON.parse(raw.toString("utf8"));
	} catch {
		throw new ConsoleError("历史文件无法解析，旧数据已保留", 409);
	}
	check(stored?.version === 1 && Array.isArray(stored.rules), "历史数据格式不支持", 409);
	if (kind === "commands") validateRules(stored.rules);
	else {
		const events = stored.rules.map((item) => validateEventReply(item).event);
		check(new Set(events).size === events.length, "历史事件重复", 409);
	}
	const digest = hash(raw);
	const record = {
		id: hash(kind + ":" + digest),
		digest,
		count: stored.rules.length,
		time: Date.now()
	};
	mkdirSync(p.root, {
		recursive: true,
		mode: 448
	});
	const tmp = mkdtempSync(join(p.root, ".migrate-"));
	try {
		const options = {
			mode: 384,
			flag: "wx"
		};
		writeFileSync(join(tmp, p.name), raw, options);
		writeFileSync(join(tmp, "migration.json"), JSON.stringify(record), options);
		check(read(p.archive).equals(raw), "历史数据或目标已变化，请刷新", 409);
		if (existsSync(p.dir)) try {
			rmdirSync(p.dir);
		} catch {
			throw new ConsoleError("迁移目标已变化，请刷新", 409);
		}
		renameSync(tmp, p.dir);
		if (kind === "commands") content(true);
		else eventReplies(true);
	} finally {
		if (existsSync(tmp)) rmSync(tmp, {
			recursive: true,
			force: true
		});
	}
}
function removeLegacy(kind, id) {
	const p = paths(kind);
	const state = migrationState(kind);
	check(!state.pending && existsSync(p.target) && state.record && !state.record.removed && state.record.id === id, "迁移记录已变化", 409);
	const record = migrationRecord(kind, p.log);
	check(hash(kind + ":" + record.digest) === id && hash(read(p.archive)) === record.digest, "旧副本已变化，拒绝删除", 409);
	unlinkSync(p.archive);
}

export { migrateReplies, migrationState, removeLegacy };