export type Bot = { seen?: number; requiresMemberRole?: boolean; requestsReadOnly?: boolean; routingBlocked?: boolean; Platform: string; BotId: string; key: string; features: string[]; state: string };
export type Preview = { unread?: number; mentions?: number; firstUnread?: string; key: string; at: number; mine: boolean; text: string };
export type Row = {
  preview?: Preview;
  reach?: import('alemonjs').SocialContactReach & { qqGroup?: import('../../../src/features/contacts/qq-groups').QQGroup };
  server?: boolean;
  manual?: boolean;
  temporary?: boolean;
  id: string;
  name: string;
  note: string;
  scope?: 'group' | 'user';
  destination?:import('alemonjs').SocialDestination;
  lastSeen?: number;
  count?: number;
};
export type Snapshot = { previews?: Row[];  stats?:Record<"total"|"active"|"removed"|"yes"|"no"|"unknown",number>; updatedAt: number; partial?: boolean; items: Row[]; total: number; recentEnabled: boolean };
export async function contacts<T>(
  sessionId: string,
  kind: string,
  bot?: Bot,
  sync = false,
  search = '',
  page = 0,
  groupId = '',
  all = false,
  previews = false,
  recentScope?:Row['scope'],
  limit=30
): Promise<T> {
  const query = new URLSearchParams({
    kind: kind === 'requestAccounts' ? 'accounts' : kind,
    ...(kind === 'requestAccounts' ? { requests: 'true' } : {}),
    groupId,
    ...(previews ? { previews: '1' } : {}),
    ...(recentScope ? { recentScope } : {}),
    all: all ? '1' : '0',
    delivery: all && (kind === 'friends' || kind === 'groups') ? '1' : '0',
    platform: bot?.Platform ?? '',
    botId: bot?.BotId ?? '',
    search,
    offset: String(page * 30),
    limit: String(limit)
  });
  const res = await fetch('./api/contacts?' + query, {
    method: sync ? 'POST' : 'GET',
    headers: { 'X-Panel-Session': sessionId },
    signal: AbortSignal.timeout(45000)
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.message || '通讯录加载失败');
  return result.data;
}
