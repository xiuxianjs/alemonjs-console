import { socialContacts } from "../../infrastructure/social-contacts.js";
import { validId } from "../../infrastructure/storage.js";

// src/features/contacts/relationship.ts
function receiptSignal(a, target, result) {
	if (!result || typeof result !== "object" || target.topic) return;
	const { data, message, code } = result;
	if (code === 429 || code === 408 || typeof code === "number" && code >= 500 && code <= 599) return;
	const payload = data ?? message;
	if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
	const meta = payload;
	if (meta.retryable === true || meta.temporary === true || meta.retryAfterMs !== void 0 || meta.platform !== void 0 && meta.platform !== a.platform) return;
	const { reason, botId, targetId, scope, retryAfter } = payload;
	if (retryAfter !== void 0 || botId !== void 0 && botId !== a.botId || targetId !== void 0 && targetId !== target.id || scope !== void 0 && scope !== target.scope) return;
	if (target.scope === "user" && reason === "NOT_FRIEND") return "removed";
	if (target.scope === "group" && reason === "BOT_NOT_IN_GROUP") return "removed";
	if ((target.scope === "user" || target.scope === "group") && reason === "PROACTIVE_MESSAGE_DISABLED") return "denied";
}
function applyEvidence(a, target, evidence, at) {
	if (!validId(a.platform) || !validId(a.botId) || !validId(target.id) || target.topic) return;
	const kind = target.scope === "user" ? "friends" : target.scope === "group" ? "groups" : void 0;
	if (!kind || kind === "groups" && [
		"kook",
		"discord",
		"heybox"
	].includes(a.platform)) return;
	const prior = socialContacts.get(a, target)?.reach;
	if (prior?.permissionAt && prior.permissionAt > at) return;
	const entry = {
		id: target.id,
		name: target.id,
		firstSeen: prior?.firstSeen ?? at,
		source: "event",
		interactions: 0,
		relation: prior?.relation ?? "unknown",
		proactive: prior?.proactive ?? "unknown"
	};
	if (evidence === "denied" || evidence === "allowed") {
		if (prior?.relation === "removed") return;
		socialContacts.restore(a, kind, {
			...entry,
			proactive: evidence === "allowed" ? "yes" : "no",
			permissionAt: at
		});
		return;
	}
	if (evidence === "removed") {
		socialContacts.recordRemoval(a, target, at);
		return;
	}
	socialContacts.restore(a, kind, {
		...entry,
		relation: "active",
		relationAt: at
	});
}
function observeRelationship(a, e) {
	if (a.platform !== "onebot" && a.platform !== "milky") return;
	const target = e.Target;
	if (target?.BotId && target.BotId !== a.botId) return;
	const tag = e.tag || e._tag;
	if (e.Platform !== a.platform || e.BotId !== a.botId) return;
	const at = Date.now();
	if (e.name === "private.friend.remove" || e.name === "private.friend.add" && tag === "friend_add") {
		const id = e.UserId;
		if (!validId(id) || id === a.botId || target && (target.targetId !== id || !["user", "c2c"].includes(target.scope || ""))) return;
		applyEvidence(a, {
			scope: "user",
			id
		}, e.name === "private.friend.remove" ? "removed" : "active", at);
		return;
	}
	if (e.GuildId && e.ChannelId && e.GuildId !== e.ChannelId) return;
	const id = e.GuildId || e.ChannelId;
	if (!validId(id) || target && (target.scope !== "group" || target.targetId !== id) || e.SpaceId && e.SpaceId !== "GROUP:" + id) return;
	if ((e.name === "member.add" || e.name === "member.remove") && e.UserId !== a.botId) return;
	if (e.name === "guild.exit" && e.UserId && e.UserId !== a.botId) return;
	if (e.name === "guild.join" || e.name === "member.add") applyEvidence(a, {
		scope: "group",
		id
	}, "active", at);
	if (e.name === "guild.exit" || e.name === "member.remove") applyEvidence(a, {
		scope: "group",
		id
	}, "removed", at);
}

export { applyEvidence, observeRelationship, receiptSignal };