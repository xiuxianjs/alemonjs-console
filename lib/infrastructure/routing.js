// src/infrastructure/routing.ts
const ambiguous = (platform) => platform === "onebot" || platform === "milky";
const liveRoute = (bot) => bot.state === "ready" || bot.state === "observed";
function routable(bots, platform, botId) {
	const live = bots.filter((b) => b.Platform === platform && liveRoute(b));
	if (live.filter((b) => String(b.BotId) === botId).length !== 1) return false;
	if (!ambiguous(platform) || live.length === 1) return true;
	return platform === "onebot" && live.every((b) => b.canRouteByBotId === true);
}

export { ambiguous, liveRoute, routable };