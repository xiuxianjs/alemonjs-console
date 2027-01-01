import { buttonGroup, platformCallbacks } from "../card-delivery.js";
import { support } from "./support.js";
import { validId } from "../../infrastructure/storage.js";
import { rememberReply } from "./details.js";
import { available } from "../contacts/worker.js";
import { pool } from "./quiz.js";
import { settings } from "./rules.js";
import { Format, MessageDirect, ResultCode, getPushFormats, useGuild, useMedia, useMember, useMessage, useRequest } from "alemonjs";
import { randomInt } from "node:crypto";

// src/features/groups/platform.ts
async function supportsWelcomeMention(g) {
	const scope = support(g.platform).guild ? "channel" : "group";
	return getPushFormats(g.platform, g.botId, scope).then((f) => f.types.includes("mention")).catch(() => false);
}
const context = (g) => ({
	Platform: g.platform,
	BotId: g.botId,
	GuildId: g.groupId,
	ChannelId: support(g.platform).guild ? "" : g.groupId,
	SpaceId: (support(g.platform).guild ? "GUILD:" : "GROUP:") + g.groupId
});
function messageContext(g, event) {
	const guild = support(g.platform).guild;
	const channelId = guild ? event?.name === "message.create" && event.GuildId === g.groupId ? event.ChannelId : settings(g).rules.channelId : g.groupId;
	if (!validId(channelId)) throw Error("请先在分群配置中选择通知频道");
	return {
		...event,
		...context(g),
		ChannelId: channelId,
		IsPrivate: false,
		Target: {
			scope: guild ? "channel" : "group",
			targetId: channelId,
			BotId: g.botId
		}
	};
}
const groupPlatform = {
	async resolveRequestGroup(g) {
		const result = await useGuild(context(g))[0].info({ guildId: g.groupId });
		if (result.code !== ResultCode.Ok || !validId(result.data?.GuildId)) throw Error("无法匹配抖音群会话");
		return result.data.GuildId;
	},
	async decide(c) {
		if (!available(c) || !support(c.platform).approval) throw Error("账号离线或不唯一");
		const ctx = {
			...context(c),
			UserId: c.userId
		};
		const [requests] = useRequest(ctx);
		if (c.platform === "milky" && c.filtered) throw Error("平台过滤申请需在原平台处理");
		const result = c.platform === "qq-bot" ? await requests.decide({
			userId: c.userId,
			requestId: c.flag,
			approve: c.approve,
			reason: c.reason
		}) : await requests.guild({
			flag: c.flag,
			subType: c.subtype,
			approve: c.approve,
			guildId: c.groupId,
			filtered: c.filtered,
			reason: c.reason
		});
		return result.code === ResultCode.Ok && result.data !== false;
	},
	async buttons(g, event) {
		if (!platformCallbacks(g.platform)) return false;
		try {
			const caps = (await useMedia(event)[0].capabilities()).data?.combinations;
			const limits = caps?.buttonGroup;
			const count = settings(g).rules.choiceCount;
			return caps?.markdown?.buttonGroup === true && !limits?.asText && limits?.placement !== "text" && limits?.permissions !== false && (limits?.maxButtons ?? Infinity) >= count && (limits?.maxColumns ?? 3) >= 3 && (limits?.maxRows ?? 5) >= Math.ceil(count / 3) && (limits?.callbackBytes ?? Infinity) >= 25;
		} catch {
			return false;
		}
	},
	async say(g, text, event, quiz, welcomeUser, onReceipt) {
		if (!available(g) || !text) return false;
		let source;
		try {
			source = messageContext(g, event);
		} catch {
			return false;
		}
		const format = Format.create();
		if (quiz) {
			const md = Format.createMarkdown();
			md.addMention(quiz.userId, { belong: "user" });
			const rules = settings(g).rules;
			md.addContent(" " + text + "\n请依次点击 " + quiz.answer.split("").join("、") + "。");
			const choices = new Set(quiz.answer);
			const alphabet = pool(rules);
			while (choices.size < rules.choiceCount) choices.add(alphabet[randomInt(alphabet.length)]);
			const rows = [];
			const pool$1 = [...choices];
			for (let i = 0; pool$1.length > 0; i++) {
				if (i % 3 === 0) rows.push([]);
				const char = pool$1.splice(randomInt(pool$1.length), 1)[0];
				rows[rows.length - 1].push([
					char,
					"acv:" + quiz.id.slice(0, 16) + ":" + char,
					"call"
				]);
			}
			format.addMarkdown(md).addButtonGroup(buttonGroup(rows, quiz.userId));
		} else {
			if (welcomeUser && validId(welcomeUser) && !/^(?:all|everyone|here|0|-1)$/i.test(welcomeUser) && settings(g).rules.welcomeMention && await supportsWelcomeMention(g)) format.addMention(welcomeUser, { belong: "user" }).addText(" ");
			format.addText(text);
		}
		const receipts = support(g.platform).room || support(g.platform).guild || support(g.platform).v12 ? await MessageDirect.create().sendToChannel({
			SpaceId: source.ChannelId,
			BotId: g.botId,
			format
		}) : await useMessage(source)[0].send({
			format,
			...event?.name === "interaction.create" ? { eventId: event.EventId || event.MessageId } : {},
			...quiz ? { strategy: "strict" } : {}
		});
		if (receipts.length === 1) onReceipt?.(receipts[0].code);
		rememberReply(g, receipts, source.ChannelId);
		return receipts.some((r) => r.code === ResultCode.Ok);
	},
	async info(g, userId) {
		const result = await useMember(context(g))[0].profile({
			userId,
			guildId: g.groupId
		});
		if (result.code !== ResultCode.Ok || !result.data) throw Error("无法核对身份");
		const { name, joinedAt, role, isBot, isMaster } = result.data;
		return {
			name,
			role,
			joinedAt,
			master: isMaster,
			protected: isBot || isMaster
		};
	},
	async role(g, userId) {
		const info = await groupPlatform.info(g, userId);
		return info.protected ? "protected" : info.role;
	},
	async punish(g, userId, operation, seconds) {
		const [m] = useMember(context(g));
		const res = operation === "mute" ? await m.mute({
			userId,
			duration: seconds,
			guildId: g.groupId
		}) : await m.kick({
			userId,
			guildId: g.groupId
		});
		return res.code === ResultCode.Ok && res.data !== false;
	}
};

export { context, groupPlatform, messageContext, supportsWelcomeMention };