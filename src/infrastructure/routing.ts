export type BotRoute = { Platform: string; BotId: string; state: string; canRouteByBotId?: boolean };
export const ambiguous = (platform: string) => platform === 'onebot' || platform === 'milky';
export const liveRoute = (bot: BotRoute) => bot.state === 'ready' || bot.state === 'observed';

export function routable(bots: BotRoute[], platform: string, botId: string) {
  const live = bots.filter(b => b.Platform === platform && liveRoute(b));
  const matching = live.filter(b => String(b.BotId) === botId);
  if (matching.length !== 1) return false;
  if (!ambiguous(platform) || live.length === 1) return true;
  return platform === 'onebot' && live.every(b => b.canRouteByBotId === true);
}
