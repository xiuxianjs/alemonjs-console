import { config } from "../app/config.js";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DataTypes, Sequelize } from "sequelize";
import { getSequelize } from "@alemonjs/db";

// src/infrastructure/sql.ts
const importCaller = (app) => createHash("sha256").update(JSON.stringify([app ? "plugin" : "panel", app])).digest("hex");
const primary = {
	type: DataTypes.STRING(64),
	primaryKey: true
};
const required = {
	allowNull: false,
	type: DataTypes.STRING(256)
};
const settings = {
	freezeTableName: true,
	timestamps: false,
	charset: "utf8mb4",
	collate: "utf8mb4_bin"
};
let startup;
async function open() {
	const instance = config().database?.trim();
	if (!instance) mkdirSync(resolve("data/alemonjs-console"), { recursive: true });
	const dialectModule = instance ? void 0 : await import("./local-driver.js");
	const db = instance ? getSequelize(instance) : new Sequelize({
		dialect: "sqlite",
		dialectModule,
		storage: resolve("data/alemonjs-console/console.sqlite"),
		logging: false
	});
	function model(name, fields, indexes = []) {
		return db.models[name] ?? db.define(name, fields, {
			...settings,
			indexes: indexes.map((fields) => ({ fields }))
		});
	}
	try {
		const chatPreferences = model("ac_chat_preferences", {
			id: { ...primary },
			owner: DataTypes.STRING(64),
			updated: DataTypes.BIGINT,
			payload: DataTypes.TEXT("long")
		}, [["owner", "updated"], ["updated"]]);
		const chatRooms = model("ac_chat_rooms", {
			id: { ...primary },
			account: DataTypes.STRING(64),
			updated: DataTypes.BIGINT,
			address: DataTypes.TEXT
		}, [["account", "updated"], ["updated"]]);
		const chatHealth = model("ac_chat_health", {
			id: { ...primary },
			payload: DataTypes.TEXT
		});
		const chatProfiles = model("ac_chat_profiles", {
			id: { ...primary },
			reader: DataTypes.STRING(64),
			until: DataTypes.BIGINT
		}, [["until"]]);
		const chatReads = model("ac_chat_reads", {
			id: { ...primary },
			through: DataTypes.BIGINT
		});
		const chatIncoming = model("ac_chat_incoming", {
			id: { ...primary },
			room: DataTypes.STRING(64),
			at: DataTypes.BIGINT,
			mentioned: DataTypes.INTEGER
		}, [["room", "at"], ["at"]]);
		const chatReceipts = model("ac_chat_receipts", {
			id: { ...primary },
			at: DataTypes.BIGINT
		}, [["at"]]);
		const chatMessages = model("ac_chat_messages", {
			id: { ...primary },
			room: DataTypes.STRING(64),
			at: DataTypes.BIGINT,
			body: DataTypes.TEXT
		}, [[
			"room",
			"at",
			"id"
		], ["at"]]);
		const sets = model("ac_directories", {
			id: { ...primary },
			owner: DataTypes.STRING(64),
			platform: { ...required },
			botId: { ...required },
			kind: DataTypes.STRING(16),
			groupId: { ...required },
			updatedAt: DataTypes.BIGINT,
			partial: DataTypes.BOOLEAN,
			digest: DataTypes.STRING(64)
		}, [["owner", "kind"]]);
		const entries = model("ac_contacts", {
			pk: { ...primary },
			directory: DataTypes.STRING(64),
			position: DataTypes.INTEGER,
			id: { ...required },
			name: DataTypes.TEXT,
			note: DataTypes.TEXT,
			destination: DataTypes.TEXT,
			memberProtected: DataTypes.BOOLEAN,
			scope: DataTypes.STRING(16),
			lastSeen: DataTypes.BIGINT,
			count: DataTypes.BIGINT,
			role: DataTypes.TEXT
		}, [["directory", "position"]]);
		const pushSettings = model("ac_push_settings", {
			id: { ...primary },
			payload: DataTypes.TEXT("long")
		});
		const campaigns = model("ac_push_jobs", {
			id: { ...primary },
			owner: DataTypes.STRING(64),
			caller: DataTypes.STRING(64),
			fingerprint: DataTypes.STRING(64),
			state: DataTypes.STRING(20),
			revision: DataTypes.INTEGER,
			dueAt: DataTypes.BIGINT,
			createdAt: DataTypes.BIGINT,
			payload: DataTypes.TEXT("long")
		}, [
			["state", "dueAt"],
			["owner", "createdAt"],
			["caller", "createdAt"]
		]);
		const pushes = model("ac_pushes", {
			id: { ...primary },
			owner: DataTypes.STRING(64),
			caller: { ...required },
			fingerprint: DataTypes.STRING(64),
			state: DataTypes.STRING(20),
			createdAt: DataTypes.BIGINT
		}, [["owner", "createdAt"]]);
		const events = model("ac_moderation", {
			id: { ...primary },
			owner: DataTypes.STRING(64),
			groupId: { ...required },
			userId: { ...required },
			operation: DataTypes.STRING(32),
			caller: { ...required },
			state: DataTypes.STRING(20),
			createdAt: DataTypes.BIGINT,
			seconds: DataTypes.INTEGER
		}, [["owner", "createdAt"]]);
		const activity = model("ac_activity", {
			id: { ...primary },
			owner: DataTypes.STRING(64),
			groupKey: DataTypes.STRING(64),
			userId: { ...required },
			name: DataTypes.TEXT,
			lastSeen: DataTypes.BIGINT
		}, [["groupKey", "lastSeen"]]);
		const interactionDays = model("ac_interaction_days", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			actor: DataTypes.STRING(64),
			bucket: DataTypes.BIGINT,
			bins: DataTypes.TEXT
		}, [
			["directory", "bucket"],
			["actor", "bucket"],
			["bucket"]
		]);
		const interactionHours = model("ac_interaction_hours", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			actor: DataTypes.STRING(64),
			bucket: DataTypes.BIGINT,
			messages: DataTypes.BIGINT
		}, [["directory", "bucket"], ["bucket"]]);
		const interactionUsers = model("ac_interaction_users", {
			id: { ...primary },
			name: DataTypes.TEXT,
			hidden: DataTypes.BOOLEAN,
			updated: DataTypes.BIGINT
		}, [["updated"]]);
		const groupReportRuns = model("ac_group_report_runs", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			kind: DataTypes.STRING(16),
			started: DataTypes.BIGINT,
			state: DataTypes.STRING(24),
			detail: DataTypes.TEXT
		}, [["started"], ["directory", "started"]]);
		const interactionSeen = model("ac_interaction_seen", {
			id: { ...primary },
			received: DataTypes.BIGINT
		}, [["received"]]);
		const speakers = model("ac_speakers", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			userId: { ...required },
			name: DataTypes.TEXT,
			history: DataTypes.TEXT,
			seen: DataTypes.TEXT,
			messages: DataTypes.BIGINT,
			lastSeen: DataTypes.BIGINT
		}, [["directory", "lastSeen"], ["directory", "messages"]]);
		const imports = model("ac_qq_imports", {
			id: { ...primary },
			platform: { ...required },
			botId: { ...required },
			groupId: { ...required },
			actor: DataTypes.TEXT,
			at: DataTypes.BIGINT,
			stats: DataTypes.TEXT,
			report: DataTypes.TEXT
		});
		const coverage = model("ac_activity_since", {
			id: { ...primary },
			since: DataTypes.BIGINT
		});
		const rooms = model("ac_group_index", {
			id: { ...primary },
			platform: { ...required },
			botId: { ...required },
			groupId: { ...required },
			name: DataTypes.TEXT
		});
		const rules = model("ac_group_rules", {
			id: { ...primary },
			platform: { ...required },
			botId: { ...required },
			groupId: { ...required },
			revision: DataTypes.INTEGER,
			body: DataTypes.TEXT
		});
		const record = () => ({
			id: { ...primary },
			directory: DataTypes.STRING(64),
			platform: { ...required },
			botId: { ...required },
			groupId: { ...required },
			userId: { ...required },
			name: DataTypes.TEXT,
			state: DataTypes.STRING(24),
			createdAt: DataTypes.BIGINT,
			expiresAt: DataTypes.BIGINT,
			updatedAt: DataTypes.BIGINT,
			actor: { ...required },
			detail: DataTypes.TEXT
		});
		const requests = model("ac_join_requests", {
			...record(),
			flag: DataTypes.TEXT,
			subtype: DataTypes.STRING(16),
			reason: DataTypes.TEXT,
			filtered: DataTypes.BOOLEAN
		}, [["directory", "createdAt"], ["state", "expiresAt"]]);
		const challenges = model("ac_verifications", {
			...record(),
			answer: DataTypes.STRING(32),
			seen: DataTypes.TEXT,
			progress: DataTypes.INTEGER,
			attempts: DataTypes.INTEGER,
			remaining: DataTypes.INTEGER,
			remindAt: DataTypes.BIGINT,
			penalty: DataTypes.STRING(16)
		}, [[
			"directory",
			"userId",
			"state"
		], ["state", "expiresAt"]]);
		const syncStates = model("ac_sync_states", {
			id: { ...primary },
			platform: { ...required },
			botId: { ...required },
			kind: DataTypes.STRING(16),
			payload: DataTypes.TEXT("long")
		});
		const recentReceipts = model("ac_recent_receipts", {
			id: { ...primary },
			hashes: DataTypes.TEXT
		});
		const flowRuns = model("ac_flow_runs", {
			id: { ...primary },
			flowId: { ...required },
			started: DataTypes.BIGINT,
			status: DataTypes.STRING(12),
			body: DataTypes.TEXT("long")
		}, [["flowId", "started"], ["started"]]);
		const messageStats = model("ac_message_stats", {
			command: DataTypes.TEXT,
			platform: { ...required },
			botId: { ...required },
			id: { ...primary },
			owner: DataTypes.STRING(64),
			received: DataTypes.BIGINT,
			scope: DataTypes.STRING(8),
			sender: DataTypes.STRING(64),
			outcome: DataTypes.STRING(16),
			reply: DataTypes.STRING(12)
		}, [["owner", "received"], ["received"]]);
		const socialRequests = model("ac_social_requests", {
			platform: { ...required },
			botId: { ...required },
			fingerprint: { ...primary },
			id: DataTypes.STRING(64),
			owner: DataTypes.STRING(64),
			createdAt: DataTypes.BIGINT,
			state: DataTypes.STRING(20),
			payload: DataTypes.TEXT("long")
		}, [
			["owner", "createdAt"],
			["createdAt"],
			["id"]
		]);
		const reportRuns = model("ac_sync_report_runs", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			createdAt: DataTypes.BIGINT,
			period: DataTypes.STRING(8),
			dueAt: DataTypes.BIGINT,
			payload: DataTypes.TEXT("long"),
			tables: DataTypes.TEXT("long")
		}, [["directory", "createdAt"], ["dueAt"]]);
		const notificationJobs = model("ac_sync_notifications", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			createdAt: DataTypes.BIGINT,
			state: DataTypes.STRING(16),
			payload: DataTypes.TEXT("long")
		}, [["directory", "createdAt"], ["state", "createdAt"]]);
		const syncRecords = model("ac_sync_records", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			caller: DataTypes.STRING(64),
			createdAt: DataTypes.BIGINT,
			summary: DataTypes.TEXT("long")
		}, [["directory", "createdAt"]]);
		const syncDetails = model("ac_sync_details", {
			id: { ...primary },
			record: DataTypes.STRING(64),
			position: DataTypes.INTEGER,
			payload: DataTypes.TEXT("long")
		}, [["record", "position"]]);
		const contactJobs = model("ac_contact_jobs", {
			id: { ...primary },
			directory: DataTypes.STRING(64),
			caller: DataTypes.STRING(64),
			state: DataTypes.STRING(16),
			createdAt: DataTypes.BIGINT,
			updatedAt: DataTypes.BIGINT,
			processed: DataTypes.INTEGER,
			total: DataTypes.INTEGER,
			receipt: DataTypes.TEXT("long"),
			payload: DataTypes.TEXT("long"),
			fingerprint: DataTypes.STRING(64)
		}, [["state", "createdAt"], ["directory", "createdAt"]]);
		const contactImports = model("ac_contact_imports", {
			caller: DataTypes.STRING(64),
			id: { ...primary },
			directory: DataTypes.STRING(64),
			createdAt: DataTypes.BIGINT,
			summary: DataTypes.TEXT("long"),
			issues: DataTypes.TEXT("long"),
			undo: DataTypes.TEXT("long")
		}, [["directory", "createdAt"]]);
		const logs = model("ac_guard_log", {
			...record(),
			action: DataTypes.STRING(24),
			seconds: DataTypes.INTEGER
		}, [["directory", "createdAt"]]);
		for (const table of [
			sets,
			entries,
			pushSettings,
			syncStates,
			recentReceipts,
			flowRuns,
			messageStats,
			socialRequests,
			reportRuns,
			notificationJobs,
			syncRecords,
			syncDetails,
			contactJobs,
			contactImports,
			campaigns,
			pushes,
			events,
			activity,
			interactionDays,
			interactionHours,
			interactionUsers,
			groupReportRuns,
			interactionSeen,
			speakers,
			imports,
			coverage,
			chatPreferences,
			chatRooms,
			chatHealth,
			chatProfiles,
			chatReads,
			chatIncoming,
			chatReceipts,
			chatMessages,
			rooms,
			rules,
			requests,
			challenges,
			logs
		]) await table.sync();
		const qi = db.getQueryInterface();
		const runsTable = groupReportRuns.getTableName();
		if (!(await qi.describeTable(runsTable)).detail) await qi.addColumn(runsTable, "detail", DataTypes.TEXT);
		const contactsTable = entries.getTableName();
		const columns = await qi.describeTable(contactsTable);
		if (!columns.destination) await qi.addColumn(contactsTable, "destination", DataTypes.TEXT);
		if (!columns.memberProtected) await qi.addColumn(contactsTable, "memberProtected", DataTypes.BOOLEAN);
		const name = contactImports.getTableName();
		if (!(await qi.describeTable(name)).caller) await qi.addColumn(name, "caller", DataTypes.STRING(64));
		for (;;) {
			const legacy = await contactImports.findAll({
				where: { caller: null },
				attributes: ["id", "summary"],
				limit: 250
			});
			if (!legacy.length) break;
			await db.transaction(async (transaction) => {
				for (const row of legacy) {
					const { actor } = JSON.parse(String(row.get("summary")));
					await row.update({ caller: importCaller(typeof actor === "string" && actor !== "控制台" ? actor : void 0) }, { transaction });
				}
			});
		}
		return {
			db,
			sets,
			entries,
			pushSettings,
			syncStates,
			recentReceipts,
			flowRuns,
			messageStats,
			socialRequests,
			reportRuns,
			notificationJobs,
			syncRecords,
			syncDetails,
			contactJobs,
			contactImports,
			campaigns,
			pushes,
			events,
			activity,
			interactionDays,
			interactionHours,
			interactionUsers,
			groupReportRuns,
			interactionSeen,
			speakers,
			imports,
			coverage,
			chatPreferences,
			chatRooms,
			chatHealth,
			chatProfiles,
			chatReads,
			chatIncoming,
			chatReceipts,
			chatMessages,
			rooms,
			rules,
			requests,
			challenges,
			logs,
			instance,
			owned: !instance
		};
	} catch (e) {
		if (!instance) await db.close();
		throw e;
	}
}
function sql() {
	return startup ??= open().catch((e) => {
		startup = void 0;
		throw e;
	});
}
let chain = Promise.resolve();
function write(fn) {
	const task = chain.then(fn);
	chain = task.then(() => {}, () => {});
	return task;
}
async function close() {
	await chain;
	const pool = await startup;
	startup = void 0;
	if (pool?.owned) await pool.db.close();
}

export { close, importCaller, sql, write };