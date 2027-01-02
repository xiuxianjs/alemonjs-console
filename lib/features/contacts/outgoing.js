import { validId } from "../../infrastructure/storage.js";
import { recordChat } from "./chat.js";
import * as framework from "alemonjs";
import { AsyncLocalStorage } from "node:async_hooks";

// src/features/contacts/outgoing.ts
const subscribe = Reflect.get(framework, "observeSentMessages");
const queueContext = new AsyncLocalStorage();
const pending = /* @__PURE__ */ new Set();
let dispose;
function sendWithHistory(chatId, images, send) {
	return queueContext.run({
		chatId,
		images
	}, send);
}
function observingSends() {
	return !!dispose;
}
function startOutgoing(enabled, remember) {
	if (!subscribe || dispose) return;
	dispose = subscribe((message) => {
		if (!enabled()) return;
		const { platform, botId, destination, requestId, text, app } = message;
		if (!validId(platform) || !validId(botId) || !validId(destination.id)) return;
		const { id } = destination;
		const scope = destination.scope === "user" || destination.scope === "direct" ? "user" : "group";
		const address = {
			platform,
			botId,
			scope,
			id,
			destination
		};
		const context = queueContext.getStore();
		const receipts = message.receiptIds.filter(validId);
		const messageId = context?.chatId || receipts[0] || "outgoing:" + requestId;
		const media = message.media.map((item) => {
			if (item.Type !== "image" || !context?.images.length) return item;
			return {
				...item,
				Asset: context.images.shift()
			};
		});
		const work = recordChat(address, {
			IsBot: true,
			UserId: botId,
			MessageId: messageId,
			MessageText: text,
			MessageMedia: media
		}, void 0, {
			plugin: app,
			receipts,
			existing: !!context?.chatId
		}, message.buttonGroups).then((inserted) => {
			if (inserted) remember({
				platform,
				botId
			}, scope, id, id, messageId, botId, destination);
		}).catch(() => console.warn("[alemonjs-console] 发件记录写入失败")).finally(() => pending.delete(work));
		pending.add(work);
		return work;
	});
}
async function stopOutgoing() {
	dispose?.();
	dispose = void 0;
	await Promise.allSettled([...pending]);
}

export { observingSends, sendWithHistory, startOutgoing, stopOutgoing };