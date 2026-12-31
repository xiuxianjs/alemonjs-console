import { getGroupAnnualCard, getGroupAnnualReport } from "./annual.js";
import { getGroupActivityRanking, getGroupMemberProfile } from "./activity.js";
import { listGroupReportRuns, states } from "./report-history.js";
import { getGroupReport, resendGroupReport, retryGroupReport, sendGroupReport, testGroupReport } from "./reports.js";
import { getGroupInteraction } from "./interaction.js";
import { getGroupInteractionMenu, getInteractionCard } from "./interaction-chat.js";
import { communityAction, communityActions, listCommunityMembers, listGroupChannels, listGroupRoles, searchGroupMembers } from "./community.js";
import { isChannel, support } from "./support.js";
import { config } from "../../app/config.js";
import { mayManage } from "../moderation/index.js";
import { group, settings, update } from "./rules.js";
import { decide, knownGroups, records, syncJoinRequests } from "./records.js";
import { bypassVerification, restartVerification, review } from "./engine.js";
import { checkGroupPermission, getGroupAccess, getGroupMuteState, listPlatformBlacklist, platformAction, setGroupAccess } from "./access.js";
import { previewCleanup, resolveCleanup } from "./cleanup.js";
import { getNicknameHistory, listSpeakers } from "./stats.js";
import { getGroupCard, sendGroupCard } from "./cards.js";
import { getJoinPolicy, setJoinPolicy } from "./policy.js";
import { getGroupCapabilities } from "./capabilities.js";
import { getGroupHelp } from "./commands.js";
import { getGroupBotInfo, getGroupInfo, getGroupMember, recallGroupReply, refreshGroupMembers } from "./details.js";
import { groupStats, importLegacyGroup, listLegacyGroups, previewLegacyGroup } from "./legacy.js";

// src/features/groups/api.ts
const operations = {
	getGroupAnnualReport,
	getGroupAnnualCard,
	getGroupInteractionMenu,
	getGroupMemberProfile,
	getGroupActivityRanking,
	getGroupInteraction,
	getInteractionCard,
	getGroupReport,
	sendGroupReport,
	testGroupReport,
	retryGroupReport,
	resendGroupReport,
	listGroupReportRuns,
	listCommunityMembers,
	communityAction,
	listGroupRoles,
	listGroupChannels,
	searchGroupMembers,
	syncJoinRequests,
	getGroupCapabilities,
	getGroupHelp,
	getGroupInfo,
	getGroupBotInfo,
	getGroupMember,
	groupStats,
	refreshGroupMembers,
	recallGroupReply,
	restartVerification,
	bypassVerification,
	listLegacyGroups,
	previewLegacyGroup,
	importLegacyGroup,
	listSpeakers,
	getNicknameHistory,
	getGroupCard,
	sendGroupCard,
	getJoinPolicy,
	setJoinPolicy,
	getGroupMuteState,
	checkGroupPermission,
	getGroupAccess,
	setGroupAccess,
	listPlatformBlacklist,
	platformAction,
	previewCleanup,
	resolveCleanup,
	listManagedGroups: async ({ platform, botId, offset = 0, limit = 30 }) => {
		if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) throw Error("分页参数无效");
		const all = (await knownGroups()).filter((g) => g.platform === platform && g.botId === botId);
		return {
			total: all.length,
			items: all.slice(offset, offset + limit)
		};
	},
	getGroupRules: (g) => structuredClone(settings(g)),
	updateGroupRules: update,
	listJoinRequests: (q) => records("requests", q),
	decideJoinRequest: decide,
	listVerifications: (q) => records("challenges", q),
	reviewVerification: review,
	listGuardLogs: (q) => records("logs", q)
};
const jobs = /* @__PURE__ */ new Set();
let accepting = false;
function enableApi() {
	accepting = true;
}
async function drainApi() {
	accepting = false;
	await Promise.allSettled([...jobs]);
}
async function call(method, input, caller, authorize = () => {}) {
	if (!accepting || !Object.hasOwn(operations, method)) throw Error("群管服务不可用");
	const task = Promise.resolve().then(async () => {
		if (method !== "getGroupCapabilities" && method !== "listLegacyGroups" && method !== "listManagedGroups") {
			const g = group(input);
			const p = support(g.platform);
			if (await isChannel(g)) throw Error("QQ 频道请使用群聊管理中的频道接口");
			if (!p.approval && ["listJoinRequests", "decideJoinRequest"].includes(method)) throw Error("平台未接入申请事件");
			if (!p.managed && !(p.v12 && method === "platformAction" && input.action === "rename") && [
				"importLegacyGroup",
				"previewLegacyGroup",
				"previewCleanup",
				"resolveCleanup",
				"getGroupMuteState",
				"platformAction"
			].includes(method)) throw Error("平台未开放该操作");
			if (p.room && (method === "refreshGroupMembers" || !p.memberInfo && method === "restartVerification" || !p.groupInfo && method === "getGroupInfo" || !p.memberInfo && ["getGroupMember", "getGroupBotInfo"].includes(method) || !p.joinEvents && ["restartVerification", "bypassVerification"].includes(method) || !p.recall && method === "recallGroupReply")) throw Error("当前平台未接入此功能");
			if (!p.events && !(p.directory && [
				"getGroupInfo",
				"getGroupMember",
				"refreshGroupMembers"
			].includes(method))) throw Error("该平台未接入此群管功能");
		}
		authorize();
		const run = () => {
			switch (method) {
				case "decideJoinRequest": return operations[method](input, caller, void 0, authorize);
				case "resolveCleanup": return operations[method](input, caller, async () => {
					authorize();
					return true;
				});
				case "syncJoinRequests":
				case "importLegacyGroup":
				case "updateGroupRules":
				case "setGroupAccess":
				case "communityAction":
				case "platformAction":
				case "setJoinPolicy":
				case "testGroupReport":
				case "retryGroupReport":
				case "resendGroupReport":
				case "sendGroupReport":
				case "sendGroupCard":
				case "recallGroupReply":
				case "restartVerification":
				case "bypassVerification":
				case "reviewVerification": return operations[method](input, caller, authorize);
				default: return operations[method](input, caller);
			}
		};
		const result = await run();
		authorize();
		return result;
	});
	jobs.add(task);
	try {
		return await task;
	} finally {
		jobs.delete(task);
	}
}
const text = { type: "string" };
const id = {
	...text,
	minLength: 1,
	maxLength: 256
};
const number = { type: "integer" };
const bool = { type: "boolean" };
const obj = (properties, required = Object.keys(properties)) => ({
	type: "object",
	properties,
	required,
	additionalProperties: false
});
const reportPlan = obj({
	enabled: bool,
	automatic: bool,
	time: text,
	day: number,
	summary: bool,
	peak: bool,
	trend: bool,
	ranking: bool
});
const rules = {
	daily: reportPlan,
	weekly: reportPlan,
	monthly: reportPlan,
	channelId: text,
	muteDuring: bool,
	choiceCount: number,
	choiceTargets: number,
	choiceSets: {
		type: "array",
		items: id,
		maxItems: 4
	},
	delaySeconds: number,
	choicePrompt: text,
	successText: text,
	timeoutText: text,
	failKickText: text,
	remindText: text,
	ownerApproval: bool,
	requestButtons: bool,
	requestTemplate: text,
	cards: bool,
	autoApprove: bool,
	allow: {
		type: "array",
		items: id,
		maxItems: 200
	},
	chat: bool,
	interaction: bool,
	annualGroup: bool,
	annualPersonal: bool,
	interactionMenu: bool,
	activityRanking: bool,
	memberProfile: bool,
	publicRanking: bool,
	personalStats: bool,
	groupOverview: bool,
	interactionCards: bool,
	interactionZone: number,
	rankingSize: number,
	admins: {
		type: "array",
		items: id,
		maxItems: 200
	},
	blacklist: {
		type: "array",
		items: id,
		maxItems: 200
	},
	notify: bool,
	welcomeMention: bool,
	welcome: text,
	leave: text,
	verify: bool,
	timeout: number,
	attempts: number,
	reminder: number,
	penalty: {
		...text,
		enum: ["review", "kick"]
	},
	guard: bool,
	words: {
		type: "array",
		items: id,
		maxItems: 200
	},
	wordMute: number,
	floodCount: number,
	floodSeconds: number,
	floodMute: number,
	exempt: {
		type: "array",
		items: id,
		maxItems: 200
	}
};
const scope = {
	platform: id,
	botId: id,
	groupId: id
};
const filter = obj({
	...scope,
	state: text,
	offset: number,
	limit: number
}, Object.keys(scope));
const page = obj({
	total: number,
	items: {
		type: "array",
		items: obj({
			id,
			userId: id,
			name: text,
			state: text,
			detail: text,
			actor: text,
			createdAt: number,
			updatedAt: number,
			expiresAt: number,
			remaining: number,
			action: text,
			seconds: number,
			reason: text
		})
	}
});
const result = obj({
	id,
	state: text
});
const snapshot = obj({
	rules: obj(rules),
	revision: number
});
const access = obj({
	revision: number,
	chat: bool,
	admins: rules.admins,
	blacklist: rules.blacklist
});
const policy = obj({
	id: text,
	enabled: bool,
	shared: bool,
	remark: text,
	expiresAt: text,
	whitelistCount: number
});
const view = {
	...text,
	enum: [
		"help",
		"panel",
		"ranking",
		"inactive",
		"requests",
		"policy"
	]
};
const totals = obj({
	muted: number,
	kicked: number,
	recalled: number,
	approved: number,
	rejected: number,
	verified: number
});
const migration = obj({
	actor: text,
	fingerprint: id,
	at: number,
	imported: bool,
	preserveRules: bool,
	stats: totals,
	rules: obj(rules),
	ignoredRoles: number,
	conflicts: number,
	speakers: number,
	names: number
});
const interactionPeriod = {
	...text,
	enum: [
		"today",
		"yesterday",
		"week",
		"month",
		"7d",
		"30d"
	]
};
const interactionFields = {
	...scope,
	period: interactionPeriod,
	page: number,
	userId: id
};
const interactionCardSchema = obj({
	trend: obj({
		label: text,
		counts: {
			type: "array",
			items: number
		}
	}),
	title: text,
	subtitle: text,
	rows: {
		type: "array",
		items: obj({
			label: text,
			value: text
		})
	},
	buttons: {
		type: "array",
		items: obj({
			title: text,
			command: text,
			type: {
				...text,
				enum: ["command", "call"]
			}
		})
	}
}, [
	"title",
	"subtitle",
	"rows",
	"buttons"
]);
const reportQuery = {
	...scope,
	kind: {
		...text,
		enum: [
			"daily",
			"weekly",
			"monthly"
		]
	}
};
const runFields = {
	kind: reportQuery.kind,
	id: text,
	state: {
		...text,
		enum: [...states]
	},
	source: text,
	started: number,
	finished: number,
	from: number,
	until: number,
	zone: number,
	channelId: text,
	revision: number,
	mode: text,
	reason: text,
	parent: text,
	test: bool
};
const runResult = obj(runFields);
const reportSend = {
	...reportQuery,
	revision: number,
	confirm: bool
};
const activityWindow = {
	period: interactionPeriod,
	from: number,
	until: number,
	zone: number
};
const annualQuery = obj({
	...scope,
	year: number,
	userId: id
}, Object.keys(scope));
const specs = {
	getGroupAnnualReport: [
		"查询群聊或个人年度汇总",
		annualQuery,
		obj({
			year: number,
			currentYear: number,
			zone: number,
			personal: bool,
			messages: number,
			activeMembers: number,
			activeDays: number,
			longestStreak: number,
			firstDate: text,
			lastDate: text,
			peakDate: text,
			peakMessages: number,
			peakHour: number,
			monthly: {
				type: "array",
				items: number
			},
			hourly: {
				type: "array",
				items: number
			}
		}),
		false
	],
	getGroupAnnualCard: [
		"生成群聊或个人年度报告卡片",
		annualQuery,
		interactionCardSchema,
		false
	],
	getGroupInteractionMenu: [
		"获取本群已启用的互动入口",
		obj(scope),
		interactionCardSchema,
		false
	],
	getGroupActivityRanking: [
		"查询群活跃榜",
		obj({
			...scope,
			period: interactionPeriod,
			page: number
		}, Object.keys(scope)),
		obj({
			...activityWindow,
			page: number,
			size: number,
			total: number,
			items: {
				type: "array",
				items: obj({
					rank: number,
					name: text,
					activeDays: number,
					activeHours: number,
					messages: number
				})
			}
		}),
		false
	],
	getGroupMemberProfile: [
		"获取成员群名片统计",
		obj({
			...scope,
			userId: id,
			period: interactionPeriod
		}, [...Object.keys(scope), "userId"]),
		obj({
			...activityWindow,
			name: text,
			hidden: bool,
			messages: number,
			rank: number,
			activeDays: number,
			longestStreak: number,
			peakHour: number,
			peakMessages: number,
			hourly: {
				type: "array",
				items: number
			},
			days: {
				type: "array",
				items: obj({
					date: number,
					messages: number
				})
			}
		}),
		false
	],
	listGroupReportRuns: [
		"按群和时间查询报表推送记录",
		obj({
			...scope,
			kind: reportQuery.kind,
			state: runFields.state,
			from: number,
			until: number,
			offset: number,
			limit: number
		}, Object.keys(scope)),
		obj({
			total: number,
			items: {
				type: "array",
				items: obj({
					...runFields,
					retryable: bool
				})
			}
		}),
		false
	],
	testGroupReport: [
		"向本群发送带测试标记的报表",
		obj(reportSend),
		runResult,
		true
	],
	retryGroupReport: [
		"重试本群失败报表",
		obj({
			...scope,
			id,
			revision: number,
			confirm: bool
		}),
		runResult,
		true
	],
	resendGroupReport: [
		"按所属日期向本群补发报表",
		obj({
			...reportSend,
			date: text
		}),
		runResult,
		true
	],
	getGroupReport: [
		"生成已结束的群聊日报、周报或月报",
		obj(reportQuery),
		obj({
			kind: reportQuery.kind,
			from: number,
			until: number,
			zone: number,
			revision: number,
			card: interactionCardSchema
		}),
		false
	],
	sendGroupReport: [
		"立即推送本群已配置的互动报表",
		obj(reportSend),
		runResult,
		true
	],
	getGroupInteraction: [
		"群聊互动统计、公开排名与成员发言",
		obj(interactionFields, Object.keys(scope)),
		obj({
			period: interactionPeriod,
			from: number,
			until: number,
			zone: number,
			page: number,
			size: number,
			total: number,
			items: {
				type: "array",
				items: obj({
					rank: number,
					name: text,
					messages: number
				})
			},
			messages: number,
			active: number,
			mine: number,
			rank: number,
			hidden: bool,
			days: {
				type: "array",
				items: obj({
					date: number,
					messages: number,
					mine: number
				})
			},
			mineHourly: {
				type: "array",
				items: number
			},
			hourly: {
				type: "array",
				items: number
			}
		}),
		false
	],
	getInteractionCard: [
		"群聊互动卡片与快捷操作",
		obj({
			...interactionFields,
			view: {
				...text,
				enum: [
					"ranking",
					"overview",
					"personal",
					"menu",
					"activity",
					"profile"
				]
			}
		}, [...Object.keys(scope), "view"]),
		interactionCardSchema,
		false
	],
	listCommunityMembers: [
		"读取频道成员或 Telegram 管理员样本",
		obj(scope),
		obj({
			partial: bool,
			items: {
				type: "array",
				items: obj({
					id,
					name: text
				})
			}
		}),
		false
	],
	listGroupChannels: [
		"读取服务器频道",
		obj(scope),
		obj({
			partial: bool,
			items: {
				type: "array",
				items: obj({
					id,
					name: text,
					text: bool
				})
			}
		}),
		false
	],
	listGroupRoles: [
		"读取服务器身份组",
		obj(scope),
		obj({
			partial: bool,
			items: {
				type: "array",
				items: obj({
					id,
					name: text,
					locked: bool
				})
			}
		}),
		false
	],
	searchGroupMembers: [
		"按关键词实时查询成员",
		obj({
			...scope,
			keyword: id
		}),
		obj({
			partial: bool,
			items: {
				type: "array",
				items: obj({
					id,
					name: text
				})
			}
		}),
		false
	],
	communityAction: [
		"服务器成员、身份组、频道及抖音群名管理",
		obj({
			...scope,
			action: {
				...text,
				enum: [...communityActions]
			},
			userId: id,
			resourceId: id,
			messageId: id,
			value: text,
			seconds: number,
			requestId: id,
			confirm: bool
		}, [
			...Object.keys(scope),
			"action",
			"requestId",
			"confirm"
		]),
		result,
		true
	],
	syncJoinRequests: [
		"补录 QQ 官方群入群申请，不触发自动审批",
		obj(scope),
		obj({
			total: number,
			inserted: number
		}),
		true
	],
	getGroupCapabilities: [
		"查询本群平台能力与机器人身份",
		obj(scope),
		obj({
			...scope,
			online: bool,
			protocol: text,
			role: text,
			items: {
				type: "array",
				items: obj({
					key: text,
					label: text,
					source: text,
					status: text,
					reason: text
				})
			}
		}),
		false
	],
	getGroupHelp: [
		"读取群管指令说明",
		obj(scope),
		obj({ text }),
		false
	],
	getGroupInfo: [
		"实时读取群资料",
		obj(scope),
		obj({
			groupId: id,
			name: text,
			description: text,
			memberCount: number,
			ownerId: text
		}),
		false
	],
	getGroupBotInfo: [
		"读取本群机器人身份和权限",
		obj(scope),
		obj({
			role: text,
			receiveMode: text,
			proactive: text,
			permissions: {
				type: "array",
				items: text
			}
		}),
		false
	],
	getGroupMember: [
		"读取单个群成员实时资料",
		obj({
			...scope,
			userId: id
		}),
		obj({
			userId: id,
			name: text,
			role: text,
			protected: bool,
			master: bool,
			joinedAt: number
		}),
		false
	],
	groupStats: [
		"累计处置和审批统计",
		obj(scope),
		totals,
		false
	],
	refreshGroupMembers: [
		"调度刷新成员列表",
		obj(scope),
		obj({ queued: bool }),
		true
	],
	recallGroupReply: [
		"撤回本插件最近两分钟的最后一条群管回复",
		obj({
			...scope,
			confirm: bool
		}),
		result,
		true
	],
	restartVerification: [
		"为指定普通成员重新出题",
		obj({
			...scope,
			userId: id,
			confirm: bool
		}),
		result,
		true
	],
	bypassVerification: [
		"放行指定成员的当前验证",
		obj({
			...scope,
			userId: id,
			confirm: bool
		}),
		result,
		true
	],
	listLegacyGroups: [
		"发现旧群管数据中的群",
		obj({
			platform: id,
			botId: id
		}),
		obj({ items: {
			type: "array",
			items: obj({
				groupId: id,
				imported: bool
			})
		} }),
		true
	],
	previewLegacyGroup: [
		"预览旧群数据与冲突",
		obj(scope),
		migration,
		true
	],
	importLegacyGroup: [
		"按预览导入旧群数据",
		obj({
			...scope,
			fingerprint: id,
			confirm: bool
		}),
		migration,
		true
	],
	listSpeakers: [
		"发言榜和潜水榜",
		obj({
			...scope,
			days: number,
			inactive: bool,
			offset: number,
			limit: number
		}, Object.keys(scope)),
		obj({
			enabled: bool,
			total: number,
			items: {
				type: "array",
				items: obj({
					userId: id,
					name: text,
					messages: number,
					lastSeen: number
				})
			}
		}),
		false
	],
	getNicknameHistory: [
		"读取成员最近 50 条昵称记录",
		obj({
			...scope,
			userId: id
		}),
		obj({
			enabled: bool,
			userId: id,
			items: {
				type: "array",
				items: obj({
					name: text,
					at: number
				})
			}
		}),
		false
	],
	getJoinPolicy: [
		"查询 QQ 官方审批策略",
		obj(scope),
		policy,
		false
	],
	setJoinPolicy: [
		"修改当前群独占的 QQ 官方审批策略",
		obj({
			...scope,
			id: text,
			enabled: bool,
			confirm: bool
		}),
		policy,
		true
	],
	getGroupCard: [
		"读取群管卡片内容与操作",
		obj({
			...scope,
			view,
			days: number
		}, [...Object.keys(scope), "view"]),
		obj({
			title: text,
			subtitle: text,
			rows: {
				type: "array",
				items: obj({
					label: text,
					value: text
				})
			},
			buttons: {
				type: "array",
				items: obj({
					title: text,
					command: text,
					type: {
						...text,
						enum: ["command", "call"]
					}
				})
			}
		}),
		false
	],
	sendGroupCard: [
		"发送带可用快捷操作的群管卡片",
		obj({
			...scope,
			view,
			days: number,
			confirm: bool
		}, [
			...Object.keys(scope),
			"view",
			"confirm"
		]),
		obj({
			state: text,
			mode: text
		}),
		true
	],
	getGroupMuteState: [
		"读取平台全员和成员禁言状态",
		obj(scope),
		obj({
			mode: text,
			members: {
				type: "array",
				items: obj({
					userId: id,
					name: text,
					expiresAt: text
				})
			}
		}),
		false
	],
	checkGroupPermission: [
		"核对本群成员的管理与授权权限",
		obj({
			...scope,
			userId: id
		}),
		obj({
			role: text,
			delegated: bool,
			canManage: bool,
			canGrant: bool
		}),
		false
	],
	getGroupAccess: [
		"读取本群授权和本地黑名单",
		obj(scope),
		access,
		false
	],
	setGroupAccess: [
		"修改本群授权或本地黑名单",
		obj({
			...scope,
			list: {
				...text,
				enum: ["admins", "blacklist"]
			},
			userId: id,
			enabled: bool,
			revision: number,
			confirm: bool
		}),
		access,
		true
	],
	listPlatformBlacklist: [
		"读取 QQ 官方黑名单",
		obj({
			...scope,
			after: text
		}, Object.keys(scope)),
		obj({
			next: text,
			items: {
				type: "array",
				items: obj({
					userId: id,
					name: text,
					bannedAt: text
				})
			}
		}),
		false
	],
	platformAction: [
		"平台黑名单、全员禁言、群名、名片、头衔及管理员",
		obj({
			...scope,
			action: {
				...text,
				enum: [
					"ban",
					"unban",
					"muteAll",
					"unmuteAll",
					"rename",
					"card",
					"title",
					"grantAdmin",
					"revokeAdmin"
				]
			},
			value: text,
			requestId: id,
			confirm: bool,
			userId: id
		}, [
			...Object.keys(scope),
			"action",
			"requestId",
			"confirm"
		]),
		result,
		true
	],
	previewCleanup: [
		"生成五分钟有效的清理预览",
		obj({
			...scope,
			days: number
		}),
		obj({
			id,
			expiresAt: number,
			since: number,
			days: number,
			total: number,
			items: {
				type: "array",
				items: obj({
					userId: id,
					name: text,
					joinedAt: number,
					lastSeen: number
				})
			}
		}),
		true
	],
	resolveCleanup: [
		"确认或取消清理预览",
		obj({
			...scope,
			id,
			execute: bool,
			confirm: bool
		}),
		obj({
			cancelled: bool,
			items: {
				type: "array",
				items: obj({
					userId: id,
					state: text
				})
			}
		}),
		true
	],
	listManagedGroups: [
		"列出本账号已知群聊和待审批数",
		obj({
			platform: id,
			botId: id,
			offset: number,
			limit: number
		}, ["platform", "botId"]),
		obj({
			total: number,
			items: {
				type: "array",
				items: obj({
					...scope,
					name: text,
					pending: number
				})
			}
		}),
		false
	],
	getGroupRules: [
		"读取分群规则和版本",
		obj(scope),
		snapshot,
		false
	],
	updateGroupRules: [
		"按版本合并分群配置",
		obj({
			...scope,
			revision: number,
			patch: obj(rules, []),
			confirm: bool
		}),
		snapshot,
		true
	],
	listJoinRequests: [
		"分页读取群申请，不返回审批凭据",
		filter,
		page,
		false
	],
	decideJoinRequest: [
		"同意或拒绝一条待处理入群申请",
		obj({
			...scope,
			id,
			approve: bool,
			confirm: bool,
			reason: text
		}, [
			...Object.keys(scope),
			"id",
			"approve",
			"confirm"
		]),
		result,
		true
	],
	listVerifications: [
		"查询验证状态，不公开验证答案",
		filter,
		page,
		false
	],
	reviewVerification: [
		"人工放行或取消验证，不移出成员",
		obj({
			...scope,
			id,
			accept: bool,
			confirm: bool
		}),
		result,
		true
	],
	listGuardLogs: [
		"分页读取自动群管处置记录",
		filter,
		page,
		false
	]
};
const groupActions = Object.fromEntries(Object.keys(specs).map((method) => {
	const [description, inputSchema, outputSchema, write] = specs[method];
	const allowed = (caller) => {
		const readers = config().groupReaders;
		return mayManage(caller) || !write && !!caller && Array.isArray(readers) && readers.includes(caller);
	};
	return [method, {
		description,
		inputSchema,
		outputSchema,
		effect: write ? "write" : "read",
		authorize: (_, { callerApp }) => allowed(callerApp),
		handler: (input, { callerApp }) => call(method, input, callerApp, () => {
			if (!allowed(callerApp)) throw Error("群管授权已失效");
		})
	}];
}));

export { call, drainApi, enableApi, groupActions, operations };