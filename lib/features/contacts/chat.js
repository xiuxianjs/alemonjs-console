import { sql, write } from "../../infrastructure/sql.js";
import { createHash, randomUUID } from "node:crypto";
import { Op } from "sequelize";

// src/features/contacts/chat.ts
function digest(...parts) {
	return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
function roomKey({ platform, botId, scope, id, destination }) {
	return digest(platform, botId, scope, id, destination?.scope, destination?.id, destination?.guildId, destination?.topic);
}
let nextCleanup = 0;
function recordChat(address, event) {
	const room = roomKey(address);
	const sender = String(event.UserId ?? "");
	const id = digest(room, sender, event.MessageId || randomUUID());
	const at = Date.now();
	const body = JSON.stringify({
		sender,
		name: String(event.UserName || sender).slice(0, 256),
		text: String(event.MessageText || "").slice(0, 16e3),
		mine: event.IsBot === true || sender === address.botId
	});
	return write(async () => {
		const { chatMessages } = await sql();
		if (at >= nextCleanup) {
			await chatMessages.destroy({ where: { at: { [Op.lt]: at - 2592e6 } } });
			nextCleanup = at + 36e5;
		}
		if (event.MessageId && await chatMessages.findByPk(id, { attributes: ["id"] })) return;
		try {
			await chatMessages.create({
				id,
				room,
				at,
				body
			});
		} catch (error) {
			if (!(error instanceof Error && error.name === "SequelizeUniqueConstraintError")) throw error;
		}
	});
}
async function history(address, before) {
	const { chatMessages } = await sql();
	const [time, id] = before.split("-");
	const rows = await chatMessages.findAll({
		where: {
			room: roomKey(address),
			at: { [Op.gte]: Date.now() - 2592e6 },
			...before ? { [Op.or]: [{ at: { [Op.lt]: Number(time) } }, {
				at: Number(time),
				id: { [Op.lt]: id }
			}] } : {}
		},
		order: [["at", "DESC"], ["id", "DESC"]],
		limit: 51
	});
	return {
		more: rows.length > 50,
		items: rows.slice(0, 50).reverse().map((row) => ({
			...JSON.parse(String(row.get("body"))),
			at: Number(row.get("at")),
			key: row.get("at") + "-" + row.get("id")
		}))
	};
}

export { history, recordChat };