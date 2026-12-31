import { hash as hash$1 } from "../../infrastructure/storage.js";
import { owners } from "./manual.js";
import { check } from "alemonjs/panel";

// src/features/contacts/decisions.ts
const acceptance = (synced, local, field) => hash$1(local[field], synced[field]);
function differences(synced, local) {
	const fields = owners(local);
	return ["name", "note"].filter((field) => fields[field] && local[field] !== synced[field] && local.accepted?.[field] !== acceptance(synced, local, field));
}
function applyDecisions(saved, raw, all, selected = /* @__PURE__ */ new Map()) {
	const map = new Map(raw.items.map((x) => [x.id, x]));
	const changes = [];
	const next = [];
	for (const before of saved) {
		const synced = map.get(before.id);
		const requested = all ?? selected.get(before.id);
		if (!requested || !synced) {
			next.push(before);
			continue;
		}
		const conflicts = differences(synced, before);
		const decisions = {};
		const fields = owners(before);
		const after = {
			...before,
			fields,
			accepted: { ...before.accepted }
		};
		for (const field of ["name", "note"]) {
			const choice = requested[field];
			if (!choice) continue;
			if (!conflicts.includes(field)) {
				check(all !== void 0, "所选字段已不存在差异", 409);
				continue;
			}
			decisions[field] = choice;
			if (choice === "keep") after.accepted[field] = acceptance(synced, before, field);
			else {
				after[field] = synced[field];
				delete fields[field];
				delete after.accepted[field];
			}
		}
		selected.delete(before.id);
		if (!decisions.name && !decisions.note) {
			next.push(before);
			continue;
		}
		const remove = after.origin === "profile" && !fields.name && !fields.note;
		changes.push({
			id: before.id,
			before,
			after: remove ? void 0 : after,
			synced,
			decisions
		});
		if (!remove) next.push(after);
	}
	return {
		changes,
		next
	};
}

export { applyDecisions, differences };