import { randomInt } from "node:crypto";

// src/features/groups/quiz.ts
const sets = {
	lower: "abcdefghjkmnpqrstuvwxyz",
	upper: "ABCDEFGHJKLMNPQRSTUVWXYZ",
	digit: "0123456789",
	cn: "山水春夏秋冬云海风雨日月星河松竹梅兰"
};
function pool(r) {
	return r.choiceSets.map((k) => sets[k]).join("");
}
function draw(r) {
	const chars = [...pool(r)];
	return Array.from({ length: r.choiceTargets }, () => chars.splice(randomInt(chars.length), 1)[0]).join("");
}
function message(template, c, seconds) {
	const values = {
		user: c.name,
		id: c.userId,
		group: c.groupId,
		answer: c.answer,
		title: "入群验证 " + c.answer,
		time: seconds + " 秒",
		left: Math.max(0, Math.ceil((c.expiresAt - Date.now()) / 1e3)) + " 秒",
		remaining: String(c.remaining)
	};
	return template.replace(/\{(user|id|group|answer|title|time|left|remaining)\}/g, (_, k) => values[k]);
}

export { draw, message, pool, sets };