import { hash } from "../../infrastructure/storage.js";
import { directory } from "./rules.js";

// src/features/groups/mutes.ts
const mutes = /* @__PURE__ */ new Map();
function markMute(g, u, identity = "", seconds = 0) {
	const id = hash(directory(g), u);
	if (!identity) {
		mutes.delete(id);
		return;
	}
	if (mutes.size >= 2e3) mutes.delete(mutes.keys().next().value);
	mutes.set(id, {
		identity,
		expires: Date.now() + Math.min(seconds, 300) * 1e3
	});
}
function canUndo(g, u, identity) {
	const active = mutes.get(hash(directory(g), u));
	return active?.identity === identity && Date.now() < active.expires;
}
function expireMutes(now) {
	for (const [key, row] of mutes) if (row.expires <= now) mutes.delete(key);
}

export { canUndo, expireMutes, markMute };