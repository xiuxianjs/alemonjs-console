import { social } from "../features/contacts/management.js";
import { ambiguous } from "./routing.js";
import { socialCapabilities, socialPlatforms, useConnection, useSocial } from "alemonjs";

// src/infrastructure/platform.ts
const context = (a) => ({
	Platform: a.platform,
	BotId: a.botId
});
const friends = new Set(socialPlatforms.filter((p) => socialCapabilities(p).friends));
const groups = new Set(socialPlatforms.filter((p) => socialCapabilities(p).groups));
async function discover() {
	return useConnection({})[0].accounts();
}
async function fetchList(a, kind, groupId = "", check = () => {}, ordinaryGroup = false) {
	const api = useSocial(context(a))[0];
	return kind === "members" ? api.members(groupId, {
		ordinaryGroup,
		check
	}) : api.fetchDirectory(kind, check);
}
const platform = {
	discover,
	fetchList,
	social
};

export { ambiguous, discover, fetchList, friends, groups, platform };