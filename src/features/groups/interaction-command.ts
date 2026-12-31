const names: Record<string, string> = { 群聊互动: '互动', 群活跃榜: '活跃榜', 群聊年度报告: '群年度报告' };

export function interactionCommand(title: string) {
  return '/柠檬' + (names[title] ?? title);
}
