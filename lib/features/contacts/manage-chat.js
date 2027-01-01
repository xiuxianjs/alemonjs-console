import { historyDays } from "../../app/config.js";
import { sql, write } from "../../infrastructure/sql.js";
import { roomKey } from "./chat.js";
import { Format, ResultCode, useMessage } from "alemonjs";
import { check } from "alemonjs/panel";

// src/features/contacts/manage-chat.ts
async function manageChat(address, input, authorize) {
	const { mode, keys, confirm } = input;
	check(confirm === true && Array.isArray(keys) && keys.length > 0 && keys.length <= 50, "请确认所选消息");
	const room = roomKey(address);
	const { chatMessages, chatIncoming, db } = await sql();
	const markers = keys.map((key) => {
		check(typeof key === "string" && /^\d{13}-[a-f0-9]{64}$/.test(key), "消息位置无效");
		const [at, id] = key.split("-");
		return {
			at: Number(at),
			id
		};
	});
	check(markers.every((m) => m.at >= Date.now() - historyDays("chatDays") * 864e5), "记录已超过保留期");
	const find = async () => {
		const items = await chatMessages.findAll({ where: {
			room,
			id: markers.map((item) => item.id)
		} });
		check(items.length === keys.length && items.every((row) => keys.includes(row.get("at") + "-" + row.get("id"))), "消息已过期或不属于当前会话");
		return items;
	};
	if (mode === "erase") return write(async () => {
		authorize();
		const items = await find();
		check(items.every((item) => !JSON.parse(String(item.get("body"))).sendJob), "请保留发送任务记录");
		const where = {
			room,
			id: markers.map((item) => item.id)
		};
		authorize();
		await db.transaction(async (transaction) => {
			await chatIncoming.destroy({
				where,
				transaction
			});
			await chatMessages.destroy({
				where,
				transaction
			});
		});
		return { count: items.length };
	});
	check(keys.length === 1 && (mode === "recall" || mode === "edit"), "仅支持操作一条平台消息");
	const { platform, botId, id, destination } = address;
	check([
		"feishu",
		"matrix",
		"slack",
		"icqq",
		"onebot"
	].includes(platform) && (!["icqq", "onebot"].includes(platform) || mode === "recall"), "该平台不支持此操作");
	const [row] = await find();
	const body = JSON.parse(String(row.get("body")));
	check(body.mine && body.sender === botId && typeof body.platformId === "string" && body.platformId && !body.multi && !body.multiple && !body.recalled, "仅支持有平台回执的本账号消息");
	const text = typeof input.text === "string" ? input.text.trim() : void 0;
	if (mode === "edit") check(typeof text === "string" && text.length > 0 && text.length <= 4e3 && !body.media?.length, "仅支持编辑纯文本");
	const scope = destination?.scope ?? address.scope;
	const event = {
		Platform: platform,
		BotId: botId,
		MessageId: body.platformId,
		ChannelId: id,
		Target: {
			scope: scope === "user" ? "c2c" : scope,
			targetId: id,
			BotId: botId
		}
	};
	authorize();
	const api = useMessage(event)[0];
	const result = mode === "recall" ? await api.delete({ messageId: body.platformId }) : await api.edit({
		messageId: body.platformId,
		format: Format.create().addText(text).value
	});
	check(result.code === ResultCode.Ok && result.data !== false, "平台未确认操作，请核对平台消息");
	await write(async () => {
		const fresh = await chatMessages.findOne({ where: {
			room,
			id: markers[0].id
		} });
		if (!fresh) return;
		const saved = JSON.parse(String(fresh.get("body")));
		if (saved.recalled || saved.platformId !== body.platformId) return;
		const patch = mode === "recall" ? {
			text: "[已撤回]",
			media: [],
			recalled: true
		} : {
			text,
			edited: true
		};
		await fresh.update({ body: JSON.stringify({
			...saved,
			...patch
		}) });
	});
	return { count: 1 };
}

export { manageChat };